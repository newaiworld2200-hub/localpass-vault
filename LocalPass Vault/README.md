# 生活密碼小管家

生活密碼小管家是 Windows 單機版帳號密碼與重要密碼紀錄管理桌面程式 MVP。資料保存在本機 SQLite，敏感欄位使用 Argon2id 派生的 AES-256-GCM 金鑰逐欄位加密。

## 技術

- Desktop App: Tauri 2
- Frontend: React 18 + TypeScript + Vite
- Backend: Rust Tauri commands
- Database: SQLite via `rusqlite`
- Encryption: Argon2id + AES-256-GCM
- UI Icons: `lucide-react`

## 開發環境

需要先安裝：

- Node.js 20+ / npm
- Rust + Cargo: https://rustup.rs/
- Visual Studio Build Tools 2022，包含 MSVC 與 Windows SDK
- Microsoft Edge WebView2 Runtime

安裝套件：

```powershell
npm install
```

啟動桌面開發模式：

```powershell
npm run tauri:dev
```

只檢查前端建置：

```powershell
npm run build
```

在尚未安裝 Rust / MSVC 前，可以用 mock IPC 預覽 UI：

```powershell
npm run dev -- --host 127.0.0.1
```

然後開啟：

```text
http://127.0.0.1:1420/?mock=unlocked
http://127.0.0.1:1420/?mock=unlocked&view=tags
http://127.0.0.1:1420/?mock=unlocked&view=settings
http://127.0.0.1:1420/?mock=unlocked&edit=new
```

## 打包 Windows exe

```powershell
npm run tauri:build
```

完成後安裝檔與可執行檔會輸出在：

```text
src-tauri/target/release/bundle/
```

目前 Windows 安裝檔輸出：

```text
src-tauri/target/release/bundle/nsis/生活密碼小管家_0.1.0_x64-setup.exe
```

交付一般使用者時，請提供 NSIS 安裝檔。專案已設定：

- `bundle.targets = ["nsis"]`
- `bundle.windows.webviewInstallMode.type = "offlineInstaller"`
- `bundle.windows.webviewInstallMode.silent = true`

因此安裝檔會內嵌 Microsoft Edge WebView2 Runtime 離線安裝器。使用者端不需要安裝 Rust、Cargo、Visual Studio Build Tools 或 Node.js；這些只是在開發機編譯與打包時需要。

## 主要結構

```text
src/
  App.tsx          React UI、表單、搜尋篩選、標籤管理
  main.tsx         React 入口
  styles.css       Windows 11 風格介面樣式
src-tauri/
  src/lib.rs       SQLite schema、Argon2id、AES-GCM、Tauri commands
  src/main.rs      Tauri app 入口
  Cargo.toml       Rust 相依套件
  tauri.conf.json  Tauri 設定
  capabilities/    Tauri v2 權限設定
```

## MVP 功能

- 第一次啟動建立本機 vault
- 使用主密碼建立與解鎖 vault，主密碼不明文儲存
- Argon2id KDF，AES-256-GCM 加密敏感欄位
- 每個敏感欄位使用不同 nonce
- SQLite 保存資料
- 錯誤主密碼無法解鎖與讀取資料
- 三種管理類別與動態表單：銀行帳號、網路註冊帳號、個人生活密碼紀錄
- 身份標籤新增、編輯、刪除與多標籤套用
- 搜尋名稱、網址、銀行/平台名稱、標籤
- 依管理類別與身份標籤篩選
- 紀錄新增、編輯、刪除
- 快速複製帳號/使用者代號與密碼
- 複製到剪貼簿後 30 秒清除
- 開啟登入網址
- 密碼預設遮蔽
- 編輯時密碼欄位可保持未修改，不會不必要覆蓋
- 閒置 10 分鐘自動鎖定
- 鎖定時清除記憶體中的 vault key
- audit_events 不保存密碼內容

## 尚未納入 MVP

- 雲端同步
- 自動登入
- 瀏覽器外掛
- 手機 App
- 多使用者協作
- 匯入/匯出
- 密碼產生器
- Windows Hello / 生物辨識解鎖

## 測試建議

1. `npm run build` 確認 React + TypeScript + Vite 建置成功。
2. 安裝 Rust/MSVC 後執行 `npm run tauri:dev`。
3. 第一次啟動建立 vault，關閉後重新啟動並用主密碼解鎖。
4. 用錯誤主密碼確認無法解鎖。
5. 各新增一筆銀行帳號、網路註冊帳號、個人生活密碼紀錄。
6. 編輯紀錄但不輸入密碼欄位，確認原密碼仍可複製。
7. 建立、編輯、刪除標籤，確認刪除標籤不刪紀錄。
8. 用 SQLite viewer 檢查 `*_enc` 欄位，確認看不到明文密碼、備註、使用者代號。
