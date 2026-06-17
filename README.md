# 生活密碼小管家

生活密碼小管家是一個 Windows 單機版帳號密碼與重要密碼紀錄管理工具。

資料只保存在使用者自己的 Windows 電腦，不需要雲端、不需要伺服器、不需要註冊帳號。

## 下載

請到 GitHub Releases 下載最新的 Windows 安裝檔：

- 生活密碼小管家_0.1.0_x64-setup.exe

## 專案位置

主要程式碼位於：

- `LocalPass Vault/`

## 重要提醒

- 主密碼不會明文儲存。
- 忘記主密碼將無法解鎖既有資料。
- 敏感欄位會加密後保存於本機 SQLite database。
- 目前版本尚未簽章，Windows SmartScreen 可能顯示安全提示。

## 文件

- `LocalPass Vault/生活密碼小管家_安裝與使用說明.txt`
- `LocalPass Vault/生活密碼小管家_小工具建議資訊.md`
