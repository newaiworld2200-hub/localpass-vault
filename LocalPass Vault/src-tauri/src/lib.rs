use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use chrono::Utc;
use rand::RngCore;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use std::time::Duration;
use std::{fs, io};
use tauri::Manager;
use zeroize::Zeroize;

const CATEGORY_BANK: &str = "bank";
const CATEGORY_WEB: &str = "web";
const CATEGORY_PERSONAL: &str = "personal";
const VERIFIER_TEXT: &[u8] = b"localpass-vault-verifier-v1";

#[derive(Default)]
struct AppState {
    db_path: Mutex<Option<PathBuf>>,
    vault_key: Mutex<Option<[u8; 32]>>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
struct KdfParams {
    memory_kib: u32,
    iterations: u32,
    parallelism: u32,
    output_len: usize,
}

#[derive(Debug, Serialize)]
struct VaultStatus {
    initialized: bool,
    unlocked: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
struct IdentityTag {
    id: i64,
    name: String,
    color: String,
    description: Option<String>,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Serialize)]
struct RecordSummary {
    id: i64,
    category: String,
    title: String,
    subtitle: String,
    login_url: Option<String>,
    tags: Vec<IdentityTag>,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Serialize)]
struct RecordDetail {
    id: i64,
    category: String,
    title: String,
    tags: Vec<IdentityTag>,
    bank: Option<BankDetail>,
    web: Option<WebDetail>,
    personal: Option<PersonalDetail>,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Serialize)]
struct BankDetail {
    bank_name: String,
    branch_name: Option<String>,
    user_code: String,
    password: String,
    transaction_password: Option<String>,
    account_suffix: Option<String>,
    login_url: Option<String>,
    notes: Option<String>,
}

#[derive(Debug, Serialize)]
struct WebDetail {
    platform_name: String,
    login_url: Option<String>,
    username: String,
    password: Option<String>,
    login_method: Option<String>,
    recovery_email: Option<String>,
    notes: Option<String>,
}

#[derive(Debug, Serialize)]
struct PersonalDetail {
    name: String,
    secret_type: String,
    secret_value: String,
    location: Option<String>,
    notes: Option<String>,
}

#[derive(Debug, Deserialize, Clone, Default)]
struct SecretEdit {
    value: Option<String>,
    #[serde(default)]
    preserve: bool,
}

#[derive(Debug, Deserialize)]
struct RecordInput {
    category: String,
    #[serde(default)]
    tag_ids: Vec<i64>,
    bank: Option<BankInput>,
    web: Option<WebInput>,
    personal: Option<PersonalInput>,
}

#[derive(Debug, Deserialize)]
struct BankInput {
    bank_name: String,
    branch_name: Option<String>,
    user_code: SecretEdit,
    password: SecretEdit,
    transaction_password: SecretEdit,
    account_suffix: SecretEdit,
    login_url: Option<String>,
    notes: SecretEdit,
}

#[derive(Debug, Deserialize)]
struct WebInput {
    platform_name: String,
    login_url: Option<String>,
    username: SecretEdit,
    password: SecretEdit,
    login_method: Option<String>,
    recovery_email: SecretEdit,
    notes: SecretEdit,
}

#[derive(Debug, Deserialize)]
struct PersonalInput {
    name: String,
    secret_type: String,
    secret_value: SecretEdit,
    location: SecretEdit,
    notes: SecretEdit,
}

#[derive(Debug, Deserialize)]
struct TagInput {
    name: String,
    color: String,
    description: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
struct SecuritySettings {
    auto_lock_minutes: u32,
    clipboard_clear_seconds: u32,
}

#[tauri::command]
fn get_vault_status(state: tauri::State<AppState>) -> Result<VaultStatus, String> {
    let conn = connection(&state)?;
    let initialized = is_initialized(&conn)?;
    let unlocked = state.vault_key.lock().map_err(lock_err)?.is_some();
    Ok(VaultStatus {
        initialized,
        unlocked,
    })
}

#[tauri::command]
fn create_vault(
    master_password: String,
    password_hint: Option<String>,
    state: tauri::State<AppState>,
) -> Result<(), String> {
    validate_master_password(&master_password)?;
    let conn = connection(&state)?;
    if is_initialized(&conn)? {
        return Err("密碼庫已存在。".into());
    }

    let mut salt = [0_u8; 32];
    rand::thread_rng().fill_bytes(&mut salt);
    let params_value = KdfParams {
        memory_kib: 65_536,
        iterations: 3,
        parallelism: 1,
        output_len: 32,
    };
    let key = derive_key(&master_password, &salt, &params_value)?;
    let verifier = encrypt_with_key(&key, VERIFIER_TEXT)?;
    let now = now();

    conn.execute(
        "INSERT INTO vault_meta(id, kdf_salt, kdf_params, vault_version, created_at)
         VALUES(1, ?1, ?2, 1, ?3)",
        params![B64.encode(salt), serde_json::to_string(&params_value).map_err(to_string)?, now],
    )
    .map_err(to_string)?;
    set_setting(&conn, "vault_verifier", &verifier)?;
    if let Some(hint) = normalize_optional(password_hint) {
        set_setting(&conn, "password_hint", &hint)?;
    }
    seed_tags(&conn)?;
    audit(&conn, "vault_created", None)?;

    *state.vault_key.lock().map_err(lock_err)? = Some(key);
    Ok(())
}

#[tauri::command]
fn get_password_hint(state: tauri::State<AppState>) -> Result<Option<String>, String> {
    let conn = connection(&state)?;
    get_setting(&conn, "password_hint")
}

#[tauri::command]
fn unlock_vault(master_password: String, state: tauri::State<AppState>) -> Result<(), String> {
    let conn = connection(&state)?;
    let (salt_b64, params_json): (String, String) = conn
        .query_row(
            "SELECT kdf_salt, kdf_params FROM vault_meta WHERE id = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(to_string)?
        .ok_or_else(|| "尚未建立 vault。".to_string())?;
    let salt = B64.decode(salt_b64).map_err(to_string)?;
    let params_value: KdfParams = serde_json::from_str(&params_json).map_err(to_string)?;
    let key = derive_key(&master_password, &salt, &params_value)?;
    let verifier = get_setting(&conn, "vault_verifier")?.ok_or_else(|| "密碼庫驗證資料遺失。".to_string())?;
    let plaintext = decrypt_with_key(&key, &verifier)?;
    if plaintext != VERIFIER_TEXT {
        return Err("主密碼錯誤。".into());
    }
    *state.vault_key.lock().map_err(lock_err)? = Some(key);
    audit(&conn, "vault_unlocked", None)?;
    Ok(())
}

#[tauri::command]
fn lock_vault(state: tauri::State<AppState>) -> Result<(), String> {
    if let Some(mut key) = state.vault_key.lock().map_err(lock_err)?.take() {
        key.zeroize();
    }
    Ok(())
}

#[tauri::command]
fn get_security_settings(state: tauri::State<AppState>) -> Result<SecuritySettings, String> {
    let conn = unlocked_connection(&state)?;
    read_security_settings(&conn)
}

#[tauri::command]
fn update_security_settings(input: SecuritySettings, state: tauri::State<AppState>) -> Result<SecuritySettings, String> {
    let conn = unlocked_connection(&state)?;
    validate_security_settings(&input)?;
    set_setting(&conn, "auto_lock_minutes", &input.auto_lock_minutes.to_string())?;
    set_setting(
        &conn,
        "clipboard_clear_seconds",
        &input.clipboard_clear_seconds.to_string(),
    )?;
    audit(&conn, "settings_updated", None)?;
    Ok(input)
}

#[tauri::command]
fn start_uninstall(app: tauri::AppHandle) -> Result<(), String> {
    let uninstaller = find_uninstaller()?;
    Command::new(&uninstaller)
        .spawn()
        .map_err(|err| format!("無法啟動解除安裝程式：{err}"))?;

    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(500));
        app.exit(0);
    });

    Ok(())
}

#[tauri::command]
fn list_tags(state: tauri::State<AppState>) -> Result<Vec<IdentityTag>, String> {
    let conn = unlocked_connection(&state)?;
    tags_all(&conn)
}

#[tauri::command]
fn create_tag(input: TagInput, state: tauri::State<AppState>) -> Result<IdentityTag, String> {
    let conn = unlocked_connection(&state)?;
    let name = required_plain(&input.name, "標籤名稱")?;
    let color = normalize_color(&input.color);
    let now = now();
    conn.execute(
        "INSERT INTO identity_tags(name, color, description, created_at, updated_at)
         VALUES(?1, ?2, ?3, ?4, ?4)",
        params![name, color, normalize_optional(input.description), now],
    )
    .map_err(to_string)?;
    let id = conn.last_insert_rowid();
    audit(&conn, "tag_created", Some(id))?;
    tag_by_id(&conn, id)
}

#[tauri::command]
fn update_tag(id: i64, input: TagInput, state: tauri::State<AppState>) -> Result<IdentityTag, String> {
    let conn = unlocked_connection(&state)?;
    let name = required_plain(&input.name, "標籤名稱")?;
    let color = normalize_color(&input.color);
    conn.execute(
        "UPDATE identity_tags SET name = ?1, color = ?2, description = ?3, updated_at = ?4 WHERE id = ?5",
        params![name, color, normalize_optional(input.description), now(), id],
    )
    .map_err(to_string)?;
    audit(&conn, "tag_updated", Some(id))?;
    tag_by_id(&conn, id)
}

#[tauri::command]
fn delete_tag(id: i64, state: tauri::State<AppState>) -> Result<(), String> {
    let conn = unlocked_connection(&state)?;
    conn.execute("DELETE FROM identity_tags WHERE id = ?1", params![id])
        .map_err(to_string)?;
    audit(&conn, "tag_deleted", Some(id))?;
    Ok(())
}

#[tauri::command]
fn list_records(
    query: Option<String>,
    category: Option<String>,
    tag_id: Option<i64>,
    state: tauri::State<AppState>,
) -> Result<Vec<RecordSummary>, String> {
    let conn = unlocked_connection(&state)?;
    let q = query.unwrap_or_default().trim().to_lowercase();
    let category_filter = category.unwrap_or_default();
    let mut stmt = conn
        .prepare("SELECT id, category, title, search_text, created_at, updated_at FROM records ORDER BY updated_at DESC")
        .map_err(to_string)?;
    let rows = stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, String>(5)?,
            ))
        })
        .map_err(to_string)?;

    let mut records = Vec::new();
    for row in rows {
        let (id, cat, title, search_text, created_at, updated_at) = row.map_err(to_string)?;
        if !category_filter.is_empty() && category_filter != "all" && cat != category_filter {
            continue;
        }
        let tags = tags_for_record(&conn, id)?;
        if let Some(tid) = tag_id {
            if !tags.iter().any(|t| t.id == tid) {
                continue;
            }
        }
        let tag_text = tags.iter().map(|t| t.name.as_str()).collect::<Vec<_>>().join(" ");
        if !q.is_empty() && !format!("{search_text} {tag_text}").to_lowercase().contains(&q) {
            continue;
        }
        let (subtitle, login_url) = summary_detail(&conn, id, &cat)?;
        records.push(RecordSummary {
            id,
            category: cat,
            title,
            subtitle,
            login_url,
            tags,
            created_at,
            updated_at,
        });
    }
    Ok(records)
}

#[tauri::command]
fn get_record(id: i64, state: tauri::State<AppState>) -> Result<RecordDetail, String> {
    let (conn, key) = unlocked_connection_with_key(&state)?;
    let (category, title, created_at, updated_at): (String, String, String, String) = conn
        .query_row(
            "SELECT category, title, created_at, updated_at FROM records WHERE id = ?1",
            params![id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()
        .map_err(to_string)?
        .ok_or_else(|| "找不到紀錄。".to_string())?;
    let tags = tags_for_record(&conn, id)?;
    let mut detail = RecordDetail {
        id,
        category: category.clone(),
        title,
        tags,
        bank: None,
        web: None,
        personal: None,
        created_at,
        updated_at,
    };
    match category.as_str() {
        CATEGORY_BANK => detail.bank = Some(bank_detail(&conn, &key, id)?),
        CATEGORY_WEB => detail.web = Some(web_detail(&conn, &key, id)?),
        CATEGORY_PERSONAL => detail.personal = Some(personal_detail(&conn, &key, id)?),
        _ => return Err("未知管理類別。".into()),
    }
    Ok(detail)
}

#[tauri::command]
fn create_record(input: RecordInput, state: tauri::State<AppState>) -> Result<i64, String> {
    let (conn, key) = unlocked_connection_with_key(&state)?;
    validate_category(&input.category)?;
    let now = now();
    let (title, search_text) = title_and_search(&input)?;
    conn.execute(
        "INSERT INTO records(category, title, search_text, created_at, updated_at)
         VALUES(?1, ?2, ?3, ?4, ?4)",
        params![input.category, title, search_text, now],
    )
    .map_err(to_string)?;
    let id = conn.last_insert_rowid();
    insert_detail(&conn, &key, id, &input, None)?;
    replace_tags(&conn, id, &input.tag_ids)?;
    audit(&conn, "record_created", Some(id))?;
    Ok(id)
}

#[tauri::command]
fn update_record(id: i64, input: RecordInput, state: tauri::State<AppState>) -> Result<(), String> {
    let (conn, key) = unlocked_connection_with_key(&state)?;
    validate_category(&input.category)?;
    let old_category: String = conn
        .query_row("SELECT category FROM records WHERE id = ?1", params![id], |row| row.get(0))
        .optional()
        .map_err(to_string)?
        .ok_or_else(|| "找不到紀錄。".to_string())?;
    let old = if old_category == input.category {
        old_encrypted_detail(&conn, id, &old_category)?
    } else {
        None
    };
    let (title, search_text) = title_and_search(&input)?;
    conn.execute(
        "UPDATE records SET category = ?1, title = ?2, search_text = ?3, updated_at = ?4 WHERE id = ?5",
        params![input.category, title, search_text, now(), id],
    )
    .map_err(to_string)?;
    conn.execute("DELETE FROM bank_account_details WHERE record_id = ?1", params![id]).map_err(to_string)?;
    conn.execute("DELETE FROM web_account_details WHERE record_id = ?1", params![id]).map_err(to_string)?;
    conn.execute("DELETE FROM personal_secret_details WHERE record_id = ?1", params![id]).map_err(to_string)?;
    insert_detail(&conn, &key, id, &input, old.as_ref())?;
    replace_tags(&conn, id, &input.tag_ids)?;
    audit(&conn, "record_updated", Some(id))?;
    Ok(())
}

#[tauri::command]
fn delete_record(id: i64, state: tauri::State<AppState>) -> Result<(), String> {
    let conn = unlocked_connection(&state)?;
    conn.execute("DELETE FROM records WHERE id = ?1", params![id])
        .map_err(to_string)?;
    audit(&conn, "record_deleted", Some(id))?;
    Ok(())
}

#[tauri::command]
fn get_copy_value(id: i64, kind: String, state: tauri::State<AppState>) -> Result<String, String> {
    let detail = get_record(id, state)?;
    let value = match detail.category.as_str() {
        CATEGORY_BANK => {
            let bank = detail.bank.ok_or_else(|| "銀行資料遺失。".to_string())?;
            if kind == "account" { bank.user_code } else { bank.password }
        }
        CATEGORY_WEB => {
            let web = detail.web.ok_or_else(|| "網路帳號資料遺失。".to_string())?;
            if kind == "account" {
                web.username
            } else {
                web.password.unwrap_or_default()
            }
        }
        CATEGORY_PERSONAL => {
            let personal = detail.personal.ok_or_else(|| "個人密碼資料遺失。".to_string())?;
            if kind == "account" { personal.name } else { personal.secret_value }
        }
        _ => return Err("未知管理類別。".into()),
    };
    if value.is_empty() {
        return Err("沒有可複製的內容。".into());
    }
    Ok(value)
}

#[tauri::command]
fn open_login_url(url: String, state: tauri::State<AppState>) -> Result<(), String> {
    let _conn = unlocked_connection(&state)?;
    let clean = url.trim();
    if clean.is_empty() {
        return Err("沒有登入網址。".into());
    }
    let normalized = if clean.starts_with("http://") || clean.starts_with("https://") {
        clean.to_string()
    } else {
        format!("https://{clean}")
    };
    open::that(normalized).map_err(to_string)
}

fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS vault_meta(
            id INTEGER PRIMARY KEY CHECK(id = 1),
            kdf_salt TEXT NOT NULL,
            kdf_params TEXT NOT NULL,
            vault_version INTEGER NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS records(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            category TEXT NOT NULL,
            title TEXT NOT NULL,
            search_text TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS bank_account_details(
            record_id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
            bank_name TEXT NOT NULL,
            branch_name TEXT,
            user_code_enc TEXT NOT NULL,
            password_enc TEXT NOT NULL,
            transaction_password_enc TEXT,
            account_suffix_enc TEXT,
            login_url TEXT,
            notes_enc TEXT
        );
        CREATE TABLE IF NOT EXISTS web_account_details(
            record_id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
            platform_name TEXT NOT NULL,
            login_url TEXT,
            username_enc TEXT NOT NULL,
            password_enc TEXT,
            login_method TEXT,
            recovery_email_enc TEXT,
            notes_enc TEXT
        );
        CREATE TABLE IF NOT EXISTS personal_secret_details(
            record_id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
            secret_type TEXT NOT NULL,
            secret_value_enc TEXT NOT NULL,
            location_enc TEXT,
            notes_enc TEXT
        );
        CREATE TABLE IF NOT EXISTS identity_tags(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            color TEXT NOT NULL,
            description TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS record_tags(
            record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
            tag_id INTEGER NOT NULL REFERENCES identity_tags(id) ON DELETE CASCADE,
            PRIMARY KEY(record_id, tag_id)
        );
        CREATE TABLE IF NOT EXISTS settings(
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS audit_events(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_type TEXT NOT NULL,
            target_id INTEGER,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_records_category ON records(category);
        CREATE INDEX IF NOT EXISTS idx_records_search ON records(search_text);
        CREATE INDEX IF NOT EXISTS idx_record_tags_tag ON record_tags(tag_id);
        ",
    )
    .map_err(to_string)
}

fn connection(state: &tauri::State<AppState>) -> Result<Connection, String> {
    let path = state
        .db_path
        .lock()
        .map_err(lock_err)?
        .clone()
        .ok_or_else(|| "資料庫路徑尚未初始化。".to_string())?;
    let conn = Connection::open(path).map_err(to_string)?;
    conn.execute_batch("PRAGMA foreign_keys = ON;").map_err(to_string)?;
    Ok(conn)
}

fn unlocked_connection(state: &tauri::State<AppState>) -> Result<Connection, String> {
    if state.vault_key.lock().map_err(lock_err)?.is_none() {
        return Err("密碼庫尚未解鎖。".into());
    }
    connection(state)
}

fn unlocked_connection_with_key(state: &tauri::State<AppState>) -> Result<(Connection, [u8; 32]), String> {
    let key = state
        .vault_key
        .lock()
        .map_err(lock_err)?
        .as_ref()
        .copied()
        .ok_or_else(|| "密碼庫尚未解鎖。".to_string())?;
    Ok((connection(state)?, key))
}

fn is_initialized(conn: &Connection) -> Result<bool, String> {
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM vault_meta WHERE id = 1", [], |row| row.get(0))
        .map_err(to_string)?;
    Ok(count > 0)
}

fn derive_key(password: &str, salt: &[u8], params_value: &KdfParams) -> Result<[u8; 32], String> {
    let params = Params::new(
        params_value.memory_kib,
        params_value.iterations,
        params_value.parallelism,
        Some(params_value.output_len),
    )
    .map_err(to_string)?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = [0_u8; 32];
    argon2.hash_password_into(password.as_bytes(), salt, &mut key).map_err(to_string)?;
    Ok(key)
}

fn encrypt_with_key(key: &[u8; 32], plaintext: &[u8]) -> Result<String, String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(to_string)?;
    let mut nonce_bytes = [0_u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher.encrypt(nonce, plaintext).map_err(|_| "加密失敗。".to_string())?;
    let mut out = nonce_bytes.to_vec();
    out.extend(ciphertext);
    Ok(B64.encode(out))
}

fn decrypt_with_key(key: &[u8; 32], encoded: &str) -> Result<Vec<u8>, String> {
    let bytes = B64.decode(encoded).map_err(to_string)?;
    if bytes.len() < 13 {
        return Err("加密資料格式錯誤。".into());
    }
    let (nonce_bytes, ciphertext) = bytes.split_at(12);
    let cipher = Aes256Gcm::new_from_slice(key).map_err(to_string)?;
    cipher.decrypt(Nonce::from_slice(nonce_bytes), ciphertext).map_err(|_| "解密失敗。".to_string())
}

fn encrypt_secret(key: &[u8; 32], value: &str) -> Result<String, String> {
    encrypt_with_key(key, value.as_bytes())
}

fn decrypt_secret(key: &[u8; 32], value: &str) -> Result<String, String> {
    String::from_utf8(decrypt_with_key(key, value)?).map_err(to_string)
}

fn decrypt_optional(key: &[u8; 32], value: Option<String>) -> Result<Option<String>, String> {
    value.map(|v| decrypt_secret(key, &v)).transpose()
}

fn resolve_secret(
    key: &[u8; 32],
    input: &SecretEdit,
    old: Option<String>,
    required: bool,
    label: &str,
) -> Result<Option<String>, String> {
    if input.preserve {
        if required && old.as_ref().map(|v| v.is_empty()).unwrap_or(true) {
            return Err(format!("{label} 為必填。"));
        }
        return Ok(old);
    }
    match input.value.as_ref() {
        Some(value) if !value.is_empty() => Ok(Some(encrypt_secret(key, value)?)),
        _ if required => Err(format!("{label} 為必填。")),
        _ => Ok(None),
    }
}

fn insert_detail(
    conn: &Connection,
    key: &[u8; 32],
    record_id: i64,
    input: &RecordInput,
    old: Option<&OldEncryptedDetail>,
) -> Result<(), String> {
    match input.category.as_str() {
        CATEGORY_BANK => {
            let bank = input.bank.as_ref().ok_or_else(|| "銀行帳號欄位不完整。".to_string())?;
            let bank_name = required_plain(&bank.bank_name, "銀行名稱")?;
            conn.execute(
                "INSERT INTO bank_account_details(
                    record_id, bank_name, branch_name, user_code_enc, password_enc,
                    transaction_password_enc, account_suffix_enc, login_url, notes_enc
                 ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    record_id,
                    bank_name,
                    normalize_optional(bank.branch_name.clone()),
                    resolve_secret(key, &bank.user_code, old.and_then(|o| o.get("user_code_enc")), true, "使用者代號")?,
                    resolve_secret(key, &bank.password, old.and_then(|o| o.get("password_enc")), true, "密碼")?,
                    resolve_secret(key, &bank.transaction_password, old.and_then(|o| o.get("transaction_password_enc")), false, "第二組密碼")?,
                    resolve_secret(key, &bank.account_suffix, old.and_then(|o| o.get("account_suffix_enc")), false, "帳號末五碼")?,
                    normalize_optional(bank.login_url.clone()),
                    resolve_secret(key, &bank.notes, old.and_then(|o| o.get("notes_enc")), false, "備註")?,
                ],
            )
            .map_err(to_string)?;
        }
        CATEGORY_WEB => {
            let web = input.web.as_ref().ok_or_else(|| "網路帳號欄位不完整。".to_string())?;
            let platform_name = required_plain(&web.platform_name, "平台名稱")?;
            conn.execute(
                "INSERT INTO web_account_details(
                    record_id, platform_name, login_url, username_enc, password_enc,
                    login_method, recovery_email_enc, notes_enc
                 ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    record_id,
                    platform_name,
                    normalize_optional(web.login_url.clone()),
                    resolve_secret(key, &web.username, old.and_then(|o| o.get("username_enc")), true, "帳號 / Email")?,
                    resolve_secret(key, &web.password, old.and_then(|o| o.get("password_enc")), false, "密碼")?,
                    normalize_optional(web.login_method.clone()),
                    resolve_secret(key, &web.recovery_email, old.and_then(|o| o.get("recovery_email_enc")), false, "備用信箱")?,
                    resolve_secret(key, &web.notes, old.and_then(|o| o.get("notes_enc")), false, "備註")?,
                ],
            )
            .map_err(to_string)?;
        }
        CATEGORY_PERSONAL => {
            let personal = input.personal.as_ref().ok_or_else(|| "個人生活密碼欄位不完整。".to_string())?;
            let secret_type = required_plain(&personal.secret_type, "類型")?;
            conn.execute(
                "INSERT INTO personal_secret_details(
                    record_id, secret_type, secret_value_enc, location_enc, notes_enc
                 ) VALUES(?1, ?2, ?3, ?4, ?5)",
                params![
                    record_id,
                    secret_type,
                    resolve_secret(key, &personal.secret_value, old.and_then(|o| o.get("secret_value_enc")), true, "密碼 / PIN")?,
                    resolve_secret(key, &personal.location, old.and_then(|o| o.get("location_enc")), false, "位置")?,
                    resolve_secret(key, &personal.notes, old.and_then(|o| o.get("notes_enc")), false, "備註")?,
                ],
            )
            .map_err(to_string)?;
        }
        _ => return Err("未知管理類別。".into()),
    }
    Ok(())
}

struct OldEncryptedDetail(Vec<(String, Option<String>)>);

impl OldEncryptedDetail {
    fn get(&self, key: &str) -> Option<String> {
        self.0.iter().find(|(name, _)| name == key).and_then(|(_, value)| value.clone())
    }
}

fn old_encrypted_detail(conn: &Connection, id: i64, category: &str) -> Result<Option<OldEncryptedDetail>, String> {
    let detail = match category {
        CATEGORY_BANK => conn
            .query_row(
                "SELECT user_code_enc, password_enc, transaction_password_enc, account_suffix_enc, notes_enc
                 FROM bank_account_details WHERE record_id = ?1",
                params![id],
                |row| {
                    Ok(OldEncryptedDetail(vec![
                        ("user_code_enc".into(), row.get(0)?),
                        ("password_enc".into(), row.get(1)?),
                        ("transaction_password_enc".into(), row.get(2)?),
                        ("account_suffix_enc".into(), row.get(3)?),
                        ("notes_enc".into(), row.get(4)?),
                    ]))
                },
            )
            .optional()
            .map_err(to_string)?,
        CATEGORY_WEB => conn
            .query_row(
                "SELECT username_enc, password_enc, recovery_email_enc, notes_enc
                 FROM web_account_details WHERE record_id = ?1",
                params![id],
                |row| {
                    Ok(OldEncryptedDetail(vec![
                        ("username_enc".into(), row.get(0)?),
                        ("password_enc".into(), row.get(1)?),
                        ("recovery_email_enc".into(), row.get(2)?),
                        ("notes_enc".into(), row.get(3)?),
                    ]))
                },
            )
            .optional()
            .map_err(to_string)?,
        CATEGORY_PERSONAL => conn
            .query_row(
                "SELECT secret_value_enc, location_enc, notes_enc FROM personal_secret_details WHERE record_id = ?1",
                params![id],
                |row| {
                    Ok(OldEncryptedDetail(vec![
                        ("secret_value_enc".into(), row.get(0)?),
                        ("location_enc".into(), row.get(1)?),
                        ("notes_enc".into(), row.get(2)?),
                    ]))
                },
            )
            .optional()
            .map_err(to_string)?,
        _ => None,
    };
    Ok(detail)
}

fn bank_detail(conn: &Connection, key: &[u8; 32], id: i64) -> Result<BankDetail, String> {
    conn.query_row(
        "SELECT bank_name, branch_name, user_code_enc, password_enc, transaction_password_enc,
                account_suffix_enc, login_url, notes_enc
         FROM bank_account_details WHERE record_id = ?1",
        params![id],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, Option<String>>(4)?,
                row.get::<_, Option<String>>(5)?,
                row.get::<_, Option<String>>(6)?,
                row.get::<_, Option<String>>(7)?,
            ))
        },
    )
    .map_err(to_string)
    .and_then(|r| {
        Ok(BankDetail {
            bank_name: r.0,
            branch_name: r.1,
            user_code: decrypt_secret(key, &r.2)?,
            password: decrypt_secret(key, &r.3)?,
            transaction_password: decrypt_optional(key, r.4)?,
            account_suffix: decrypt_optional(key, r.5)?,
            login_url: r.6,
            notes: decrypt_optional(key, r.7)?,
        })
    })
}

fn web_detail(conn: &Connection, key: &[u8; 32], id: i64) -> Result<WebDetail, String> {
    conn.query_row(
        "SELECT platform_name, login_url, username_enc, password_enc, login_method,
                recovery_email_enc, notes_enc
         FROM web_account_details WHERE record_id = ?1",
        params![id],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, Option<String>>(4)?,
                row.get::<_, Option<String>>(5)?,
                row.get::<_, Option<String>>(6)?,
            ))
        },
    )
    .map_err(to_string)
    .and_then(|r| {
        Ok(WebDetail {
            platform_name: r.0,
            login_url: r.1,
            username: decrypt_secret(key, &r.2)?,
            password: decrypt_optional(key, r.3)?,
            login_method: r.4,
            recovery_email: decrypt_optional(key, r.5)?,
            notes: decrypt_optional(key, r.6)?,
        })
    })
}

fn personal_detail(conn: &Connection, key: &[u8; 32], id: i64) -> Result<PersonalDetail, String> {
    conn.query_row(
        "SELECT records.title, secret_type, secret_value_enc, location_enc, notes_enc
         FROM personal_secret_details
         JOIN records ON records.id = personal_secret_details.record_id
         WHERE record_id = ?1",
        params![id],
        |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, Option<String>>(4)?,
            ))
        },
    )
    .map_err(to_string)
    .and_then(|r| {
        Ok(PersonalDetail {
            name: r.0,
            secret_type: r.1,
            secret_value: decrypt_secret(key, &r.2)?,
            location: decrypt_optional(key, r.3)?,
            notes: decrypt_optional(key, r.4)?,
        })
    })
}

fn summary_detail(conn: &Connection, id: i64, category: &str) -> Result<(String, Option<String>), String> {
    match category {
        CATEGORY_BANK => conn
            .query_row(
                "SELECT COALESCE(branch_name, ''), login_url FROM bank_account_details WHERE record_id = ?1",
                params![id],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?)),
            )
            .map_err(to_string),
        CATEGORY_WEB => conn
            .query_row(
                "SELECT COALESCE(login_method, ''), login_url FROM web_account_details WHERE record_id = ?1",
                params![id],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?)),
            )
            .map_err(to_string),
        CATEGORY_PERSONAL => conn
            .query_row(
                "SELECT secret_type FROM personal_secret_details WHERE record_id = ?1",
                params![id],
                |row| Ok((row.get::<_, String>(0)?, None)),
            )
            .map_err(to_string),
        _ => Ok(("".into(), None)),
    }
}

fn title_and_search(input: &RecordInput) -> Result<(String, String), String> {
    let (title, parts) = match input.category.as_str() {
        CATEGORY_BANK => {
            let b = input.bank.as_ref().ok_or_else(|| "銀行帳號欄位不完整。".to_string())?;
            let title = required_plain(&b.bank_name, "銀行名稱")?;
            (title.clone(), vec![title, b.branch_name.clone().unwrap_or_default(), b.login_url.clone().unwrap_or_default()])
        }
        CATEGORY_WEB => {
            let w = input.web.as_ref().ok_or_else(|| "網路帳號欄位不完整。".to_string())?;
            let title = required_plain(&w.platform_name, "平台名稱")?;
            (title.clone(), vec![title, w.login_url.clone().unwrap_or_default(), w.login_method.clone().unwrap_or_default()])
        }
        CATEGORY_PERSONAL => {
            let p = input.personal.as_ref().ok_or_else(|| "個人生活密碼欄位不完整。".to_string())?;
            let title = required_plain(&p.name, "名稱")?;
            let secret_type = required_plain(&p.secret_type, "類型")?;
            (title.clone(), vec![title, secret_type])
        }
        _ => return Err("未知管理類別。".into()),
    };
    Ok((title, parts.join(" ").to_lowercase()))
}

fn replace_tags(conn: &Connection, record_id: i64, tag_ids: &[i64]) -> Result<(), String> {
    conn.execute("DELETE FROM record_tags WHERE record_id = ?1", params![record_id]).map_err(to_string)?;
    for tag_id in tag_ids {
        conn.execute(
            "INSERT OR IGNORE INTO record_tags(record_id, tag_id) VALUES(?1, ?2)",
            params![record_id, tag_id],
        )
        .map_err(to_string)?;
    }
    Ok(())
}

fn tags_all(conn: &Connection) -> Result<Vec<IdentityTag>, String> {
    let mut stmt = conn
        .prepare("SELECT id, name, color, description, created_at, updated_at FROM identity_tags ORDER BY name")
        .map_err(to_string)?;
    let tags = stmt.query_map([], tag_from_row)
        .map_err(to_string)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(to_string)?;
    Ok(tags)
}

fn tags_for_record(conn: &Connection, record_id: i64) -> Result<Vec<IdentityTag>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT identity_tags.id, identity_tags.name, identity_tags.color, identity_tags.description,
                    identity_tags.created_at, identity_tags.updated_at
             FROM identity_tags
             JOIN record_tags ON record_tags.tag_id = identity_tags.id
             WHERE record_tags.record_id = ?1
             ORDER BY identity_tags.name",
        )
        .map_err(to_string)?;
    let tags = stmt.query_map(params![record_id], tag_from_row)
        .map_err(to_string)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(to_string)?;
    Ok(tags)
}

fn tag_by_id(conn: &Connection, id: i64) -> Result<IdentityTag, String> {
    conn.query_row(
        "SELECT id, name, color, description, created_at, updated_at FROM identity_tags WHERE id = ?1",
        params![id],
        tag_from_row,
    )
    .map_err(to_string)
}

fn tag_from_row(row: &rusqlite::Row) -> rusqlite::Result<IdentityTag> {
    Ok(IdentityTag {
        id: row.get(0)?,
        name: row.get(1)?,
        color: row.get(2)?,
        description: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn seed_tags(conn: &Connection) -> Result<(), String> {
    let samples = [
        ("個人", "#2563eb", "個人常用身份"),
        ("家庭", "#16a34a", "家庭共享或生活相關"),
        ("財務", "#d97706", "銀行與財務相關"),
        ("正式環境", "#7c3aed", "正式服務或正式環境帳號"),
        ("測試帳號", "#64748b", "測試用途身份"),
    ];
    for (name, color, description) in samples {
        conn.execute(
            "INSERT OR IGNORE INTO identity_tags(name, color, description, created_at, updated_at)
             VALUES(?1, ?2, ?3, ?4, ?4)",
            params![name, color, description, now()],
        )
        .map_err(to_string)?;
    }
    Ok(())
}

fn set_setting(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO settings(key, value) VALUES(?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(to_string)?;
    Ok(())
}

fn get_setting(conn: &Connection, key: &str) -> Result<Option<String>, String> {
    conn.query_row("SELECT value FROM settings WHERE key = ?1", params![key], |row| row.get(0))
        .optional()
        .map_err(to_string)
}

fn read_security_settings(conn: &Connection) -> Result<SecuritySettings, String> {
    Ok(SecuritySettings {
        auto_lock_minutes: setting_u32(conn, "auto_lock_minutes", 10)?,
        clipboard_clear_seconds: setting_u32(conn, "clipboard_clear_seconds", 30)?,
    })
}

fn setting_u32(conn: &Connection, key: &str, default_value: u32) -> Result<u32, String> {
    Ok(get_setting(conn, key)?
        .and_then(|value| value.parse::<u32>().ok())
        .unwrap_or(default_value))
}

fn validate_security_settings(input: &SecuritySettings) -> Result<(), String> {
    if !(1..=240).contains(&input.auto_lock_minutes) {
        return Err("自動鎖定時間需介於 1 到 240 分鐘。".into());
    }
    if !(5..=300).contains(&input.clipboard_clear_seconds) {
        return Err("剪貼簿清除時間需介於 5 到 300 秒。".into());
    }
    Ok(())
}

fn audit(conn: &Connection, event_type: &str, target_id: Option<i64>) -> Result<(), String> {
    conn.execute(
        "INSERT INTO audit_events(event_type, target_id, created_at) VALUES(?1, ?2, ?3)",
        params![event_type, target_id, now()],
    )
    .map_err(to_string)?;
    Ok(())
}

fn validate_master_password(password: &str) -> Result<(), String> {
    if password.len() < 8 {
        return Err("主密碼至少需要 8 個字元。".into());
    }
    Ok(())
}

fn validate_category(category: &str) -> Result<(), String> {
    match category {
        CATEGORY_BANK | CATEGORY_WEB | CATEGORY_PERSONAL => Ok(()),
        _ => Err("未知管理類別。".into()),
    }
}

fn required_plain(value: &str, label: &str) -> Result<String, String> {
    let clean = value.trim();
    if clean.is_empty() {
        return Err(format!("{label} 為必填。"));
    }
    Ok(clean.to_string())
}

fn normalize_optional(value: Option<String>) -> Option<String> {
    value.and_then(|v| {
        let clean = v.trim().to_string();
        if clean.is_empty() { None } else { Some(clean) }
    })
}

fn normalize_color(value: &str) -> String {
    let clean = value.trim();
    if clean.starts_with('#') && (clean.len() == 7 || clean.len() == 4) {
        clean.to_string()
    } else {
        "#2563eb".into()
    }
}

fn now() -> String {
    Utc::now().to_rfc3339()
}

fn to_string<E: std::fmt::Display>(err: E) -> String {
    err.to_string()
}

fn lock_err<E: std::fmt::Display>(err: E) -> String {
    format!("狀態鎖定失敗：{err}")
}

#[cfg(target_os = "windows")]
fn find_uninstaller() -> Result<PathBuf, String> {
    if let Some(path) = registry_uninstaller("HKCU") {
        return Ok(path);
    }
    if let Some(path) = registry_uninstaller("HKLM") {
        return Ok(path);
    }

    let exe = std::env::current_exe().map_err(to_string)?;
    let install_dir = exe
        .parent()
        .ok_or_else(|| "無法判斷目前安裝目錄。".to_string())?;
    let candidate = install_dir.join("uninstall.exe");
    if candidate.exists() {
        return Ok(candidate);
    }

    Err("找不到解除安裝程式。請確認目前執行的是已安裝版本，或從 Windows「設定 > 應用程式」解除安裝。".into())
}

#[cfg(not(target_os = "windows"))]
fn find_uninstaller() -> Result<PathBuf, String> {
    Err("解除安裝按鈕目前只支援 Windows 安裝版。".into())
}

#[cfg(target_os = "windows")]
fn registry_uninstaller(root: &str) -> Option<PathBuf> {
    let output = Command::new("reg")
        .args([
            "query",
            &format!(r"{root}\Software\Microsoft\Windows\CurrentVersion\Uninstall\生活密碼小管家"),
            "/v",
            "UninstallString",
        ])
        .output()
        .ok()?;

    if !output.status.success() {
        return None;
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    stdout
        .lines()
        .find_map(|line| line.split("REG_SZ").nth(1))
        .map(str::trim)
        .and_then(extract_exe_path)
        .filter(|path| path.exists())
}

#[cfg(target_os = "windows")]
fn extract_exe_path(command: &str) -> Option<PathBuf> {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Some(rest) = trimmed.strip_prefix('"') {
        let end = rest.find('"')?;
        return Some(PathBuf::from(&rest[..end]));
    }
    let lower = trimmed.to_lowercase();
    let end = lower.find(".exe")?;
    Some(PathBuf::from(&trimmed[..end + 4]))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            fs::create_dir_all(&data_dir)?;
            let db_path = data_dir.join("vault.db");
            let state = app.state::<AppState>();
            *state.db_path.lock().expect("state mutex poisoned") = Some(db_path.clone());
            let conn = Connection::open(db_path)?;
            init_schema(&conn).map_err(|err| io::Error::new(io::ErrorKind::Other, err))?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_vault_status,
            create_vault,
            get_password_hint,
            unlock_vault,
            lock_vault,
            get_security_settings,
            update_security_settings,
            start_uninstall,
            list_tags,
            create_tag,
            update_tag,
            delete_tag,
            list_records,
            get_record,
            create_record,
            update_record,
            delete_record,
            get_copy_value,
            open_login_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running 生活密碼小管家");
}
