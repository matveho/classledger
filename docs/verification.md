# Release verification

Target: ClassLedger 1.2.1, Windows x64. Source verification completed on Windows 11 on December 14, 2026.

## Automated coverage

`npm test` passes 35 tests against temporary SQLite databases and a controlled updater adapter. Coverage includes billing math and duplicate prevention, report privacy, backups and restore, recurrence, combined document transactions and reuse, confirmed permanent deletion with preserved document snapshots, student contact migration, CC scoping, and updater download/backup failures, automatic startup updates, bounded offline checks, class roster edits, class deletion, and legacy schedule migration on startup and backup restore.

`npm run test:app` passes the original setup-to-report/payment workflow, including restart and restore. It also checks collapsed student details and the absence of rate fields in lessons.

`node scripts/verify-feedback.mjs` passes against both the development build and packaged Windows executable. It exercises student contact forms, CC enabled/disabled, both report and invoice editing in the combined preview, real PDF export, sent tracking, report voiding without a confirmation, cancellation and acceptance of permanent deletion, deletion of void documents, weekly classes, students and families, and the 920×650 window. Native context-menu requests are exercised for each record type, including editable fields and the sandboxed PDF preview; menu choices run through the real IPC and renderer action handlers. No renderer exceptions were recorded.

Native save dialogs are supplied with test paths; real storage, export, clipboard and renderer implementations run. Tests use isolated profiles and fictional records.

## Visual review

Inspected the main screen, folded lesson editor, student contact editor, combined preview, and minimum-size layout. The combined PDF contains two pages: the report and personal message on page one, the invoice on page two. Checked page breaks, embedded IBM Plex Mono fonts, page numbering, margins, credit/tax totals, and exclusion of private notes.

The ignored `verification/` folder contains the screenshots, PDFs, test results, build logs, and fictional SQLite records. `release/` contains the local installer, blockmap, and update manifest. Public release assets and their checksums are available through GitHub Releases.

## Distribution

The public GitHub Releases feed is bundled in `app-update.yml`. Stable version tags run the Windows release workflow. Production dependencies have no reported audit vulnerabilities. The build toolchain retains 11 moderate advisories in transitive glob/minimatch packages; these are not shipped as application dependencies.

The installer remains unsigned, so Windows may show an unknown-publisher warning on first installation. Email and payments remain manual. Desktop reminders depend on Windows settings and a running app.

## Published and installed verification

The Windows release workflow completed successfully for tag `v1.1.1` at commit `6af8966`. The public release contains the installer, blockmap, `latest.yml`, and checksums. The released installer has SHA-256 `fb27a3b5ac7c17f52429604948ffd3185d3b3ececf3d9643ef38f23dd9b29cf0`.

A staged updater-enabled test build marked `1.0.9` fetched the public GitHub feed, offered `1.1.1`, downloaded and verified the released installer, created its SQLite safety backup, installed silently, and relaunched with `--updated`. The test profile matched the pre-install backup exactly. The controller's close-event wait timed out after the install had completed; completion was independently verified from the installed package version, replacement process, installer checksum, and database comparison.

The released installed executable passed `scripts/verify-feedback.mjs`, including context-menu actions. Evidence is in `verification/installed-1.1.1/result.json` and `verification/live-update/result.json`. The original user profile was then opened in installed 1.1.1 and compared against its pre-upgrade backup; existing records and preferences were preserved. The app was left open on its main screen.

## Class groups and startup updates

`scripts/verify-classes.mjs` passes against the Electron app: create a group without a schedule, select its students when recording a lesson, adjust lesson attendance without changing the group, preserve each family’s rate, add a weekly schedule, change its roster while retaining completed attendance, reuse today’s scheduled lesson, and delete through the native context menu. Screenshots were reviewed at standard and minimum window sizes. Startup progress makes the main screen inert; an update error restores access.

The full existing application and feedback verification scripts also pass after replacing Schedule with Classes. The live automatic-update check for 1.2.0 was interrupted and was not confirmed at that time.

## Lesson completion regression

`scripts/verify-lesson-completion.mjs` reproduced the 1.2.0 bug: opening a past scheduled lesson from To finish left Scheduled selected. With the fix it passes recording from To finish, reopening previously saved notes from the lesson list, explicitly retaining Scheduled, retaining Cancelled, keeping future planning notes scheduled, saving a form after its lesson ends, clearing finished lesson reminders, and preserving the result after restart. Unit tests check the end-time boundary across midnight.

## Released package 1.2.1

Windows release workflow `49452881592` succeeded for `v1.2.1` at `1428d6c`. The public installer matches its published SHA-256: `af7ab9e4683642cd66c6ed6378f1c3459ec6d8dab11ffd426225c1016bf881c7`. Its extracted packaged executable passed `scripts/verify-lesson-completion.mjs` using an isolated profile, including restart persistence. The public update manifest advertises 1.2.1. This check did not replace or close the user’s running installation; existing installations receive the fix through the normal update flow.
