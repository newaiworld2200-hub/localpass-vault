# 發布檢查表

發布 Windows 單機桌面小工具前使用這份檢查表。

## 產品

- 確認 App 名稱、版本、目標 Windows 版本。
- 確認 MVP 範圍與刻意延後的功能。
- 確認第一次啟動、解鎖、鎖定、新增、編輯、刪除、搜尋、設定流程。
- 確認 UI 標籤、必填星號、空狀態、toast 行為。

## 安全

- 確認敏感欄位有加密保存。
- 確認主密碼沒有被保存。
- 確認錯誤主密碼無法解鎖資料。
- 確認解鎖後的 key 只存在記憶體。
- 確認 App 鎖定或關閉時會清除 key。
- 確認剪貼簿清除倒數有效。
- 確認 audit log 不保存祕密值。

## 建置

- 執行 `npm run build`。
- 執行 `cargo check`。
- 執行 `npm run tauri:build`。
- 確認產生的 installer 位置。
- 確認 release `.exe` 使用 Windows GUI subsystem，而不是 Console subsystem。
- 產生 installer 的 SHA256。

## 文件

- 更新 README 的下載資訊。
- 新增或更新安裝與使用說明。
- 新增解除安裝說明。
- 新增隱私說明。
- 新增主密碼忘記無法復原的安全提醒。
- 新增更新紀錄或 release notes。

## GitHub

- Commit 原始碼與文件。
- 不要把超過 100 MB 的 installer commit 進 git。
- Push repo。
- 建立 GitHub Release。
- 將 installer 上傳為 release asset。
- 確認 release asset 名稱、大小、SHA256、直接下載 URL。

## 最終回報

回報內容包含：

- Repo URL
- Release URL
- 直接下載 URL
- 檔案大小
- SHA256
- 已執行的測試指令
- 已知提醒，特別是未簽章 installer / Windows SmartScreen
