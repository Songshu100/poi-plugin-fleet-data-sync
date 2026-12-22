# Fleet Data Sync

**0.1.0-beta.6 — public preview (pre-release)**

A local-first, read-only data exporter for the poi KanColle browser. Export instance-level ships, equipment, fleets, resources, items, observed quests and minimal reference data as versioned JSON. Any AI, spreadsheet or script can consume the output; no AI vendor or cloud service is required.

[简体中文安装说明](README.zh-CN.md) · [Data format](docs/FORMAT.md) · [AI handoff](docs/AI-HANDOFF.md) · [Test checklist](docs/TESTING.md)

## Install / upgrade

1. Fully exit poi, including tray processes.
2. Extract the ZIP. Copy the entire `poi-plugin-fleet-data-sync` folder (containing `package.json`, `index.js`, `src`, and `i18n`) to the poi user data directory's `plugins/node_modules`, usually `%APPDATA%\poi\plugins\node_modules` on Windows. Keep a backup of the old plugin **outside** the plugins directory. Do not remove the independent fleet data directory.
3. Restart poi, enable Fleet Data Sync in Settings → Plugins, and open it. Verify version 0.1.0-beta.6.
4. Reload the game normally, enter port and visit items and quest pages. Check coverage before relying on data.

No npm install, separate runtime, cloud API, proxy changes or game requests required. The plugin uses host React and Node built-ins. Beta.2 passed all seven personal Windows/Poi 12.0.1 acceptance checks, including native JSON/ZIP export, restart-aware automatic sync, author metadata and settings, and independent Google Drive Desktop Folder and ZIP verification. Beta.3's Windows local-time correction and synced data were verified on the maintainer's host. Beta.4 added quest claim history; Beta.6 removes redundant manual task evidence import. Actual daily claims and synchronization were verified on the maintainer’s host; selection rewards still need real Poi acceptance. This is a public preview, not an official Poi/npm release; Beta.6 final host acceptance is still pending; macOS/Linux Poi integration and real WebDAV providers remain unverified. Back up your data before downgrading: older releases cannot read schema 1.1.0 snapshots.

## macOS / Linux compatibility (not yet verified in Poi)

The plugin uses platform-native paths, host Electron dialogs and built-in Node modules; no Windows-specific native dependency is bundled. On macOS, check the actual poi user-data location (the conventional fallback is `~/Library/Application Support/poi`), and install in its `plugins/node_modules` directory. Keep the existing fleet-data-sync data root. The same ZIP is intended for all supported poi desktop systems. macOS and Linux Poi integration has not been tested. The GitHub Actions matrix is prepared for Linux and macOS Node tests plus a native Windows clock smoke test, but has not yet executed remotely; these tests cannot replace a live Poi session.

## Features

- Responsive panel, host-language UI and metadata in Simplified Chinese, Traditional Chinese, English and Japanese; other languages fall back to English. Interchange field names remain unchanged.
- Automatic local snapshotting after observed changes, content deduplication, SHA-256 verification, immutable snapshot directories, atomic latest pointer and per-profile `latest_full.json`.
- Optional automatic local verification / folder writing / WebDAV (default 5 hours for new settings, 0.01–24 hours, up to two decimal places), next scheduled local time with HH:MM:SS countdown, last success and result. Automatic sync switches apply immediately; other edits require Apply. At restart, after a fresh valid ship roster is observed, resume the remaining interval from the last successful sync for that account and target, or run once if overdue. Manual or automatic success restarts the interval; no prior success starts a full interval. Failed syncs preserve data and use bounded remote retry/backoff. Old integer-second settings are preserved exactly until explicitly edited; non-aligned values show an actual legacy duration.
- One Export menu for combined JSON (single file) or ZIP (includes AI guide). Every ZIP contains the original split datasets and manifest, a combined snapshot.json, AI-HANDOFF.md, format.md and JSON schemas. No extra files are written alongside the chosen export. Each format opens the native Save As dialog, suggests the snapshot filename and lets users choose an exact destination/name. Cancel creates no export. The last successful export directory is remembered only while the panel remains mounted. User-selected paths cannot overwrite managed config, snapshots or sync trees. Earlier manual exports remain untouched. Folder adapter is opt-in; a successful folder write is not a cloud-upload acknowledgement.
- Local data usage display and permanent history cleanup with confirmation. Latest valid snapshot per profile, reference data, settings, sync state and manual exports are protected. Unknown, damaged or unsafe snapshot directories are preserved. No cleanup in the sync target.
- Automatic history cleanup is enabled on first launch; saved opt-outs and intervals are retained on upgrade. Automatic history policy: latest per profile plus up to 30 recent historical snapshots and one additional daily representative for up to 30 local calendar days, subject to a 256 MB global snapshot budget. Counts and days are configurable. Capacity has priority over history count/days; latest valid snapshots are protected even beyond the limit. The budget excludes reference data, manual exports, configuration and convenience files; total disk usage can exceed the budget. The displayed usage measures ordinary file sizes in the four plugin subtrees and does not follow links. MB means 1024² bytes.
- Windows-safe local-time names, e.g. `2026-12-19_20-24-24.161-0a76cbc6`. Manifest UTC timestamp remains authoritative, with local time/offset and time-zone metadata. Legacy UTC-style names are readable without renaming. On Windows, Beta.3 reads the OS time-zone rules asynchronously using Windows PowerShell/.NET (read-only, no extra install, no visible shell, cached for 30 minutes) to avoid outdated Electron/ICU offsets; if it is blocked, use the last valid rules within their covered range or the runtime local time. macOS/Linux continue to use the runtime local time. UTC scheduling and existing snapshots are unchanged. The first fresh valid snapshot after an upgrade is versioned even if the payload is unchanged. Older plugin releases cannot read newly named snapshots; back up data before downgrading.
- Allowlisted fields only, per-account pseudonymous profiles, no raw messages, cookies, tokens, account names or original account IDs persisted. No telemetry or server.
- Local data defaults to `<poi user data>/fleet-data-sync`. Changing the root leaves old data in place. Exports are private.

## Use with AI

1. On first use choose **Export ZIP (AI guide included)**. Extract it and upload `snapshot.json`, `AI-HANDOFF.md` and `format.md` to an AI that supports files. The separate dataset files are unnecessary for routine analysis.
2. Or export just JSON and say: "This is my KanColle fleet snapshot from Fleet Data Sync. Check its timestamp, coverage and master/instance IDs, then analyze my fleet and cite current relevant Wiki pages." If that AI cannot read the file fully, ask it to state the limitation.
3. For automatic updates, use a private synced folder and an AI with authorized access to the cloud files. Point it at the selected profile's `latest_full.json` and the guides in `export/`. Otherwise upload manually. The plugin never calls an AI or uploads to one itself.

UI: Listening means the plugin observes normal game events, not a stalled download. Quests are observed (limited), cached (refresh needed) or not read; master core fields loaded is not a comprehensive reference database. Exported coverage semantics are unchanged.

## Optional WebDAV (experimental)
This mode is experimental. Synthetic protocol tests pass, but real provider and poi credential-vault compatibility are not yet verified. Local-only and Folder modes are recommended; WebDAV testing is optional and does not gate V1. Report provider compatibility without sharing credentials or private URLs.
Create an empty private collection in your WebDAV service first. Choose WebDAV (experimental) in Sync mode, enter the final HTTPS collection URL (e.g. `https://example.com/dav/fleet/`), username and a dedicated app password. Apply and confirm the private-data disclosure, then Sync now. HTTP, embedded credentials, redirects and invalid TLS are refused. Strong ETags and conditional PUT are required for safe updates; some servers may not support these operations. The base collection must exist and permit GET, MKCOL, PROPFIND and PUT. No DELETE is issued. Use one writer for each target/profile; target history is not pruned.

The password is session-only by default. Optional Remember uses Electron safeStorage backed by the OS (never plaintext or Linux basic_text). Where unavailable, uncheck Remember and re-enter after restart. The URL and username are private local settings. Clear saved password revokes plugin access locally, not the service's app-password authorization; revoke that in your provider if necessary. Do not share config, credentials or screenshots containing private endpoints. WebDAV uses native HTTPS, not the game proxy or browser cookies. Network failures retain local snapshots and retry; the sync result reports read-back verification, not any further replication by a cloud provider.

Local, Folder and WebDAV maintain export/format.md, AI-HANDOFF.md, schemas/ and documentation.json. Missing guides are backfilled even with unchanged snapshots; user-customized files are preserved. Give the AI those guides and the selected latest_full.json; the plugin does not call AI services.

## Development and limitations

```sh
npm test
npm pack --dry-run
```

Dependency-free CommonJS source and synthetic tests are included. See `docs/ARCHITECTURE.md` and `schemas/`. The directory picker requires host Electron dialog support; absolute directory paths can be typed instead. Manual export requires host native Save As support; if unavailable it reports an error and never silently writes to a default folder.

Quest listing is partial by design; unknown fields stay null. One writer per root. Windows local-time behavior was previously verified on the maintainer’s host; final Beta.6 acceptance and fresh installation on other platforms remain untested. Explicitly confirm a snapshot is valid before using it for automation. Google Drive API, generic HTTPS receivers, MCP and AI chat are not implemented. Local mode never initiates network connections.

If an operation fails, the panel separates local save, sync, automatic scheduling and settings/export/cleanup errors. The diagnostic includes a safe phase/code and, if available, a plugin source filename and line; no raw exception text, absolute paths or credentials are included. The previous error stays visible as session-only history after recovery. It is not exported or uploaded.

Disable and exit poi before removing the plugin folder. The independent local data directory remains. Community project; not affiliated with the game operator or poi. MIT source license. Maintainer: [Songshu100](https://github.com/Songshu100). Distributed through GitHub pre-releases only; not listed in the official Poi plugin catalog or npm.


## Quest history (introduced in Beta.4)

Read-only observed reward claims are persisted locally by account and included in the next verified snapshot/export/sync (schema 1.1.0; older 1.0.0 remains readable). No third-party task plugin, clipboard access or manual import is required. Beta.6 removes the experimental import UI and parser; earlier imported evidence is retained for backward compatibility only and is not a reward receipt. No full past-account history or old selected rewards are guaranteed. One-off/unclassified records are protected from snapshot cleanup; old known daily/weekly/monthly claim records expire after 365 days on subsequent claims. Do not downgrade into the same data directory. Live local root changes migrate only the current profile's quest ledger, not existing snapshots. A real daily claim and Google Drive sync were verified; choice rewards still need host acceptance.

## Roadmap

- Conservative historical quest completion inference from verified mandatory prerequisite relationships is planned, not implemented in this version. Any inferred completion will be kept separate from directly observed claims and actual reward receipts.
- Third-party task databases will only be integrated after their usage and redistribution terms are clarified. No third-party quest database is bundled in Beta.6.
