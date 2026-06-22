---
name: windows-local-desktop-tool
description: Build, maintain, package, and publish Windows single-machine desktop utilities. Use when developing local-only Windows apps such as password managers, record managers, small productivity tools, or offline desktop utilities with Tauri, React, TypeScript, Rust, SQLite, encryption, installer packaging, GitHub Releases, and user-facing documentation.
---

# Windows Local Desktop Tool

## Purpose

Use this skill to turn a Windows single-machine utility idea into a usable desktop app, a packaged installer, and a GitHub release.

Prefer a practical MVP first. Avoid cloud sync, browser extensions, mobile apps, multi-user collaboration, or complex account systems unless the user explicitly asks for them.

## Default Stack

- Desktop shell: Tauri 2
- Frontend: React + TypeScript + Vite
- Backend: Rust Tauri commands
- Database: SQLite
- Local storage: `%APPDATA%\<AppName>\`
- Installer: Tauri NSIS bundle
- Windows runtime: WebView2 offline installer when the user needs a self-contained setup experience
- Publishing: GitHub repo for source/docs, GitHub Releases for `.exe` or installer assets

For password or sensitive-data utilities, use:

- KDF: Argon2id
- Encryption: AES-256-GCM
- One nonce per encrypted field
- No plaintext master password storage
- No sensitive values in audit logs

## Workflow

### 1. Orient The Project

1. Check whether a project already exists in the current workspace.
2. Inspect `package.json`, `src-tauri/`, `README.md`, `.gitignore`, and current Git status.
3. Identify whether the app is development-only, MVP-ready, or release-ready.
4. Preserve user changes. Never reset or revert unrelated files.

### 2. Define The MVP Boundary

Capture these decisions before coding:

- Tool name and target users
- Target Windows versions
- Offline-only or connected behavior
- Data that must be encrypted
- Data that can remain searchable in plaintext
- Required CRUD flows
- Installer expectations
- Whether GitHub release, website download page, or Microsoft Store is needed

For sensitive utilities, explicitly warn that forgetting the master password can make existing data unrecoverable.

### 3. Build The Product, Not A Landing Page

Make the first screen the actual tool. Use dense, work-oriented Windows 11 style:

- Clear titlebar and sidebar
- Search at the top
- Left filters for categories/tags
- Center list/table
- Right panel only when details, add, or edit are useful
- Compact forms with required-field markers
- Password fields default hidden, with persistent eye buttons
- Toasts should auto-dismiss

Do not create decorative hero sections, marketing cards, or oversized empty layouts for desktop tools.

### 4. Implement Local Data And Security

For SQLite apps:

- Keep schema explicit and migration-friendly.
- Store searchable non-sensitive fields in plaintext.
- Store sensitive fields as encrypted blobs or encoded ciphertext.
- Keep the unlocked encryption key only in memory.
- Clear key on lock or app close.
- Add auto-lock and clipboard-clear settings.
- Keep audit events free of passwords, notes, or secret values.

For password-manager-like tools:

- Store KDF salt and params in vault metadata.
- Derive the vault key from the master password with Argon2id.
- Verify unlock by attempting authenticated decryption or checking encrypted verifier data.
- Never store or log the master password.

### 5. Implement UX Details That Prevent Real User Bugs

Include these details when relevant:

- First-run vault creation
- Password hint, but never password recovery
- Wrong password cannot reveal records
- Required labels with red stars
- Optional fields clearly optional by absence of required marker
- Edit forms preserve existing encrypted password fields unless user changes them
- Copy username/password quick actions
- Open login URL action
- Delete confirmation
- Tag deletion removes associations without deleting records
- Toast messages clear after a short timeout
- Sidebar menu button should visibly collapse or expand

### 6. Package For Normal Windows Users

Development machines need Rust, Node, MSVC, and Windows SDK. End users should not.

For Tauri:

- Build with `npm run tauri:build`.
- Use NSIS installer for normal users.
- Include WebView2 offline installer when users may not already have runtime dependencies.
- Set Windows release subsystem to GUI so launching the app does not show a console or PowerShell window.
- Verify the generated installer path and SHA256.

If the installer asset is larger than 100 MB, do not commit it to git. Put it in GitHub Releases.

### 7. Publish To GitHub

Use this pattern:

1. Source code and docs go into the GitHub repo.
2. Installer `.exe` goes into GitHub Releases.
3. Repo README includes:
   - Tool name
   - Current version
   - Supported OS
   - Download link
   - File size
   - SHA256
   - Changelog
   - Install instructions
   - Uninstall instructions
   - Privacy statement
   - Safety warning
4. Release notes repeat the file size, SHA256, and safety warnings.

Prefer stable ASCII release asset filenames, such as `LocalPassVault_0.1.0_x64-setup.exe`, when GitHub or Windows tooling mishandles Chinese filenames.

### 8. Validate Before Calling It Done

Run the relevant checks:

- `npm run build`
- `cargo check`
- `npm run tauri:build`
- Launch or inspect the release `.exe` to confirm Windows GUI subsystem
- Confirm installer exists
- Confirm SHA256
- Confirm GitHub Release asset uploaded
- Confirm Git status is clean

For UI fixes, verify with browser or headless Chrome when possible. Test the actual user-visible behavior, not only code paths.

## Delivery Checklist

Read `references/release-checklist.md` when preparing a release or GitHub upload.

When reporting completion to the user, include:

- What changed
- What was verified
- GitHub repo URL
- Release URL
- Direct download URL
- SHA256
- Known limitations such as unsigned installer or SmartScreen warning

Keep the report short and actionable.
