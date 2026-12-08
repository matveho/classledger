# Release verification

Target: ClassLedger 1.1.1, Windows x64. Verified on Windows 11 on December 7, 2026 (December 8 UTC).

## Automated coverage

`npm test` passes 26 tests against temporary SQLite databases and a controlled updater adapter. Coverage includes billing math and duplicate prevention, report privacy, backups and restore, recurrence, combined document transactions and reuse, confirmed permanent deletion with preserved document snapshots, student contact migration, CC scoping, and updater download/backup failures.

`npm run test:app` passes the original setup-to-report/payment workflow, including restart and restore. It also checks collapsed student details and the absence of rate fields in lessons.

`node scripts/verify-feedback.mjs` passes against both the development build and packaged Windows executable. It exercises student contact forms, CC enabled/disabled, both report and invoice editing in the combined preview, real PDF export, sent tracking, report voiding without a confirmation, cancellation and acceptance of permanent deletion, deletion of void documents, weekly classes, students and families, and the 920×650 window. Native context-menu requests are exercised for each record type, including editable fields and the sandboxed PDF preview; menu choices run through the real IPC and renderer action handlers. No renderer exceptions were recorded.

Native save dialogs are supplied with test paths; real storage, export, clipboard and renderer implementations run. Tests use isolated profiles and fictional records.

## Visual review

Inspected the main screen, folded lesson editor, student contact editor, combined preview, and minimum-size layout. The combined PDF contains two pages: the report and personal message on page one, the invoice on page two. Checked page breaks, embedded IBM Plex Mono fonts, page numbering, margins, credit/tax totals, and exclusion of private notes.

The ignored `verification/` folder contains the screenshots, PDFs, test results, build logs, and fictional SQLite records. `release/` contains the local installer, blockmap, and update manifest. Public release assets and their checksums are available through GitHub Releases.

## Distribution

The public GitHub Releases feed is bundled in `app-update.yml`. Stable version tags run the Windows release workflow. Production dependencies have no reported audit vulnerabilities. The build toolchain retains 11 moderate advisories in transitive glob/minimatch packages; these are not shipped as application dependencies.

The installer remains unsigned, so Windows may show an unknown-publisher warning on first installation. Email and payments remain manual. Desktop reminders depend on Windows settings and a running app.
