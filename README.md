# ClassLedger

A Windows desktop app for independent tutors. Record a lesson once, then use it for monthly parent reports and accurate invoices. Everything lives on one main screen; editing happens in focused dialogs.

## Development

Use Node.js 24 or newer on Windows.

```sh
npm ci
npm run dev
npm test
npm run build
npm run test:app
npm run dist
```

Electron, React, TypeScript, SQLite, electron-vite, and electron-builder. Data is local; no account or server is required. Monthly reporting is the default. Single-lesson reports are available through date ranges.

See [the implementation checklist](docs/implementation.md) for delivery gates.
