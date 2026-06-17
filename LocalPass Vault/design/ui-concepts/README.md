# LocalPass Vault UI/UX Concepts

This folder contains Image 2.0 UI/UX concept screens for the LocalPass Vault desktop MVP.

## Screens

1. `01-onboarding-create-vault.png`
   - First launch flow for creating a local vault.
   - Emphasizes local-only storage, master password safety, Argon2id, and AES-256-GCM.

2. `02-unlock-error.png`
   - Locked vault flow with wrong-password error state.
   - Keeps the screen focused and avoids account recovery promises.

3. `03-main-workspace.png`
   - Primary unlocked workspace.
   - Uses a three-zone desktop layout: left filters, center records, right detail pane.

4. `04-record-form-variants.png`
   - Add/edit record flow with category-first dynamic forms.
   - Shows bank, web account, and personal secret variants.

5. `05-identity-tags.png`
   - Identity tag management.
   - Supports custom name, color, description, edit, delete, and record association overview.

6. `06-settings-security.png`
   - Security and settings screen.
   - Covers auto-lock, clipboard clearing, local database info, vault version, and audit events.

## Design Direction

- Windows 11 Fluent-inspired desktop utility.
- Real working app UI, not a landing page.
- Light neutral background with white work surfaces.
- Blue primary action, slate text, subtle borders.
- Tag colors are functional: green, amber, blue, red, gray, purple.
- Compact, table-friendly density for long-term management of many records.
- Passwords and sensitive values are masked by default.
- Icon-only buttons are used for quick row actions with tooltips in implementation.

## Implementation Notes

- Keep the app shell stable: titlebar, top command/search bar, left navigation, center list, right detail/edit pane.
- Keep the first field in the record form as `管理類別`.
- Use two-column forms only where labels and fields remain readable.
- Do not add marketing hero sections, cloud sync messaging, registration screens, or decorative background art.
- Image text may contain minor generation artifacts; implementation copy should use the product requirements and source code strings as the source of truth.
