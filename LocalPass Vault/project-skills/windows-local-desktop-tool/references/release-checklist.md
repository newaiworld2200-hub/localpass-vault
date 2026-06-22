# Release Checklist

Use this checklist before publishing a Windows single-machine desktop utility.

## Product

- Confirm the app name, version, and target Windows versions.
- Confirm MVP scope and intentionally deferred features.
- Confirm first-run, unlock, lock, add, edit, delete, search, and settings flows.
- Confirm UI labels, required markers, empty states, and toast behavior.

## Security

- Confirm sensitive fields are encrypted at rest.
- Confirm master password is not stored.
- Confirm wrong password cannot unlock data.
- Confirm decrypted key only lives in memory after unlock.
- Confirm app lock or close clears the key.
- Confirm clipboard clear timer works.
- Confirm audit logs do not store secret values.

## Build

- Run `npm run build`.
- Run `cargo check`.
- Run `npm run tauri:build`.
- Confirm generated installer location.
- Confirm release `.exe` uses Windows GUI subsystem, not Console subsystem.
- Generate SHA256 for installer.

## Documentation

- Update README with download info.
- Add or update install and usage instructions.
- Add uninstall instructions.
- Add privacy statement.
- Add safety warning for unrecoverable master password loss.
- Add changelog or release notes.

## GitHub

- Commit source and docs.
- Do not commit installers larger than 100 MB.
- Push the repo.
- Create a GitHub Release.
- Upload installer as a release asset.
- Verify release asset name, size, SHA256, and direct download URL.

## Final User Report

Include:

- Repo URL
- Release URL
- Direct download URL
- File size
- SHA256
- Test commands run
- Any known warnings, especially unsigned installer / SmartScreen
