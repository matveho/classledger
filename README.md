# ClassLedger

A Windows desktop app for independent tutors. Record lessons, prepare monthly parent reports, and invoice families from one screen.

The interface uses plain lists and square controls. Reports and invoices use an embedded IBM Plex Mono typeface, black text, and a compact print layout. Reports support an optional personal message before the lesson summary.

## Install

Download the installer from [GitHub Releases](https://github.com/matveho/classledger/releases/latest) and run `ClassLedger-Setup-1.2.0.exe` on 64-bit Windows (verified on Windows 11). The installer creates Start menu and desktop shortcuts. It installs for the current Windows user without requiring a database, Node.js, or a web account.

The installer is unsigned. Windows may identify the publisher as unknown. The app checks GitHub Releases on every startup. When a newer version is available, it shows a notification and progress, installs automatically, and reopens before you start editing. If the check fails, you can use the app and retry later. Existing records remain in your Windows profile, and a safety backup is saved before installation. Uninstalling the app keeps those records and backups.

## Use

1. Open **Settings** and enter your name, contact information, and payment instructions.
2. Open **Students**. Add a family with its parent contact and rate, then add students to it. Rates apply per student.
3. Add a weekly class through **Schedule**, or use **Record lesson** for individual classes.
4. After a class, record shared lesson content. Attendance and individual progress are optional, collapsed fields. Open a scheduled lesson and change its status to **Completed**. Private notes stay out of parent reports.
5. At the end of the month, choose **Report + invoice** for one PDF, or **Parent report** for a report alone. The default range is the previous calendar month. Add a personal message, create the report, and edit its preview. Use **Export PDF**, then **Copy email**. Send the email and PDF through your own email app, then select **Mark sent**.
6. Choose **Invoice** when you only need to bill completed lessons. Review the date range, credits, and due date. Export and send it, then record payments as they arrive.

Pending notes, monthly reports, unsent documents, uninvoiced lessons, and overdue payments appear in **To finish** on the same screen. The clock button snoozes a reminder for 24 hours; expand the snoozed list to resume it early.

See [the user guide](docs/user-guide.md) for corrections, make-up lessons, reminders, and backups.

## Development

Use Node.js 24 or newer on Windows.

```sh
npm ci
npm run dev
npm test
npm run build
npm run test:app
node scripts/verify-feedback.mjs
npm run dist
```

Electron, React, TypeScript, SQLite (`node:sqlite`), electron-vite, and electron-builder. SQLite writes are transactional, and a unique invoice-claim table prevents a student/lesson pair appearing on two active invoices. Financial amounts are stored in integer cents. Document content is saved independently of later lesson edits.

The renderer is sandboxed, has no Node.js access, and uses a small validated preload API. Reports escape user text and block executable content. Fonts are bundled, and the app has no required network services.

`npm run test:app` drives the real Electron app with a temporary data directory and fictional records. It substitutes only native file-picker results so it can verify actual PDF export, backup, and restore without manual path entry. Set `CLASSLEDGER_EXECUTABLE` to an installed executable to run the same workflow against an installed copy. `CLASSLEDGER_VERIFY_DATA` and `CLASSLEDGER_VERIFY_OUTPUT` select separate verification directories.

Stable version tags such as `v1.2.0` run the Windows release workflow. It tests, builds, and publishes the installer, blockmap, checksums, and update manifest. See [releasing](docs/releasing.md).

The installer is written to `release/`. Build artifacts, test records, PDFs, and databases are excluded from Git. IBM Plex fonts are distributed under the [SIL Open Font License](resources/fonts/OFL.txt).

## Current scope

- One local Windows account; no cloud synchronization or parent portal.
- Email sending is manual. Copying email text or exporting a PDF does not mark a document sent.
- Payment records track payments you received; they do not process transfers.
- Desktop reminders require the app to be running, including in the system tray. Windows notification settings and Focus Assist can affect their visibility.
- Backups are local unless you explicitly save a copy elsewhere.

See [the implementation checklist](docs/implementation.md) for delivery gates.
