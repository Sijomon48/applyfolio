# Applyfolio 1.2 — Android release candidate

## Install and recover

1. In the currently installed 1.1 app, use **Data & backup → Back up JSON**. Keep a copy outside the phone and confirm the file contains your expected applications. The 1.1 backup is readable. Protect it accordingly.
2. Transfer the **Applyfolio-1.2.apk** from this project's `android/output` folder. Open it from Files in the Personal profile and select **Update**. If the installer offers only an uninstall or reports a signature mismatch, stop and keep the current installation.
3. Open the app and review the on-device encryption upgrade. The migration reads the previous SQLite rows, preserves the revision, verifies the encrypted copy, then retires the old database after consent. Cancel leaves the existing database in place.
4. Confirm the jobs, notes, and timeline you expect. Use **Backup → Save encrypted backup**. Enter a unique passphrase of at least 12 characters. Store the backup outside app storage and keep the passphrase in a separate safe place.
5. Set optional authentication and reminders under the workspace menu's **Privacy & reminders**. Configure a secure device lock before enabling the app lock. Auto-lock choices are immediate, one minute, or five minutes after leaving. A new process always starts locked when the setting is enabled.
6. To recover on another installation, select **Backup → Restore from backup**, choose the file, enter its passphrase for encrypted backups, preview the counts, and choose **Restore new jobs**. A backup containing invalid records is blocked as a whole. Matching IDs are preserved, including edited conflicts. There is no cloud service or automatic synchronization.
7. Never clear app storage to troubleshoot a migration error. Preserve the phone installation and its files. A lost device, lost Keystore key, or uninstall requires an independent backup for recovery. A forgotten backup passphrase cannot be reset. Use desktop-compatible readable JSON when moving jobs to the existing desktop version. CSV is for reporting, not restoration.

## Source and operation

Package `app.applyfolio.tracker`, version 1.2, code 3, min API 26, target API 36. Android needs an enabled Android System WebView/Chrome provider version 109 or later; use the newest version available for your OS. The candidate retains the React job workflow and a Java Activity with platform SQLite. No localhost service runs on the phone. Its manifest has no network or cross-profile permissions. Personal and Work profiles remain separate. Desktop uses the existing loopback Node/Vite endpoint and its existing database.

- `src.tsx`, `model.ts`, `style.css`: shared business rules, forms and views. Phone-specific navigation, system color scheme, touch-target sizes, Android back integration and progressive loading of long job lists.
- `storage.ts`, `phone.ts`: web HTTP transport or Android asynchronous message channel.
- `android/src/TrackerActivity.java`: system authentication, lifecycle gate, secure screen flags, WebView, native settings and file picker.
- `android/src/Vault.java`, `JobRules.java`: scoped storage, authenticated encryption, schema validation, migration and transaction management.
- `backup.ts`, `PhoneBackup.tsx`: portable encrypted backup format, passwords, import preview, compatibility exports and merge workflow.
- `android/src/Reminders.java`: opt-in local reminders. Follow-ups are due at 09:00 local time; interview reminders target 30 minutes before the stored instant; backup reminders are weekly. Delivery is approximate. Doze, denied notification permission, force-stop, device power-off and manufacturer battery policies can delay or suppress delivery. Devices do not receive remote push notifications. Open the app after a force-stop. Reminder notifications have generic text and secret lock-screen visibility.

## Building future updates

Use Windows, Node/npm, JDK 18 as tested, Android SDK platform 36 and build-tools 36.0.0. Run `npm.cmd ci`, then `powershell -NoProfile -File android/build.ps1` from the repository root. Build output is under `android/output`. The release uses R8 and a fixed allowlist of frontend entry assets. Preserve the package ID and original signing identity. Increase both the version code and version name for future releases and update output filenames and QA expectations accordingly. The build requires the original key and its Windows-user-protected credentials. It never generates a replacement. Keep signing material separate from source, APKs and job backups.

Before updating a populated phone, test a non-destructive upgrade with synthetic data on a disposable emulator. Review the compiled manifest, signer and SHA-256 file. The signing certificate's public SHA-256 fingerprint is `ec5536a4b28f7b8177e689f51c27f3f63702da56c64cb8aae4530d8a04246398`. An APK file checksum identifies a specific build and differs from the signer's certificate fingerprint.

## Rollback

The pre-change source and signed 1.1 APK are preserved in `rollback-1.1.zip`. No personal SQLite files, recovery snapshots or key material were included. Extract into a separate directory for code comparison. A source rollback does not reverse a phone database migration. Android normally rejects lower version codes and 1.1 does not understand the encrypted schema. A phone rollback requires a verified portable backup and an explicit data recovery decision; do not uninstall a live tracker as part of routine QA.

## Security review and residual risks

This is an engineering assessment against [OWASP MASVS](https://mas.owasp.org/MASVS/), not certification or an independent penetration test. Assets include job notes, contacts, interview schedules, backup passwords, records in transit inside the app and the update-signing identity.

| Area and threat | Controls and remaining exposure |
|---|---|
| Storage / crypto: copied database or SQLite journals | Job JSON is encrypted in Java before binding to SQLite. Records use AES-256-GCM, fresh IVs, and authenticated row position and revision. A separate encrypted count detects missing rows. The random data key is wrapped with a non-exportable Android Keystore key. Storage hardware backing depends on the device. The unwrapped data key and displayed records exist in memory during use. Metadata, counts and record sizes are visible. Whole-file rollback by a privileged attacker is outside the guarantee. |
| Migration / corruption | Native integrity check of the existing SQLite database; transactional initialization, decrypted read-back comparison, revision preservation, and explicit user consent. Failure retains source data. Source file deletion cannot guarantee forensic erasure from flash or remove pre-existing copies. Key loss, damaged authentication tags or missing established DB fail closed. No destructive default SQLite corruption handler is used. |
| Storage design decision | Evaluated [maintained SQLCipher for Android](https://github.com/sqlcipher/sqlcipher-android). Full-page encryption would also conceal metadata but adds native binaries, ABI, 16-KiB page compatibility and migration dependencies. The current implementation encrypts the sensitive payload with platform cryptography and keeps the existing SQL schema concept. It does not claim full-file encryption. [Android Keystore](https://developer.android.com/privacy-and-security/keystore) |
| Authentication: lost unlocked phone / process recreation | Optional OS biometric/device-credential screen before web content loads; lock state defaults to locked on new processes. Native operations require foreground and an unlocked session. App lock is a local access gate; the data key is not biometric-bound because opted-in background reminders need local access. Device credential fallback remains available after biometric changes. Never acquires a fingerprint template, face image, PIN or password. |
| Platform / WebView: hostile page or imported text | Only bundled HTTPS-origin assets and whitelisted paths are served. A transferable message port is sent to the exact origin and top-level document. No addJavascriptInterface is exposed. Message operations are allowlisted. React renders user strings as text; links require validated HTTP(S). External links launch the system browser. File URLs, universal file access, debugging, mixed content, arbitrary frames and remote scripts are disabled. Compromise of the trusted WebView/OS remains outside the threat model. |
| Backup / privacy | Password-based PBKDF2-HMAC-SHA-256 (600,000 rounds, random 128-bit salt), nonextractable WebCrypto backup key, AES-256-GCM with random 96-bit IV and authenticated format context. The application never persists passphrases. Intentional plaintext JSON/CSV exports remain readable outside app protection. The native exporter stages bytes in RAM only. Use a strong passphrase to resist offline guessing. Portable files are sensitive wherever the user saves them. |
| Networking / platform | No internet permission, cloud account, analytics, ads, broad storage grants, contacts or Work-profile integration. An explicit user-selected posting link goes to the user's browser and that browser may access the network. Android backup/device transfer of private files is disabled/excluded. On older Android versions recent-app preview protection relies on secure window flags. |
| Integrity / availability | Parameterized SQL; revision-checked transactions, row type/date validation and unique IDs. Restore adds missing records only and uses a 32 MiB portable import limit. One record is limited to 1 MiB natively. Full collection saves scale with database size. Low storage, a missing provider, or interrupted exports can prevent progress; manually verify important backup files and retain multiple copies. |
| Build / resilience | Release manifest disables debugging; R8 optimizes native application bytecode. Only the launcher activity is publicly launchable; the reminders receiver is non-exported. Pending intents are immutable. No anti-root guarantee. A malicious keyboard, authorized accessibility service, rooted OS or compromised device may capture data available to the user. No security claim extends to a compromised endpoint. |

## Manifest permissions

- **USE_BIOMETRIC**: Android's biometric prompt. The user can leave app lock off.
- **USE_FINGERPRINT**, maximum API 27: Android 8's platform fingerprint API; absent on newer versions.
- **POST_NOTIFICATIONS**: requested at runtime on Android 13+ after enabling a reminder category. Denial leaves tracking usable.
- **RECEIVE_BOOT_COMPLETED**: recompute optional reminders after reboot. Local inexact alarms do not request special exact-alarm access.

See `QA.md` for executed evidence and release limitations. Do not interpret a successful signed build as approval for production deployment.

The installable file is `android/output/Applyfolio-1.2.apk`. Its SHA-256 is `fa742b633ec6698102dff2d00289172f5604e1b7c220a6f2942373e1126b6d78`. Run `.\qa\verify-release.ps1` to check the exact artifact. The Windows app launches from the project folder with `npm.cmd run dev`. On Android, tap the Applyfolio launcher icon.
