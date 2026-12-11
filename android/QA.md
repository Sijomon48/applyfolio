# Applyfolio 1.2 verification

Candidate package `app.applyfolio.tracker`, version code 3. All records used in these checks were synthetic. Desktop browser checks used a temporary SQLite database. Android instrumentation targeted named disposable emulators.

| Requested coverage | Executed checks and limits |
|---|---|
| 1. Fresh install | Exercised an empty native vault and empty browser dashboard. See device results below for first launch of the packaged UI. |
| 2–3. In-place upgrade and preservation | Installed the original signed 1.1 APK, inserted a known job, then installed the 1.2 APK with Android's replace operation. The Android 8 storage test confirmed its revision after migration. An independent native test compared every field and history entry, verified refusal without consent and confirmed retirement of the old database after success. |
| 4. Offline use | Packaged web assets ran in a narrow mobile browser using a simulated native transport. Release manifest disallows internet access. Device UI coverage is listed below. |
| 5–7. Editing, stages, correction | Windows Chrome and SQLite regression exercised adding and editing, each submitted stage, correction to pending and resubmission of the same ID. |
| 8–10. Follow-ups, interviews, metrics, filtering | Windows regression exercised due, overdue, reschedule, complete, interview scheduling, counters, combined filters and navigation back. Unit tests exercised time-zone conversion and rejection of a nonexistent daylight-saving time. |
| 11. Archive and delete | Windows regression verified archive and restore, initial focus on Cancel, preservation after cancellation and deletion after confirmation. |
| 12–14. Backup | Automated tests covered 5,000 Unicode records, matching IDs, authenticated round trip, wrong passwords and tampering. Packaged mobile UI exercised backup password and restore preview through a simulated picker. Independent physical-phone transfers remain unverified. |
| 15. Input validation | Tested invalid records, invalid pending dates, unsupported posting schemes and credential-bearing URLs. This is targeted regression coverage. |
| 16–17. Lock, restart, reboot | Native instrumentation exercised a locked cold start. Full biometric enrollment changes, rotation during authentication, process-kill during a picker operation and managed-profile policy combinations require further testing. |
| 18. Encryption and keys | Android instrumentation wrote and decrypted 5,000 rows, reopened the database, rejected a stale write and rolled back an invalid batch. It checked for a synthetic plaintext marker and verified that row truncation and damaged wrapped-key material caused errors while retaining the file. Physical hardware-backed key availability varies. |
| 19. System document picker | See device results below. Chrome simulation alone cannot qualify Android's system picker. |
| 20. Notifications | On Android 8 the native receiver posted a private overdue reminder, repeated delivery kept one notification and removing the follow-up cancelled it. Long-duration alarm timing, OEM battery restrictions, permission denial and every clock-change scenario remain unverified. |
| 21–22. Compatibility and release | Official build tools verified APK Signature Schemes v2 and v3 and the pinned 1.1 certificate. Packaged manifest reports min API 26, target 36 and the four permissions in RELEASE.md. Only compiled code, manifest, resources, three web assets and signature metadata were listed. OEM installer warnings require testing on that device. |
| 23. Windows regression | Production TypeScript and Vite build completed. Chrome regression passed against a separate local SQLite database. The user's records were never used as test inputs. |
| 24. Scale | Native and portable-backup tests each exercised 5,000 records. The tests do not measure interactive scrolling on a low-memory physical device. |

## Running the checks

The Android 8 AOSP image had no selectable WebView. The original 1.1 UI could not start there. Android rejected a supplemental provider under its signature rules. The 1.2 unsupported-provider screen preserved the old database. Testing proceeded through the native storage layer on this image. After reboot, the native lock screen displayed its Unlock control with no WebView attached. The final native 5,000-row integrity suite took 5.13 seconds on this emulator. The 5,000-record portable backup round trip took 2.16 seconds on the Windows test host. These are single runs.

On Android 15 (API 35), AOSP WebView 124 rendered the real release dashboard with airplane mode enabled. Installed 1.1, seeded a record, updated to 1.2, pressed both native consent buttons, and verified the old job, ID, notes, timeline and revision. The signed UI created a pending job and submitted it once. The Android system document picker saved an encrypted backup and imported it; the last-backup timestamp and existing-ID preview were verified. Notification delivery, deduplication and cancellation passed. The locked cold start displayed a native Unlock control with no attached WebView. Both jobs reopened in a separate process. The 5,000-row storage/integrity suite took 22.20 seconds under emulation.

The final mobile browser regression ran at 320 px width with dark mode, using assets extracted from the signed APK. The corresponding Windows production regression passed after the final APK build. The dependency audit reported zero known npm advisories at the time it ran. No independent penetration test or MASVS certification was performed.

The encrypted file exported through Android Files was copied into a second Android user's Downloads on the dedicated emulator. Its fresh Applyfolio installation had its own sandbox and Keystore and started empty. Restore added both jobs. A repeat import showed zero new records and disabled the restore button. Native inspection verified the count, original notes and complete timeline. This exercises independent installation keys on one virtual device. Physical device-to-device transfer remains a hands-on acceptance check.

Verify the compiled manifest, public signer, packaged files and checksum with `& .\qa\verify-release.ps1`. The tested APK SHA-256 is `fa742b633ec6698102dff2d00289172f5604e1b7c220a6f2942373e1126b6d78`.

From the project root run `node qa/backup.test.mjs` and `npm.cmd run build`. The two browser scripts require Chrome and Playwright Core available to Node. Run `node qa/desktop.cjs`. To run `node qa/phone-ui.cjs <assets-directory>`, extract the signed APK as a ZIP and pass its extracted assets folder.

The Windows PowerShell harness `qa/android/device-test.ps1` builds a separate instrumentation package. Use only its named, disposable emulators. With an empty ApplyfolioQA35 emulator running on port 5582 execute `& .\qa\android\device-test.ps1 -Serial emulator-5582`. It installs 1.1 first, seeds synthetic records and updates in place. Never install the instrumentation APK on a personal phone.

## Physical-device acceptance

**Remaining release risks.** Physical fingerprint and face enrollment, behavior after adding/removing biometrics, real storage exhaustion, sudden power loss during migration, prolonged Doze, OEM-specific lock-screen behavior and API 36 runtime have not been verified. Changes to existing backup IDs preserve the existing record; there is no interactive conflict editor. Unsaved-change confirmation covers the job editor. Short scheduling dialogs discard uncommitted inputs when closed. JSON/CSV saved outside the app can expose private notes. Store sensitive backups encrypted.

1. Use a spare Personal-profile device with an updated System WebView and a secure screen lock. Keep the only copy of real records on its current installation until a separate backup has been verified.
2. On the spare device install 1.1, add a synthetic job with notes and history, export JSON and transfer a copy to a separate location. Install 1.2 over it and approve migration. Compare the record, timeline, follow-up and dashboard counts.
3. Enable airplane mode. Add a pending job, submit it, correct it to pending, resubmit it, schedule an interview and follow-up, then restart the phone. Verify each record, the submission count and the optional reminders.
4. Enable immediate locking. Test a cancelled biometric prompt, a valid biometric and device-credential fallback. Repeat after backgrounding, rotating and restarting. Check recent-app previews, screenshot settings and lock-screen notification privacy.
5. Export an encrypted backup through Android Files, move it to a second disposable installation and restore it twice. Compare counts and history. Try a wrong password and verify existing data survives. If any step fails, preserve the installation and the backup.
