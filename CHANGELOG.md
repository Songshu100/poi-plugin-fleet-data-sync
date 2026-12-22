# Changelog

## 0.1.0-beta.6 — simplify task history
- Remove redundant Quest Info 2/manual task evidence import, clipboard access and task-file parser after real-host verification that the other export matches the current quest list.
- Preserve existing claim history, legacy evidence, schema 1.1.0 and backward compatibility. Hide the legacy evidence row when empty; mark it as not claimed.
- Keep automatic task claim recording as the only new history source. Real daily rewards and Drive validated; choice rewards pending.

## 0.1.0-beta.5 — Quest Info 2 clipboard import hotfix
- Explicit clipboard import and JSON/TXT picker; read clipboard only after user action.
- Validate and preview complete rows from truncated raw quest arrays with explicit partial warning; never recover truncated completion-ID files.
- Real B4 daily claim and verified ZIP/Drive history passed; actual choice reward still pending. One transient upgrade error lacked a diagnostic and was not reproduced.

## 0.1.0-beta.4 — quest history / pre-release acceptance

- Read-only quest claim ledger and allowlisted reward observations, protected from snapshot retention.
- User-selected Quest Info 2 availability / explicit confirmed ID evidence import, with account confirmation.
- Schema 1.1.0 verified snapshots, JSON/ZIP and optional Folder/WebDAV sync; legacy 1.0.0 read compatibility.
- Retain one-off/unclassified claims, expire known daily/weekly/monthly claims after 365 days on new claims; record uncertainty rather than guessing old rewards.
- Native Poi reward shape and import acceptance pending.

## 0.1.0-beta.3 — public beta candidate / Windows civil-time compatibility
- Prefer Windows OS time-zone rules for local display and new snapshot names, with a bounded, cached, read-only native lookup. Handle UTC offsets and DST transitions without changing UTC-based scheduling. macOS/Linux retain runtime conversion; blocked Windows lookup falls back without failing saves.
- Keep existing snapshot names, recorded local dates, manifests, hashes and sync configuration. Daily retention cutoff uses the same local-time source; first fresh valid snapshot on upgrade records the new release, then content deduplication resumes.
- Beta.2 personal Windows/Poi acceptance: seven checks passed; actual ZIP and Google Drive data verified. New time tests pass on Linux with simulated native rules; Windows native script smoke test is prepared for CI and final Poi verification is pending. WebDAV experimental; Mac/Linux Poi not yet tested.
- Prepare public beta documentation; no official plugin listing or public repository publication performed.

## 0.1.0-beta.2 — maintainer metadata and macOS test preparation
- Add Songshu100 and the confirmed personal GitHub profile to author metadata and README. No repository or issue URLs invented.
- Extend the prepared GitHub Actions matrix to macOS in addition to Linux (Node 20/22/24). Update platform test instructions. macOS Poi host and cloud CI execution still unverified.
- No changes to collection, storage, retention, sync, UI behavior or export schema.

## 0.1.0-beta.1 — beta test build and AI onboarding
- Fresh settings default to automatic local-only sync every 5 hours, with automatic history cleanup enabled. Existing settings, including explicit opt-outs and 1800-second intervals, remain intact.
- Clarify listening, observed/cached quests and loaded core master fields in all four UI languages without changing the coverage contract. Show the last observation in the card tooltip where available.
- Each portable ZIP includes snapshot.json, bundled AI-HANDOFF.md, format.md and two JSON schemas, in addition to the existing verified split data. Standalone JSON and schema 1.0.0 remain unchanged. No sidecar files, automatic AI uploads or user-edited guides included.
- Improve onboarding and public-test documentation. Alpha.7 personal Windows/Poi retest and Google Drive cloud readback passed; beta.1 still requires host retesting. No public package/repository publication yet; WebDAV remains experimental.

## 0.1.0-alpha.7 — host timer compatibility and diagnostic isolation
- Fix receiver-sensitive host timers by invoking them on their host. Only show a countdown after a timer is successfully armed; a scheduling failure never invalidates a committed snapshot or a successful sync.
- Separate local storage, scheduling, sync and action diagnostics with safe operation/phase/code/source location and session-only previous-error history. No raw exception text, full paths or secrets are displayed or uploaded.
- Mark optional WebDAV experimental in all four languages and docs. Real provider feedback is deferred, not a prerequisite for V1.
- Reproduce the old copied-method failure on a receiver-sensitive simulated host; test restart, consecutive auto-sync cycles, timer failure/recovery, real local-write error isolation and redaction. Windows/poi retest pending.

## 0.1.0-alpha.6 — restart-aware sync and hours
- Resume using the last successful sync of the current account and target, only after fresh valid roster acquisition. Run one overdue sync; do not replay offline cycles. Manual and automatic success reset cadence.
- Bound transient remote retries and schedule the next regular attempt after failures, preventing overdue retry loops. Countdown reflects the next automatic attempt.
- Hours input (0.01–24, at most two decimal places), default 0.5 hours; integer seconds retained internally; old non-aligned settings remain exact and show their real duration. Four locales; HH:MM:SS countdown.
- Avoid one-second panel rerenders when no countdown is running.
- Google Drive Desktop Folder manual readback passed twice (Alpha.5); automatic cloud update and Alpha.6 host test pending.

## 0.1.0-alpha.5 — WebDAV personal test and AI onboarding
- Add an explicit, themed dropdown indicator to sync mode while preserving the native select and keyboard interaction.
- Add Folder regression tests covering concurrent sync coalescing, target write failure, persisted pending state after restart, and latest-only delivery after recovery.
- User reported Alpha.4 visual alignment, switches, and the other checked functions passed; sync-mode indicator is the remaining visual request. No separate maintenance release.
- M3 personal Windows Folder acceptance: all six user checks reported passed. Restore/pending behavior tested with synthetic failures. Uploaded Folder export validated independently.
- Add an explicit regression for both manual and automatic local cleanup: external Folder target contents stay byte-for-byte unchanged. 27/27 prior automated tests pass.
- Opt-in HTTPS WebDAV Basic authentication, bounded native HTTPS requests, conditional writes, read-back verification, no redirects or remote delete. Local snapshots and pending status survive failures.
- Optional OS-encrypted application password; session-only default, clear credential action. No passwords in export or sync data.
- Sync bundled format, trilingual AI onboarding with Japanese-primary / current-patch Wiki policy, JSON schemas and documentation manifest; backfill unchanged targets and preserve customized files.
- Personal alpha test package; real provider/Poi validation pending.

## 0.1.0-alpha.4 — Save As and host CSS isolation
- Native Save As for JSON/ZIP, suggested snapshot name, optional in-panel last directory, no output on cancel. No implicit default destination.
- Protect internal managed paths against manual export overwrite and guard session changes during the picker.
- Replace generic CSS classes with unique component class names; remove conflicts with host grid clearfix, fix label/value alignment and equalize setting control widths.
- Use semantic switch buttons with an explicit circular thumb, preserving immediate persistence.
- User-reported Alpha.3 eight acceptance items passed on Poi 12.0.1; Alpha.4 retest subsequently accepted, with a small dropdown-indicator request staged for the next release.

## 0.1.0-alpha.3 — responsive UI and bounded history
- Merge export buttons into an accessible menu and add confirmed permanent cleanup.
- Four host-language resources for plugin metadata and panel; English fallback.
- Immediate persistent auto-sync and auto-cleanup switches; other fields staged until Apply.
- Actual managed-file usage, configurable recent/daily history and global snapshot budget with latest-per-profile protection.
- Local-time snapshot names with UTC chronology, legacy recovery, timezone metadata and latest_full.json.
- Preserve Alpha.2 settings hydration fixes; expand regression tests and documentation.

## 0.1.0-alpha.2 — settings hydration hotfix
- Fix persisted configuration not reflected in an already mounted panel after asynchronous startup.
- Settings are not editable until initialization completes; unapplied edits do not replace persisted fields on startup or passive updates.
- Show the actual active interval and release version. Snapshot format and synchronization behavior are unchanged.

## 0.1.0-alpha.1 — personal test
- Read-only Poi adapter, fresh-port account separation and allowlisted snapshots.
- Local snapshot integrity checks, recovery, deduplication and retention.
- Folder sync, local automatic validation, adjustable 1800-second default, timestamp display and retries.
- Combined JSON and ZIP manual exports, bilingual UI and documentation.
- Synthetic automated tests; actual Poi/Windows verification pending.
- Google Drive API and other remote transports deferred.
