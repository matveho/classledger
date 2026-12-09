# Releasing ClassLedger

GitHub Releases hosts the Windows installer and update metadata. No additional file server or user account is needed. The application reads the public feed without shipping a token. Teacher records remain local; update requests do not contain student data.

## Publish a stable version

1. Update `package.json` and the lockfile with `npm version <version> --no-git-tag-version`.
2. Run `npm test`, `npm run build`, `npm run test:app`, and `node scripts/verify-feedback.mjs`. Inspect the resulting PDFs and screenshots.
3. Commit with a short lowercase subject and no body, then push.
4. Push a tag matching the version: `git tag v1.1.1` then `git push origin v1.1.1` (use the new version).
5. The `windows release` GitHub Actions workflow builds on Windows, uploads a draft release, then publishes it after all files are present. Inspect its result before announcing the release.

The workflow uses GitHub's scoped `GITHUB_TOKEN` with `contents: write`; no personal token or hosting credentials are needed. Optional `CSC_LINK` and `CSC_KEY_PASSWORD` repository secrets enable Windows code signing when a certificate is available. Without them, the installer is unsigned and Windows may show an unknown-publisher warning on first installation.

Each release includes `ClassLedger-Setup-<version>.exe`, its `.blockmap`, `latest.yml`, and `SHA256SUMS.txt`. Keep the prior release assets available for differential downloads. Do not replace an already-published version with different binaries: increment the version instead. Never publish local databases, backups, or test output.

## Update behavior

On every startup, the app checks for updates before editing is enabled. If a newer version is available, it shows a Windows notification and in-app progress, downloads the installer, verifies the SHA-512 in the HTTPS release manifest, backs up SQLite, installs silently, and restarts. An offline check times out after 12 seconds and opens the app with a retry option. Notifications suppressed by Windows do not block the update.

Checks during use (every six hours or from Settings) offer **Update & restart** so they cannot interrupt unsaved work. Closing the app does not trigger installation.

The updater rejects prereleases and downgrades. Errors leave the current app and records in place with a retry button. Pre-update snapshots are saved under the local `backups` directory. Old releases without the updater need one manual installation of 1.1.1 or later.

Development and isolated verification profiles disable network update checks by default. `CLASSLEDGER_ENABLE_UPDATES=1` explicitly enables the real feed in a packaged test profile. It does not change the feed or bypass checksum verification.
