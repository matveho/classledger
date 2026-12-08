# Release verification

Target: ClassLedger 1.0.1, Windows x64. Verified on Windows 11 on December 7, 2026.

## Automated coverage

`npm test` runs 15 storage and domain tests against real temporary SQLite databases:

- Records survive closing and reopening the database.
- Hourly proration, credits before tax, partial payments, and rejection of overpayments.
- Duplicate invoice prevention, locked financial details, voiding, and invoice-number preservation after failed requests.
- Cancellation and make-up billing.
- Personal report messages, HTML escaping, and exclusion of private teaching notes.
- Monthly report due dates and generation/sending as distinct states.
- Snooze persistence and expiry.
- Backup/restore and rejection of corrupt or newer backups without replacing existing records.
- Recurring schedule materialization, updates, stopping, restarting, and preservation of explicit cancellations.
- Invalid dates and broken references.
- Payment removal before invoice voiding.
- Shared classes billed to separate families with individually scoped report observations.
- Removal of identical repeated progress observations in monthly summaries.

`scripts/verify-app.mjs` drives the app through its visible controls. It covers initial setup, family/student creation, lesson notes, the default monthly range, personal-message editing, PDF export, clipboard email text, manual sent tracking, invoice credits/tax, partial payment, recurring classes, backup, app restart, and restoration. Native file-pickers are supplied with test paths; the real export and storage implementations run.

`scripts/verify-release.mjs` launches the installed executable. It verifies that records created by installed 1.0.0 survive installation of 1.0.1, exports long documents, checks a 920×650 window, observes a real Windows notification `show` event after a resume event, checks notification bookkeeping, enables and disables the Windows login item, closes to the tray, reopens through the second-instance handler, and checks renderer sandbox settings. The test uses isolated data directories and fictional students.

## Visual review

Rendered and inspected the exported PDFs rather than relying only on text extraction. Checked the short report with a personal message, invoice totals, longer reports, and a 26-line invoice. Checked embedded IBM Plex Mono regular/semibold fonts, page numbering, repeated invoice table headings, page breaks, margins, and private-note exclusion.

Inspected the main screen and document editor at the default window size and the minimum supported size. Preview fonts are checked for successful loading; screenshots are kept with local verification artifacts.

## Local evidence

The ignored `verification/` directory holds test results, screenshots, rendered pages, build logs, and fictional SQLite test records. `release/` holds the Windows installer. `release/SHA256SUMS.txt` identifies the exact packaged installer.

Final installer: `ClassLedger-Setup-1.0.1.exe`.

SHA-256: `cb107e072b1a971fe1b237ddb3890c7947d43a77c39843e53db75a5f9e8d9dfa`.

Final installed-run evidence: `verification/installed-final/result.json` and `verification/release/result.json`. The short report and invoice each use one page; the final long report and 26-line invoice each use two pages. No renderer exceptions were recorded. The native notification test observed `show`, and login-item registration was disabled again after testing.

## Distribution limits

- The installer is unsigned; Windows can display an unknown-publisher warning.
- Email and payment processing remain manual, as described in the user guide.
- Notifications depend on Windows notification settings and a running app. The tests observed native delivery, but cannot override Focus Assist or a powered-off computer.
- The production dependency audit is clean. The build toolchain has 11 moderate advisories in transitive glob/minimatch dependencies; these tools are not shipped as application dependencies. The high-severity build-time tar dependency is overridden to patched 8.1.5. Installer builds and installed-app tests use that pinned dependency.
