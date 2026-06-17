import {
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileKey2,
  Folder,
  Globe2,
  Grid2X2,
  KeyRound,
  Lock,
  LogOut,
  Menu,
  MoreVertical,
  Plus,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import {
  call,
  Category,
  IdentityTag,
  RecordDetail,
  RecordSummary,
  SecuritySettings,
  VaultStatus,
  ViewMode,
} from "./api";

type SecretPayload = {
  value?: string | null;
  preserve: boolean;
  originalValue?: string | null;
};

type FormState = {
  category: Category;
  tagIds: number[];
  bank: {
    bank_name: string;
    branch_name: string;
    user_code: SecretPayload;
    password: SecretPayload;
    transaction_password: SecretPayload;
    account_suffix: SecretPayload;
    login_url: string;
    notes: SecretPayload;
  };
  web: {
    platform_name: string;
    login_url: string;
    username: SecretPayload;
    password: SecretPayload;
    login_method: string;
    recovery_email: SecretPayload;
    notes: SecretPayload;
  };
  personal: {
    name: string;
    secret_type: string;
    secret_value: SecretPayload;
    location: SecretPayload;
    notes: SecretPayload;
  };
};

const categoryLabels: Record<Category | "all", string> = {
  all: "全部",
  bank: "銀行帳號",
  web: "網路註冊帳號",
  personal: "個人生活密碼紀錄",
};

const categoryIcons: Record<Category | "all", ReactNode> = {
  all: <Grid2X2 size={17} />,
  bank: <Building2 size={17} />,
  web: <Globe2 size={17} />,
  personal: <KeyRound size={17} />,
};

const tagColors = ["#16a34a", "#f97316", "#0f9f9a", "#2563eb", "#64748b", "#dc2626", "#7c3aed"];
const defaultSecuritySettings: SecuritySettings = {
  auto_lock_minutes: 10,
  clipboard_clear_seconds: 30,
};
const initialParams = new URLSearchParams(window.location.search);
const initialView = (["vault", "tags", "settings"].includes(initialParams.get("view") || "")
  ? initialParams.get("view")
  : "vault") as ViewMode;
const initialEdit = initialParams.get("edit");

const emptySecret = (preserve = false, originalValue = ""): SecretPayload => ({ value: "", preserve, originalValue });

const makeEmptyForm = (category: Category = "bank"): FormState => ({
  category,
  tagIds: [],
  bank: {
    bank_name: "",
    branch_name: "",
    user_code: emptySecret(),
    password: emptySecret(),
    transaction_password: emptySecret(),
    account_suffix: emptySecret(),
    login_url: "",
    notes: emptySecret(),
  },
  web: {
    platform_name: "",
    login_url: "",
    username: emptySecret(),
    password: emptySecret(),
    login_method: "",
    recovery_email: emptySecret(),
    notes: emptySecret(),
  },
  personal: {
    name: "",
    secret_type: "Wi-Fi",
    secret_value: emptySecret(),
    location: emptySecret(),
    notes: emptySecret(),
  },
});

const formFromDetail = (detail: RecordDetail): FormState => {
  const form = makeEmptyForm(detail.category);
  form.tagIds = detail.tags.map((tag) => tag.id);
  if (detail.bank) {
    form.bank = {
      bank_name: detail.bank.bank_name,
      branch_name: detail.bank.branch_name ?? "",
      user_code: emptySecret(true, detail.bank.user_code),
      password: emptySecret(true, detail.bank.password),
      transaction_password: emptySecret(true, detail.bank.transaction_password ?? ""),
      account_suffix: emptySecret(true, detail.bank.account_suffix ?? ""),
      login_url: detail.bank.login_url ?? "",
      notes: emptySecret(true, detail.bank.notes ?? ""),
    };
  }
  if (detail.web) {
    form.web = {
      platform_name: detail.web.platform_name,
      login_url: detail.web.login_url ?? "",
      username: emptySecret(true, detail.web.username),
      password: emptySecret(true, detail.web.password ?? ""),
      login_method: detail.web.login_method ?? "",
      recovery_email: emptySecret(true, detail.web.recovery_email ?? ""),
      notes: emptySecret(true, detail.web.notes ?? ""),
    };
  }
  if (detail.personal) {
    form.personal = {
      name: detail.personal.name,
      secret_type: detail.personal.secret_type,
      secret_value: emptySecret(true, detail.personal.secret_value),
      location: emptySecret(true, detail.personal.location ?? ""),
      notes: emptySecret(true, detail.personal.notes ?? ""),
    };
  }
  return form;
};

export default function App() {
  const [status, setStatus] = useState<VaultStatus | null>(null);
  const [masterPassword, setMasterPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordHint, setPasswordHint] = useState("");
  const [shownPasswordHint, setShownPasswordHint] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const [tagFilter, setTagFilter] = useState<number | null>(null);
  const [view, setView] = useState<ViewMode>(initialView);
  const [tags, setTags] = useState<IdentityTag[]>([]);
  const [records, setRecords] = useState<RecordSummary[]>([]);
  const [selected, setSelected] = useState<RecordDetail | null>(null);
  const [editing, setEditing] = useState<RecordDetail | "new" | null>(initialEdit === "new" ? "new" : null);
  const [securitySettings, setSecuritySettings] = useState<SecuritySettings>(defaultSecuritySettings);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");

  const unlocked = status?.unlocked ?? false;
  const counts = useMemo(() => getCategoryCounts(records), [records]);

  useEffect(() => {
    refreshStatus().catch((err) => setError(String(err)));
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    Promise.all([loadTags(), loadRecords(), loadSecuritySettings()]).catch((err) => setError(String(err)));
  }, [unlocked]);

  useEffect(() => {
    if (!unlocked || !initialEdit || initialEdit === "new" || editing) return;
    const id = Number(initialEdit);
    if (!Number.isFinite(id) || id <= 0) return;
    call<RecordDetail>("get_record", { id })
      .then((record) => {
        setSelected(null);
        setEditing(record);
      })
      .catch((err) => setError(String(err)));
  }, [unlocked, editing]);

  useEffect(() => {
    if (unlocked) {
      loadRecords().catch((err) => setError(String(err)));
    }
  }, [query, category, tagFilter, unlocked]);

  useEffect(() => {
    if (!unlocked) return;
    const timeout = Math.max(1, securitySettings.auto_lock_minutes) * 60 * 1000;
    let timer = window.setTimeout(handleAutoLock, timeout);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(handleAutoLock, timeout);
    };
    window.addEventListener("mousemove", reset);
    window.addEventListener("keydown", reset);
    window.addEventListener("click", reset);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("mousemove", reset);
      window.removeEventListener("keydown", reset);
      window.removeEventListener("click", reset);
    };
  }, [unlocked, securitySettings.auto_lock_minutes]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function refreshStatus() {
    setStatus(await call<VaultStatus>("get_vault_status"));
  }

  async function loadTags() {
    setTags(await call<IdentityTag[]>("list_tags"));
  }

  async function loadRecords() {
    const next = await call<RecordSummary[]>("list_records", {
      query: query || null,
      category,
      tagId: tagFilter,
    });
    setRecords(next);
    if (next.length > 0 && !selected && !editing) {
      setSelected(await call<RecordDetail>("get_record", { id: next[0].id }));
    }
  }

  async function loadSecuritySettings() {
    setSecuritySettings(await call<SecuritySettings>("get_security_settings"));
  }

  async function unlockOrCreate(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (!status?.initialized) {
        if (masterPassword !== confirmPassword) {
          throw new Error("兩次輸入的主密碼不一致。");
        }
        await call("create_vault", { masterPassword, passwordHint });
      } else {
        await call("unlock_vault", { masterPassword });
      }
      setMasterPassword("");
      setConfirmPassword("");
      setPasswordHint("");
      setShownPasswordHint("");
      await refreshStatus();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function showPasswordHint() {
    setError("");
    const hint = await call<string | null>("get_password_hint");
    setShownPasswordHint(hint || "尚未設定主密碼提示詞。");
  }

  async function startUninstall() {
    setError("");
    const confirmed = window.confirm(
      "確定要解除安裝生活密碼小管家嗎？\n\n解除安裝程式會由 Windows 開啟，您仍可在卸載畫面選擇是否刪除本機資料。"
    );
    if (!confirmed) return;
    try {
      await call("start_uninstall");
    } catch (err) {
      setError(String(err));
    }
  }

  async function lockNow() {
    await call("lock_vault");
    setSelected(null);
    setEditing(null);
    setRecords([]);
    setTags([]);
    setStatus({ initialized: true, unlocked: false });
  }

  async function saveSecuritySettings(input: SecuritySettings) {
    const next = await call<SecuritySettings>("update_security_settings", { input });
    setSecuritySettings(next);
    setToast("安全性設定已儲存。");
  }

  async function handleAutoLock() {
    if (!unlocked) return;
    await lockNow();
    setToast("已因閒置自動鎖定。");
  }

  async function selectRecord(id: number) {
    setError("");
    setSelected(await call<RecordDetail>("get_record", { id }));
    setEditing(null);
    setView("vault");
  }

  async function editRecord(id: number) {
    setEditing(await call<RecordDetail>("get_record", { id }));
    setView("vault");
  }

  async function copyValue(id: number, kind: "account" | "password") {
    try {
      const value = await call<string>("get_copy_value", { id, kind });
      await navigator.clipboard.writeText(value);
      const clearSeconds = Math.max(5, securitySettings.clipboard_clear_seconds);
      setToast(kind === "account" ? `已複製帳號 / 使用者代號，${clearSeconds} 秒後清除剪貼簿。` : `已複製密碼，${clearSeconds} 秒後清除剪貼簿。`);
      window.setTimeout(async () => {
        try {
          if ((await navigator.clipboard.readText()) === value) {
            await navigator.clipboard.writeText("");
          }
        } catch {
          await navigator.clipboard.writeText("");
        }
      }, clearSeconds * 1000);
    } catch (err) {
      setError(String(err));
    }
  }

  async function openUrl(url?: string | null) {
    if (!url) return;
    try {
      await call("open_login_url", { url });
    } catch (err) {
      setError(String(err));
    }
  }

  async function removeRecord(id: number) {
    if (!window.confirm("確定刪除此紀錄？此操作無法復原。")) return;
    await call("delete_record", { id });
    if (selected?.id === id) setSelected(null);
    setEditing(null);
    await loadRecords();
  }

  async function saveRecord(payload: unknown, id?: number) {
    if (id) {
      await call("update_record", { id, input: payload });
    } else {
      await call("create_record", { input: payload });
    }
    setEditing(null);
    setSelected(null);
    await Promise.all([loadTags(), loadRecords()]);
    setToast("紀錄已儲存。");
  }

  if (!status) {
    return <div className="center-screen">載入生活密碼小管家...</div>;
  }

  if (!unlocked) {
    return (
      <AuthScreen
        initialized={status.initialized}
        masterPassword={masterPassword}
        confirmPassword={confirmPassword}
        passwordHint={passwordHint}
        shownPasswordHint={shownPasswordHint}
        busy={busy}
        error={error}
        onSubmit={unlockOrCreate}
        onMasterPassword={setMasterPassword}
        onConfirmPassword={setConfirmPassword}
        onPasswordHint={setPasswordHint}
        onShowPasswordHint={showPasswordHint}
        onStartUninstall={startUninstall}
      />
    );
  }

  return (
    <main className="app-shell">
      <header className="titlebar">
        <div className="app-mark">
          <ShieldCheck size={20} />
        </div>
        <strong>生活密碼小管家</strong>
        <span className="titlebar-spacer" />
      </header>

      <section className={`workspace ${editing ? "has-editor" : ""} ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        <aside className={`sidebar ${sidebarCollapsed ? "collapsed" : ""}`}>
          <button className="hamburger" title={sidebarCollapsed ? "展開選單" : "收合選單"} onClick={() => setSidebarCollapsed((current) => !current)}>
            <Menu size={20} />
          </button>

          <PanelTitle label="類別" />
          <nav className="filter-list">
            {(["all", "bank", "web", "personal"] as const).map((item) => (
              <button
                key={item}
                className={category === item && view === "vault" ? "active" : ""}
                title={categoryLabels[item]}
                onClick={() => {
                  setView("vault");
                  setCategory(item);
                  setEditing(null);
                }}
              >
                {categoryIcons[item]}
                <span>{categoryLabels[item]}</span>
                <b>{item === "all" ? records.length : counts[item]}</b>
              </button>
            ))}
          </nav>

          <PanelTitle label="身份標籤" />
          <nav className="filter-list tag-filter">
            {tags.map((tag) => (
              <button
                key={tag.id}
                className={tagFilter === tag.id && view === "vault" ? "active" : ""}
                title={tag.name}
                onClick={() => {
                  setView("vault");
                  setTagFilter(tagFilter === tag.id ? null : tag.id);
                  setEditing(null);
                }}
              >
                <span className="tag-outline" style={{ borderColor: tag.color }} />
                <span>{tag.name}</span>
              </button>
            ))}
          </nav>

          <div className="sidebar-bottom">
            <button className="nav-action lock-action" title="鎖定密碼庫" onClick={lockNow}>
              <Lock size={17} />
              <span>鎖定密碼庫</span>
            </button>
            <button className={view === "tags" ? "nav-action active" : "nav-action"} title="管理標籤" onClick={() => { setView("tags"); setEditing(null); }}>
              <Tag size={17} />
              <span>管理標籤</span>
            </button>
            <button className={view === "settings" ? "nav-action active" : "nav-action"} title="設定" onClick={() => { setView("settings"); setEditing(null); }}>
              <Settings size={17} />
              <span>設定</span>
            </button>
          </div>
        </aside>

        <section className="main-panel">
          <div className="commandbar">
            <label className="searchbox">
              <Search size={18} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜尋名稱、網址、銀行、平台、標籤"
              />
            </label>
            <button className="primary" onClick={() => { setView("vault"); setSelected(null); setEditing("new"); }}>
              <Plus size={18} />
              新增紀錄
            </button>
            <button className="secondary" onClick={() => { setView("tags"); setEditing(null); }}>
              <Folder size={17} />
              管理標籤
            </button>
            <button className="icon-button" title="更多">
              <MoreVertical size={18} />
            </button>
          </div>

          {view === "vault" && (
            <RecordTable
              records={records}
              selectedId={selected?.id ?? null}
              onSelect={selectRecord}
              onCopy={copyValue}
              onOpen={openUrl}
              onEdit={editRecord}
              onDelete={removeRecord}
            />
          )}
          {view === "tags" && <TagManagement tags={tags} records={records} onChanged={async () => { await loadTags(); await loadRecords(); }} />}
          {view === "settings" && <SettingsScreen settings={securitySettings} onSave={saveSecuritySettings} />}
        </section>

        {editing && (
          <aside className="detail-pane">
            <RecordForm
              detail={editing === "new" ? null : editing}
              tags={tags}
              onCancel={() => setEditing(null)}
              onSave={saveRecord}
              onTagCreated={async (tag) => {
                await loadTags();
                return tag;
              }}
            />
          </aside>
        )}
      </section>

      {(error || toast) && (
        <div className={error ? "toast error-toast" : "toast"} onClick={() => { setError(""); setToast(""); }}>
          {error || toast}
        </div>
      )}
    </main>
  );
}

function AuthScreen({
  initialized,
  masterPassword,
  confirmPassword,
  passwordHint,
  shownPasswordHint,
  busy,
  error,
  onSubmit,
  onMasterPassword,
  onConfirmPassword,
  onPasswordHint,
  onShowPasswordHint,
  onStartUninstall,
}: {
  initialized: boolean;
  masterPassword: string;
  confirmPassword: string;
  passwordHint: string;
  shownPasswordHint: string;
  busy: boolean;
  error: string;
  onSubmit: (event: FormEvent) => void;
  onMasterPassword: (value: string) => void;
  onConfirmPassword: (value: string) => void;
  onPasswordHint: (value: string) => void;
  onShowPasswordHint: () => void;
  onStartUninstall: () => void;
}) {
  return (
    <main className="auth-screen">
      <header className="titlebar auth-titlebar">
        <div className="app-mark">
          <ShieldCheck size={20} />
        </div>
        <strong>生活密碼小管家</strong>
      </header>
      <section className="auth-panel">
        <div className="brand-lock">
          <Lock size={32} />
        </div>
        <h1>生活密碼小管家</h1>
        <h2>{initialized ? "解鎖密碼庫" : "建立本機密碼庫"}</h2>
        <p>
          {initialized
            ? "輸入主密碼以解鎖本機資料。忘記主密碼將無法開啟。"
            : "第一次使用，請建立本機密碼庫、主密碼與提示詞以開始保護您的資料。"}
        </p>
        <form onSubmit={onSubmit}>
          <label>
            <FieldLabel label="主密碼" required />
            <input
              autoFocus
              type="password"
              value={masterPassword}
              onChange={(event) => onMasterPassword(event.target.value)}
              minLength={8}
              required
            />
          </label>
          {!initialized && (
            <>
              <label>
                <FieldLabel label="確認主密碼" required />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => onConfirmPassword(event.target.value)}
                  minLength={8}
                  required
                />
              </label>
              <label>
                <FieldLabel label="忘記密碼提示詞" required />
                <input
                  value={passwordHint}
                  onChange={(event) => onPasswordHint(event.target.value)}
                  placeholder="例如：只寫提示，不要寫出真正主密碼"
                  required
                />
              </label>
            </>
          )}
          {initialized && (
            <button type="button" className="link-button" onClick={onShowPasswordHint}>
              忘記主密碼？顯示提示詞
            </button>
          )}
          {shownPasswordHint && <div className="hint-box">提示詞：{shownPasswordHint}</div>}
          {error && <div className="error">{error}</div>}
          <button className="primary full" disabled={busy}>
            <KeyRound size={18} />
            {initialized ? "解鎖" : "建立密碼庫"}
          </button>
        </form>
        <div className="usage-box">
          <h3>小工具用途與簡單使用說明</h3>
          <p>生活密碼小管家用來集中保存銀行帳號、網路註冊帳號、Wi-Fi、門鎖、PIN 等個人生活密碼紀錄。</p>
          <ol>
            <li>第一次使用先建立主密碼與提示詞。</li>
            <li>解鎖後可新增不同類別的紀錄，並套用身份標籤方便搜尋。</li>
            <li>敏感欄位會加密保存在本機 SQLite，不會上傳雲端。</li>
          </ol>
          <strong>務必記得解鎖用的主密碼；忘記主密碼便無法開啟既有資料。</strong>
        </div>
        <div className="security-list">
          <SecurityItem title="資料只保存在這台 Windows 電腦" body="不需註冊帳號，不會上傳、不會同步。" />
          <SecurityItem title="主密碼不會明文儲存" body="主密碼只用於產生本機加密金鑰。" />
          <SecurityItem title="Argon2id" body="用於主密碼金鑰派生。" />
          <SecurityItem title="AES-256-GCM" body="用於加密所有敏感欄位。" />
        </div>
        <div className="db-hint">
          <Database size={22} />
          <div>
            <strong>本機資料庫位置</strong>
            <span>%APPDATA%\\生活密碼小管家\\vault.db</span>
          </div>
        </div>
        <div className="uninstall-box">
          <div>
            <strong>解除安裝</strong>
            <span>已安裝版本可從這裡開啟 Windows 解除安裝程式。</span>
          </div>
          <button type="button" className="danger-secondary" onClick={onStartUninstall}>
            <Trash2 size={16} />
            解除安裝
          </button>
        </div>
      </section>
    </main>
  );
}

function SecurityItem({ title, body }: { title: string; body: string }) {
  return (
    <div className="security-item">
      <CheckCircle2 size={20} />
      <div>
        <strong>{title}</strong>
        <span>{body}</span>
      </div>
    </div>
  );
}

function RecordTable({
  records,
  selectedId,
  onSelect,
  onCopy,
  onOpen,
  onEdit,
  onDelete,
}: {
  records: RecordSummary[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  onCopy: (id: number, kind: "account" | "password") => void;
  onOpen: (url?: string | null) => void;
  onEdit: (id: number) => void;
  onDelete: (id: number) => void;
}) {
  return (
    <section className="record-table-shell">
      <div className="table-header">
        <span>title</span>
        <span>category</span>
        <span>tags</span>
        <span>更新時間</span>
        <span />
      </div>
      <div className="record-table">
        {records.length === 0 ? (
          <div className="empty-state">
            <FileKey2 size={34} />
            <strong>目前沒有符合條件的紀錄</strong>
            <span>新增銀行帳號、網路註冊帳號或個人生活密碼紀錄。</span>
          </div>
        ) : (
          records.map((record) => (
            <article
              key={record.id}
              className={`record-row ${selectedId === record.id ? "selected" : ""}`}
              onClick={() => onSelect(record.id)}
            >
              <div className="record-title-cell">
                <CategoryIcon category={record.category} />
                <div>
                  <strong>{record.title}</strong>
                  <span>{record.login_url || record.subtitle || "本機紀錄"}</span>
                </div>
              </div>
              <span className="category-cell">{categoryLabels[record.category]}</span>
              <div className="chip-row">{record.tags.map((tag) => <TagChip key={tag.id} tag={tag} />)}</div>
              <time>{formatShortDate(record.updated_at)}</time>
              <div className="row-actions" onClick={(event) => event.stopPropagation()}>
                <button className="icon-button" title="複製帳號 / 使用者代號" onClick={() => onCopy(record.id, "account")}>
                  <Copy size={16} />
                </button>
                <button className="icon-button" title="複製密碼" onClick={() => onCopy(record.id, "password")}>
                  <KeyRound size={16} />
                </button>
                <button className="icon-button" title="開啟登入網址" disabled={!record.login_url} onClick={() => onOpen(record.login_url)}>
                  <ExternalLink size={16} />
                </button>
                <button className="icon-button" title="編輯" onClick={() => onEdit(record.id)}>
                  <Edit3 size={16} />
                </button>
                <button className="icon-button danger" title="刪除" onClick={() => onDelete(record.id)}>
                  <Trash2 size={16} />
                </button>
              </div>
            </article>
          ))
        )}
      </div>
      <footer className="table-footer">
        <span>共 {records.length} 筆紀錄</span>
        <div className="pager">
          <button className="icon-button" disabled><ChevronLeft size={16} /></button>
          <button className="page active">1</button>
          <button className="icon-button" disabled><ChevronRight size={16} /></button>
        </div>
      </footer>
    </section>
  );
}

function RecordDetails({ detail, onEdit, onOpen }: { detail: RecordDetail; onEdit: () => void; onOpen: (url?: string | null) => void }) {
  const [visible, setVisible] = useState(false);
  const url = detail.bank?.login_url ?? detail.web?.login_url;

  return (
    <section className="record-detail">
      <div className="detail-header">
        <div className="detail-title">
          <CategoryIcon category={detail.category} large />
          <div>
            <h2>{detail.title}</h2>
            <span>{categoryLabels[detail.category]}</span>
          </div>
        </div>
        <button className="icon-button" title="關閉詳情">
          <X size={17} />
        </button>
      </div>
      <div className="detail-actions">
        <button className="secondary" onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          {visible ? "隱藏密碼" : "顯示密碼"}
        </button>
        <button className="secondary" disabled={!url} onClick={() => onOpen(url)}>
          <ExternalLink size={16} />
          開啟網址
        </button>
        <button className="primary" onClick={onEdit}>
          <Edit3 size={16} />
          編輯
        </button>
      </div>
      <div className="chip-row detail-tags">{detail.tags.map((tag) => <TagChip key={tag.id} tag={tag} />)}</div>
      {detail.bank && (
        <DetailGrid
          visible={visible}
          rows={[
            ["銀行名稱", detail.bank.bank_name],
            ["分行名稱", detail.bank.branch_name],
            ["使用者代號", detail.bank.user_code, true],
            ["密碼", detail.bank.password, true],
            ["第二組密碼 / 交易密碼", detail.bank.transaction_password, true],
            ["帳號末五碼", detail.bank.account_suffix, true],
            ["登入網址", detail.bank.login_url],
            ["備註", detail.bank.notes, true],
          ]}
        />
      )}
      {detail.web && (
        <DetailGrid
          visible={visible}
          rows={[
            ["平台名稱", detail.web.platform_name],
            ["平台網址 / 登入網址", detail.web.login_url],
            ["帳號 / Email", detail.web.username, true],
            ["密碼", detail.web.password, true],
            ["登入方式", detail.web.login_method],
            ["備用信箱", detail.web.recovery_email, true],
            ["備註", detail.web.notes, true],
          ]}
        />
      )}
      {detail.personal && (
        <DetailGrid
          visible={visible}
          rows={[
            ["名稱", detail.personal.name],
            ["類型", detail.personal.secret_type],
            ["密碼 / PIN", detail.personal.secret_value, true],
            ["位置", detail.personal.location, true],
            ["備註", detail.personal.notes, true],
          ]}
        />
      )}
    </section>
  );
}

function RecordForm({
  detail,
  tags,
  onCancel,
  onSave,
  onTagCreated,
}: {
  detail: RecordDetail | null;
  tags: IdentityTag[];
  onCancel: () => void;
  onSave: (payload: unknown, id?: number) => Promise<void>;
  onTagCreated: (tag: IdentityTag) => Promise<IdentityTag>;
}) {
  const [form, setForm] = useState<FormState>(() => (detail ? formFromDetail(detail) : makeEmptyForm()));
  const [showSecrets, setShowSecrets] = useState(initialParams.get("showSecrets") === "1");
  const [quickTag, setQuickTag] = useState("");
  const [error, setError] = useState("");
  const isEdit = Boolean(detail);
  const selectedTags = useMemo(() => tags.filter((tag) => form.tagIds.includes(tag.id)), [tags, form.tagIds]);

  function patch<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateSecret(section: "bank" | "web" | "personal", key: string, value: string) {
    setForm((current) => ({
      ...current,
      [section]: {
        ...current[section],
        [key]: { value, preserve: false },
      },
    }));
  }

  function toggleTag(id: number) {
    setForm((current) => ({
      ...current,
      tagIds: current.tagIds.includes(id) ? current.tagIds.filter((item) => item !== id) : [...current.tagIds, id],
    }));
  }

  async function addQuickTag() {
    if (!quickTag.trim()) return;
    const tag = await call<IdentityTag>("create_tag", {
      input: { name: quickTag.trim(), color: tagColors[form.tagIds.length % tagColors.length], description: null },
    });
    await onTagCreated(tag);
    setForm((current) => ({ ...current, tagIds: [...current.tagIds, tag.id] }));
    setQuickTag("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const payload = {
      category: form.category,
      tag_ids: form.tagIds,
      bank: form.category === "bank" ? form.bank : null,
      web: form.category === "web" ? form.web : null,
      personal: form.category === "personal" ? form.personal : null,
    };
    try {
      await onSave(payload, detail?.id);
    } catch (err) {
      setError(String(err));
    }
  }

  return (
    <form className="record-form" onSubmit={submit}>
      <div className="detail-header">
        <div>
          <h2>{isEdit ? "編輯紀錄" : "新增紀錄"}</h2>
          <span>第一個欄位是管理類別，敏感欄位會加密保存。</span>
        </div>
        <button type="button" className="icon-button" title="取消" onClick={onCancel}>
          <X size={17} />
        </button>
      </div>

      <label>
        <FieldLabel label="管理類別" required />
        <select value={form.category} onChange={(event) => patch("category", event.target.value as Category)}>
          <option value="bank">銀行帳號</option>
          <option value="web">網路註冊帳號</option>
          <option value="personal">個人生活密碼紀錄</option>
        </select>
      </label>

      {form.category === "bank" && (
        <fieldset className="form-grid">
          <TextInput label="銀行名稱" required value={form.bank.bank_name} onChange={(bank_name) => patch("bank", { ...form.bank, bank_name })} />
          <TextInput label="分行名稱" value={form.bank.branch_name} onChange={(branch_name) => patch("bank", { ...form.bank, branch_name })} />
          <SecretInput label="使用者代號" required value={form.bank.user_code} show={showSecrets} onChange={(value) => updateSecret("bank", "user_code", value)} />
          <SecretInput label="密碼" required value={form.bank.password} show={showSecrets} onChange={(value) => updateSecret("bank", "password", value)} />
          <SecretInput label="第二組密碼 / 交易密碼" value={form.bank.transaction_password} show={showSecrets} onChange={(value) => updateSecret("bank", "transaction_password", value)} />
          <SecretInput label="帳號末五碼" value={form.bank.account_suffix} show={showSecrets} onChange={(value) => updateSecret("bank", "account_suffix", value)} />
          <TextInput label="登入網址" className="span-2" value={form.bank.login_url} onChange={(login_url) => patch("bank", { ...form.bank, login_url })} />
          <SecretInput label="備註" textarea className="span-2" value={form.bank.notes} show={showSecrets} onChange={(value) => updateSecret("bank", "notes", value)} />
        </fieldset>
      )}

      {form.category === "web" && (
        <fieldset className="form-grid">
          <TextInput label="平台名稱" required value={form.web.platform_name} onChange={(platform_name) => patch("web", { ...form.web, platform_name })} />
          <TextInput label="登入方式" value={form.web.login_method} onChange={(login_method) => patch("web", { ...form.web, login_method })} />
          <TextInput label="平台網址 / 登入網址" className="span-2" value={form.web.login_url} onChange={(login_url) => patch("web", { ...form.web, login_url })} />
          <SecretInput label="帳號 / Email" required value={form.web.username} show={showSecrets} onChange={(value) => updateSecret("web", "username", value)} />
          <SecretInput label="密碼" value={form.web.password} show={showSecrets} onChange={(value) => updateSecret("web", "password", value)} />
          <SecretInput label="備用信箱" className="span-2" value={form.web.recovery_email} show={showSecrets} onChange={(value) => updateSecret("web", "recovery_email", value)} />
          <SecretInput label="備註" textarea className="span-2" value={form.web.notes} show={showSecrets} onChange={(value) => updateSecret("web", "notes", value)} />
        </fieldset>
      )}

      {form.category === "personal" && (
        <fieldset className="form-grid">
          <TextInput label="名稱" required value={form.personal.name} onChange={(name) => patch("personal", { ...form.personal, name })} />
          <label>
            <FieldLabel label="類型" required />
            <select value={form.personal.secret_type} onChange={(event) => patch("personal", { ...form.personal, secret_type: event.target.value })}>
              <option>Wi-Fi</option>
              <option>門鎖</option>
              <option>行李箱</option>
              <option>保險箱</option>
              <option>PIN</option>
              <option>其他</option>
            </select>
          </label>
          <SecretInput label="密碼 / PIN" required className="span-2" value={form.personal.secret_value} show={showSecrets} onChange={(value) => updateSecret("personal", "secret_value", value)} />
          <SecretInput label="位置" className="span-2" value={form.personal.location} show={showSecrets} onChange={(value) => updateSecret("personal", "location", value)} />
          <SecretInput label="備註" textarea className="span-2" value={form.personal.notes} show={showSecrets} onChange={(value) => updateSecret("personal", "notes", value)} />
        </fieldset>
      )}

      <div className="form-subtitle">身份標籤</div>
      <div className="tag-choice-list">
        {tags.map((tag) => (
          <button type="button" key={tag.id} className={form.tagIds.includes(tag.id) ? "chosen" : ""} onClick={() => toggleTag(tag.id)}>
            <span className="tag-outline" style={{ borderColor: tag.color }} />
            {tag.name}
          </button>
        ))}
      </div>
      <div className="quick-tag">
        <input value={quickTag} onChange={(event) => setQuickTag(event.target.value)} placeholder="快速新增身份標籤" />
        <button type="button" className="secondary" onClick={addQuickTag}>
          <Plus size={15} />
        </button>
      </div>
      {selectedTags.length > 0 && <div className="chip-row">{selectedTags.map((tag) => <TagChip key={tag.id} tag={tag} />)}</div>}

      <button type="button" className="secondary full" onClick={() => setShowSecrets(!showSecrets)}>
        {showSecrets ? <EyeOff size={16} /> : <Eye size={16} />}
        {showSecrets ? "隱藏密碼欄位" : "顯示密碼欄位"}
      </button>
      {error && <div className="error">{error}</div>}
      <div className="form-actions">
        <button type="button" className="secondary" onClick={onCancel}>取消</button>
        <button className="primary">
          <Save size={16} />
          儲存
        </button>
      </div>
    </form>
  );
}

function TagManagement({ tags, records, onChanged }: { tags: IdentityTag[]; records: RecordSummary[]; onChanged: () => Promise<void> }) {
  const [selected, setSelected] = useState<IdentityTag | null>(tags[0] ?? null);
  const [name, setName] = useState(selected?.name ?? "");
  const [color, setColor] = useState(selected?.color ?? tagColors[0]);
  const [description, setDescription] = useState(selected?.description ?? "");
  const [search, setSearch] = useState("");

  useEffect(() => {
    setName(selected?.name ?? "");
    setColor(selected?.color ?? tagColors[0]);
    setDescription(selected?.description ?? "");
  }, [selected]);

  const filteredTags = tags.filter((tag) => tag.name.toLowerCase().includes(search.toLowerCase()));
  const selectedRecords = selected ? records.filter((record) => record.tags.some((tag) => tag.id === selected.id)) : [];

  async function saveTag(event: FormEvent) {
    event.preventDefault();
    const input = { name, color, description: description || null };
    if (selected) {
      const updated = await call<IdentityTag>("update_tag", { id: selected.id, input });
      setSelected(updated);
    } else {
      const created = await call<IdentityTag>("create_tag", { input });
      setSelected(created);
    }
    await onChanged();
  }

  async function deleteTag(tag: IdentityTag) {
    if (!window.confirm("刪除標籤不會刪除紀錄，只會移除標籤關聯。確定刪除？")) return;
    await call("delete_tag", { id: tag.id });
    setSelected(null);
    await onChanged();
  }

  return (
    <section className="tag-page">
      <div className="page-heading">
        <div>
          <h2>身份標籤管理</h2>
          <span>建立、編輯、刪除自訂身份標籤；刪除標籤不會刪除紀錄。</span>
        </div>
        <button
          className="primary"
          onClick={() => {
            setSelected(null);
            setName("");
            setColor(tagColors[0]);
            setDescription("");
          }}
        >
          <Plus size={17} />
          新增身份標籤
        </button>
      </div>
      <div className="tag-layout">
        <section className="tag-table-panel">
          <label className="searchbox compact">
            <Search size={16} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜尋標籤" />
          </label>
          <div className="tag-table">
            {filteredTags.map((tag) => (
              <button key={tag.id} className={selected?.id === tag.id ? "tag-row active" : "tag-row"} onClick={() => setSelected(tag)}>
                <span className="tag-outline" style={{ borderColor: tag.color }} />
                <strong>{tag.name}</strong>
                <span>{records.filter((record) => record.tags.some((item) => item.id === tag.id)).length} 筆</span>
                <Edit3 size={14} />
              </button>
            ))}
          </div>
        </section>
        <form className="tag-editor" onSubmit={saveTag}>
          <h3>{selected ? "編輯" : "新增身份標籤"}</h3>
          <label>
            標籤名稱
            <input value={name} onChange={(event) => setName(event.target.value)} required />
          </label>
          <label>
            顏色
            <div className="color-row">
              {tagColors.map((item) => (
                <button
                  type="button"
                  key={item}
                  title={item}
                  className={color === item ? "swatch active" : "swatch"}
                  style={{ background: item }}
                  onClick={() => setColor(item)}
                />
              ))}
            </div>
          </label>
          <label>
            描述
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <div className="form-actions">
            {selected && (
              <button type="button" className="secondary danger-text" onClick={() => deleteTag(selected)}>
                <Trash2 size={16} />
                刪除
              </button>
            )}
            <button className="primary">
              <Save size={16} />
              儲存
            </button>
          </div>
          <div className="association-list">
            <strong>套用紀錄數：{selectedRecords.length}</strong>
            {selectedRecords.map((record) => (
              <span key={record.id}>{record.title}</span>
            ))}
          </div>
        </form>
      </div>
    </section>
  );
}

function SettingsScreen({ settings, onSave }: { settings: SecuritySettings; onSave: (settings: SecuritySettings) => Promise<void> }) {
  const [autoLockMinutes, setAutoLockMinutes] = useState(String(settings.auto_lock_minutes));
  const [clipboardClearSeconds, setClipboardClearSeconds] = useState(String(settings.clipboard_clear_seconds));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setAutoLockMinutes(String(settings.auto_lock_minutes));
    setClipboardClearSeconds(String(settings.clipboard_clear_seconds));
  }, [settings]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const input = {
      auto_lock_minutes: Number(autoLockMinutes),
      clipboard_clear_seconds: Number(clipboardClearSeconds),
    };
    if (!Number.isFinite(input.auto_lock_minutes) || input.auto_lock_minutes < 1 || input.auto_lock_minutes > 240) {
      setError("自動鎖定時間需介於 1 到 240 分鐘。");
      return;
    }
    if (!Number.isFinite(input.clipboard_clear_seconds) || input.clipboard_clear_seconds < 5 || input.clipboard_clear_seconds > 300) {
      setError("剪貼簿清除時間需介於 5 到 300 秒。");
      return;
    }
    setSaving(true);
    try {
      await onSave(input);
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="settings-page">
      <div className="page-heading">
        <div>
          <h2>設定</h2>
          <span>本機安全性、剪貼簿清除與操作紀錄。</span>
        </div>
      </div>
      <div className="settings-grid">
        <form className="settings-section" onSubmit={submit}>
          <h3>安全性</h3>
          <label className="setting-input-row">
            <span>自動鎖定</span>
            <div>
              <input
                type="number"
                min={1}
                max={240}
                value={autoLockMinutes}
                onChange={(event) => setAutoLockMinutes(event.target.value)}
                required
              />
              <b>分鐘</b>
            </div>
          </label>
          <label className="setting-input-row">
            <span>複製後清除剪貼簿</span>
            <div>
              <input
                type="number"
                min={5}
                max={300}
                value={clipboardClearSeconds}
                onChange={(event) => setClipboardClearSeconds(event.target.value)}
                required
              />
              <b>秒</b>
            </div>
          </label>
          <SettingRow label="主密碼金鑰派生" value="Argon2id" />
          <SettingRow label="欄位加密" value="AES-256-GCM" />
          {error && <div className="error">{error}</div>}
          <button className="secondary" disabled={saving}>
            <Save size={16} />
            {saving ? "儲存中" : "儲存設定"}
          </button>
        </form>
        <section className="settings-section">
          <h3>本機資料庫</h3>
          <SettingRow label="密碼庫版本" value="1" />
          <SettingRow label="建立時間" value="2026/06/17 10:15" />
          <SettingRow label="資料庫" value="%APPDATA%\\生活密碼小管家\\vault.db" />
          <p className="muted-note">SQLite 中不得出現明文密碼、明文備註或明文使用者代號。</p>
        </section>
        <section className="settings-section wide">
          <h3>操作紀錄</h3>
          <p className="muted-note">不保存密碼內容，只記錄事件類型與目標 ID。</p>
          <div className="audit-table">
            {["vault_unlocked", "record_created", "record_updated", "tag_deleted"].map((event, index) => (
              <div key={event}>
                <span>{event}</span>
                <span>target_id: {index === 0 ? "-" : index}</span>
                <time>2026/06/17 10:{15 + index}</time>
              </div>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="setting-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function DetailGrid({ rows, visible }: { rows: Array<[string, string | null | undefined, boolean?]>; visible: boolean }) {
  return (
    <div className="detail-grid">
      {rows.map(([label, value, secret]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{secret && !visible && value ? "••••••••" : value || "—"}</strong>
        </div>
      ))}
    </div>
  );
}

function TextInput({
  label,
  value,
  required,
  className,
  onChange,
}: {
  label: string;
  value: string;
  required?: boolean;
  className?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className={className}>
      <FieldLabel label={label} required={required} />
      <input value={value} required={required} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function SecretInput({
  label,
  value,
  show,
  required,
  textarea,
  className,
  onChange,
}: {
  label: string;
  value: SecretPayload;
  show: boolean;
  required?: boolean;
  textarea?: boolean;
  className?: string;
  onChange: (value: string) => void;
}) {
  const [localVisible, setLocalVisible] = useState(false);
  const visible = show || localVisible;
  const placeholder = value.preserve ? "保留原值，輸入新內容才會覆蓋" : "";
  const displayValue = value.preserve && visible && !value.value ? value.originalValue ?? "" : value.value ?? "";
  return (
    <label className={className}>
      <FieldLabel label={label} required={required} />
      {textarea ? (
        <textarea value={displayValue} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <div className="secret-control">
          <input
            type={visible ? "text" : "password"}
            value={displayValue}
            required={required && !value.preserve}
            placeholder={placeholder}
            onChange={(event) => onChange(event.target.value)}
          />
          <button
            type="button"
            className="field-eye"
            title={visible ? "隱藏欄位內容" : "顯示欄位內容"}
            onClick={() => setLocalVisible((current) => !current)}
          >
            {visible ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
      )}
    </label>
  );
}

function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <span className="field-label">
      {label}
      {required && <b>*</b>}
    </span>
  );
}

function PanelTitle({ label }: { label: string }) {
  return <div className="panel-title">{label}</div>;
}

function CategoryIcon({ category, large = false }: { category: Category; large?: boolean }) {
  const icon = category === "bank" ? <Building2 size={large ? 26 : 20} /> : category === "web" ? <Globe2 size={large ? 26 : 20} /> : <KeyRound size={large ? 26 : 20} />;
  return <span className={`category-icon ${category} ${large ? "large" : ""}`}>{icon}</span>;
}

function TagChip({ tag }: { tag: IdentityTag }) {
  return (
    <span className="tag-chip" style={{ borderColor: tag.color, color: tag.color }}>
      {tag.name}
    </span>
  );
}

function getCategoryCounts(records: RecordSummary[]) {
  return {
    bank: records.filter((record) => record.category === "bank").length,
    web: records.filter((record) => record.category === "web").length,
    personal: records.filter((record) => record.category === "personal").length,
  };
}

function formatShortDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("zh-TW", { month: "2-digit", day: "2-digit" });
}
