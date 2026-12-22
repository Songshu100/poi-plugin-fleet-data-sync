# Fleet Data Sync

[简体中文](README.zh-CN.md) · [Releases](https://github.com/Songshu100/poi-plugin-fleet-data-sync/releases)

A free, open-source poi plugin that exports your KanColle fleet data for use with AI, spreadsheets and other tools. Read-only: no gameplay automation.

## Features

- Collects ships, equipment, fleets, resources, items, observed quests and reward claims.
- Exports JSON or ZIP with an AI guide and data format documentation.
- Automatically saves local snapshots and optionally syncs them to a folder or WebDAV.
- Configurable sync interval and local history cleanup.
- Supports Simplified Chinese, Traditional Chinese, English and Japanese.

## Installation

1. Download the plugin ZIP from Releases and fully exit poi.
2. Extract it and copy the `poi-plugin-fleet-data-sync` folder into `<poi user data>/plugins/node_modules/` (usually `%APPDATA%\poi\plugins\node_modules` on Windows).
3. Restart poi and enable Fleet Data Sync in Settings → Plugins.
4. Enter port and open the items and quest pages to populate data.

When upgrading, replace the old plugin folder, but keep the independent data directory. No separate dependencies are required.

## Using AI

Export JSON, or export ZIP and give your AI `snapshot.json`, `AI-HANDOFF.md` and `format.md`. Ask it to analyze your remodel priorities, quest rewards, equipment improvements or event preparation using current Wiki information.

For automatic updates, choose a private cloud-synced folder (Google Drive, OneDrive, NAS, etc.) and let an authorized AI read the profile’s `latest_full.json`. The plugin does not connect to AI services.

## Sync modes

- **Local only:** saves data on your computer.
- **Folder sync:** writes to a separate folder; cloud upload is handled by your own sync client.
- **WebDAV (experimental):** optional direct sync to a compatible HTTPS WebDAV server. Real-provider compatibility is not yet verified.

## Notes

- This is Beta.6, a public preview. Windows/poi 12 has been tested during development; macOS/Linux poi, real WebDAV and selected reward claims need further testing.
- Quest coverage is partial; history records claims observed while the plugin is running, not all past completions.
- Exports contain private fleet data. Share only with services you trust. No telemetry, game credentials or raw traffic are intentionally stored.
- Back up data before installing or downgrading; older versions may not read newer snapshots.

## Documentation

[AI guide](docs/AI-HANDOFF.md) · [Data format](docs/FORMAT.md) · [Architecture](docs/ARCHITECTURE.md) · [Testing](docs/TESTING.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

Feedback is welcome via GitHub Issues. Historical quest prerequisite inference is planned, not included in Beta.6.

MIT License · Maintainer: [Songshu100](https://github.com/Songshu100) · Unofficial community project.
