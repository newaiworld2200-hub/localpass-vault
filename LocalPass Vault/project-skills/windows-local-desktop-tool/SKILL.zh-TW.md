---
name: windows-local-desktop-tool
description: 開發、維護、打包與發布 Windows 單機桌面小工具。適用於本機離線工具，例如密碼管理、紀錄管理、生產力小工具、SQLite 本機資料庫、Tauri、React、TypeScript、Rust、加密、安裝檔打包、GitHub Releases 與使用者文件整理。
---

# Windows 單機小工具開發 Skill

## 目的

使用這份 Skill，把一個 Windows 單機小工具想法，整理成可使用的桌面 App、可安裝的 Windows 安裝檔，以及可公開下載的 GitHub Release。

優先完成實際可用的 MVP。除非使用者明確要求，否則先不要加入雲端同步、瀏覽器外掛、手機 App、多使用者協作、會員帳號系統等大型功能。

## 預設技術棧

- 桌面程式框架：Tauri 2
- 前端：React + TypeScript + Vite
- 後端：Rust Tauri commands
- 資料庫：SQLite
- 本機資料位置：`%APPDATA%\<AppName>\`
- 安裝檔：Tauri NSIS bundle
- Windows runtime：若要讓一般使用者安裝即用，打包 WebView2 offline installer
- 發布方式：GitHub repo 放原始碼與文件，GitHub Releases 放 `.exe` 或安裝檔

若工具涉及密碼或敏感資料，預設使用：

- KDF：Argon2id
- 加密：AES-256-GCM
- 每個加密欄位使用獨立 nonce
- 不保存明文主密碼
- audit log 不保存密碼、備註、祕密值等敏感內容

## 開發流程

### 1. 先盤點專案現況

1. 檢查目前資料夾是否已有專案。
2. 查看 `package.json`、`src-tauri/`、`README.md`、`.gitignore` 與 Git 狀態。
3. 判斷目前是開發中、MVP 可驗收，或已接近 release。
4. 保留使用者既有變更，不要 reset 或 revert 無關檔案。

### 2. 定義 MVP 範圍

開發前先確認：

- 工具名稱與目標使用者
- 目標 Windows 版本
- 是否完全離線、是否需要連網
- 哪些資料必須加密
- 哪些資料可保留明文以便搜尋
- 必要 CRUD 流程
- 安裝檔需求
- 是否需要 GitHub Release、下載頁、Microsoft Store

若是敏感資料工具，必須明確提醒：主密碼忘記後，既有資料可能無法復原。

### 3. 做真正工具，不做 landing page

第一畫面應該是實際可操作的工具，不是行銷頁。Windows 11 工具型 UI 建議：

- 清楚的 titlebar 與 sidebar
- 上方搜尋欄
- 左側分類與標籤篩選
- 中間列表或表格
- 右側面板只在需要查看、新增、編輯時出現
- 表單密集但清楚
- 必填欄位加紅色星號
- 密碼欄位預設遮蔽，並保留小眼睛顯示/隱藏
- Toast 提示要自動消失

避免大面積裝飾、hero 區、行銷卡片、過度留白。

### 4. 實作本機資料與安全性

SQLite 工具建議：

- schema 明確，方便日後 migration。
- 可搜尋的非敏感欄位可明文保存。
- 敏感欄位保存為加密資料。
- 解鎖後的加密 key 只存在記憶體。
- App 鎖定或關閉時清除 key。
- 提供自動鎖定與剪貼簿清除時間設定。
- 操作紀錄不得保存密碼、備註或祕密值。

密碼管理類工具建議：

- 在 vault metadata 保存 KDF salt 與參數。
- 使用 Argon2id 從主密碼派生 vault key。
- 透過 authenticated decryption 或 encrypted verifier 驗證解鎖。
- 不保存、不記錄主密碼。

### 5. 補齊真實使用者會遇到的 UX 細節

依情境加入：

- 第一次啟動建立 vault
- 主密碼提示詞，但不要提供密碼還原
- 錯誤主密碼不得讀取資料
- 必填欄位有紅色星號
- 非必填欄位不標星號
- 編輯時密碼欄位可保留原值，不要未修改也覆蓋
- 複製帳號/密碼快捷按鈕
- 開啟登入網址
- 刪除確認
- 刪除標籤只移除關聯，不刪除紀錄
- Toast 幾秒後自動消失
- 側邊欄 menu 按鈕要能收合/展開

### 6. 打包給一般 Windows 使用者

開發機需要 Rust、Node、MSVC、Windows SDK；一般使用者不應該需要這些。

Tauri 打包建議：

- 使用 `npm run tauri:build`。
- 一般使用者提供 NSIS installer。
- 若使用者電腦可能缺少 WebView2，打包 WebView2 offline installer。
- release app 要設成 Windows GUI subsystem，避免開啟時跳出 Console / PowerShell 視窗。
- 確認 installer 路徑與 SHA256。

若安裝檔超過 100 MB，不要 commit 到 git，請放 GitHub Releases。

### 7. 發布到 GitHub

建議格式：

1. 原始碼與文件放 GitHub repo。
2. 安裝檔 `.exe` 放 GitHub Releases。
3. Repo README 放：
   - 工具名稱
   - 目前版本
   - 支援系統
   - 下載連結
   - 檔案大小
   - SHA256
   - 更新紀錄
   - 安裝說明
   - 解除安裝說明
   - 隱私說明
   - 安全提醒
4. Release notes 重複列出檔案大小、SHA256、安全提醒。

若 GitHub 或 Windows 對中文檔名處理不穩，公開 release asset 建議使用穩定英文檔名，例如 `LocalPassVault_0.1.0_x64-setup.exe`。

### 8. 驗收後才回報完成

視任務執行：

- `npm run build`
- `cargo check`
- `npm run tauri:build`
- 檢查 release `.exe` 是 Windows GUI subsystem，不是 Console subsystem
- 確認 installer 存在
- 確認 SHA256
- 確認 GitHub Release asset 已上傳
- 確認 Git status 乾淨

UI 修正盡量用瀏覽器或 headless Chrome 驗證。要測使用者真正看得到的行為，不只看程式碼。

## 交付檢查表

準備 release 或 GitHub 上傳時，閱讀：

- `references/release-checklist.zh-TW.md`

回報使用者時包含：

- 修改了什麼
- 驗證了什麼
- GitHub repo URL
- Release URL
- 直接下載 URL
- SHA256
- 已知限制，例如未簽章安裝檔或 SmartScreen 提醒

回報要短、清楚、可操作。
