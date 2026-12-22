# Architecture / 技术结构

- `index.js`: Poi plugin lifecycle, obtains documented global Redux store and host React. No separate Electron.
- `src/controller.js`: watches Redux slices and a narrow set of game-response types; waits for fresh port identity, coalesces saves, account separation, quest pagination, configuration, serialization of writes, scheduling and persistent target state.
- `src/normalize.js`: allowlisted canonical data conversion, null-preserving, stable sorts and ownership joins.
- `src/local-time.js`: separate civil-time converter shared by controller, panel and storage; Windows uses a fixed asynchronous PowerShell/.NET TimeZoneInfo lookup, others use runtime conversion.
- `src/storage.js`: stage → verify → commit → pointer, recovery, history retention, flattened export.
- `src/folder.js`: optional directory adapter. No network client, no additional game requests.
- `src/webdav.js`: opt-in native HTTPS adapter. Immutable snapshots/master, strong conditional PUT and read-back verification, pointer published last. One writer per profile; full and pointer are separately published resources; readers compare IDs. No remote DELETE.
- `src/credentials.js`: optional OS-backed Electron safeStorage, session-only default; no plaintext fallback.
- `src/documents.js`: bundled, allowlisted public documentation and schemas, old-target backfill even when snapshot unchanged; previous hash receipt permits updates without replacing custom bytes.
- `src/zip.js`: dependency-free uncompressed ZIP using CRC-32.
- `src/panel.js`: responsive React management panel; host language selection via `src/locale.js` and `i18n/` resources.
- `test/`: synthetic regression fixtures; no live credentials.
- `schemas/`: versioned interchange contract.

The controller reads only `game.response` path and response body fields necessary to establish freshness/identity and capture observed quests; Beta.4 additionally reads only api_quest_id and api_select_no from the already-observed claim response event postBody; no other request field or raw body is saved. It primarily reads the already processed Redux store. If equipment or consumable store shapes cannot be recognized, a previously normalized full-list response can be used with partial coverage. The session resets on initialization and account change. The account identifier is used only in memory to distinguish profiles; the persisted random salt is private.

Local file writes use unique temporary files and flush the file before rename. The latest combined view and latest pointer change only after the committed snapshot and master pass integrity checks. On restart, recovery selects newest verified snapshot; invalid ones remain on disk for manual inspection. This is process-crash resistant, not a guarantee against power loss, storage controller failure, simultaneous multi-process writers or Windows file locks. The destination may use filesystem/NAS mechanisms outside the plugin's control.

Reference interfaces (consulted for these alphas):
- https://www.rfc-editor.org/rfc/rfc4918
- https://www.electronjs.org/docs/latest/api/safe-storage
- https://dev.poi.moe/docs/plugin/exports
- https://dev.poi.moe/docs/plugin/meta-fields
- https://dev.poi.moe/docs/api/redux
- https://dev.poi.moe/docs/api/events
- https://dev.poi.moe/docs/api/poi-utils
- https://github.com/poooi/poi
- https://github.com/poooi/plugin-item-info
- https://github.com/KagamiChan/kcsapi.ts
- https://github.com/cnxin/poi-plugin-quest-line (manual folder installation reference)

No game assets, copied plugin implementation, third-party code or private real-game fixtures included. Exact Poi 12.0.1 behavior must be verified in the host. Generic HTTPS/API adapters, logging/quarantine and stronger release infrastructure remain deferred. WebDAV uses standard HTTP/WebDAV conditional operations; provider interoperability is pending.

Alpha.3 retention uses validated snapshot manifests and their UTC times (including older ID formats), protects each profile’s latest valid snapshot, and removes only verified known historical directories. The controller serializes cleanup with data commits and sync. Custom root should be a dedicated local directory; directory links and unexpected snapshot files are excluded from deletion.

Alpha.4 separates panel CSS into `src/panel-style.js`, scopes every component class to `fds4-`, and uses a semantic switch button with a separate DOM thumb. `src/dialogs.js` uses the host-provided Electron dialog bridge for Save As with a format-specific filter; no export is attempted on cancel. The controller validates the selected file, protects internal storage/sync paths, and verifies the account/session has not changed while the dialog was open.

## Alpha.6 scheduling and performance

The controller uses the per-account, per-target outbox lastSuccess timestamp. After fresh identity and a valid observed current roster, schedule the remaining time (or one immediate run if overdue); no previous success starts a full interval. Manual / automatic / retry success moves the anchor to the completion time. Disable cancels future attempts. Temporary remote errors use up to three 15/60/300-second retries with bounded jitter, then a full normal interval; permanent errors wait a normal interval. Only one scheduled timer is active; serialized operations and session/target guards prevent concurrent writes. Internal settings remain integer seconds, UI parses hundredths of an hour (36 seconds each). Existing non-aligned settings are kept verbatim with a duration note until edited.

The plugin runs inside poi's existing JavaScript host with Redux/event listeners, Node file I/O and hashing. It does not spawn a separate process or perform game API polling. Save work is debounced (2.5 seconds, max 30 seconds), unchanged content is deduplicated, and retention scans validated history. The visible panel updates its countdown once per second only when a countdown exists. Host process CPU/memory metrics include other code, so they are not per-plugin measurements. Use repeated same-workload enabled/disabled tests in poi with other plugins unchanged; measure idle, active gameplay and sync separately. No actual host resource benchmark or memory ceiling is claimed.

## Alpha.7 timer compatibility and diagnostics

Host timers are invoked via their actual global receiver (Electron/Window methods may be receiver-sensitive). The countdown is published only after arming succeeds, the epoch guard protects against old callbacks, and the control catches arming/cancellation failures independently from snapshot writes and target sync. Subsequent successful save or sync can re-arm the schedule. Error detail is limited to known codes, operation/phase, allowlisted filesystem syscall and plugin filename/line. Prior error history is in-memory for the current session; no raw exception message, full path or diagnostic is included in data exports or uploaded. WebDAV is an experimental optional mode; provider testing is separate from the V1 gate.

## Beta.1 defaults and portable exports

New or missing preferences use local-only automatic verification at 18000 seconds (5 hours) and automatic retention enabled. Saved settings override defaults, including false and historical integer-second values. UI coverage labels distinguish limited quest observations, stale quests and allowlisted core master fields; serialized coverage is unchanged.

The user-selected manual JSON remains the combined snapshot envelope. Every manual ZIP retains the split canonical files and adds snapshot.json plus the bundled format/AI handoff and JSON schemas, using the same static documentation allowlist as sync. The ZIP contains no local custom guide, receipt, settings, credentials, outbox or developer records. The combined entry duplicates the same canonical data for convenience (do not count it twice). No new sidecar outputs or network calls. Existing synchronized documentation receipts manage upgrades and preserve user edits.


## Beta.3 local-time compatibility

The authoritative clock remains UTC epoch milliseconds. On Windows, the plugin invokes the installed Windows PowerShell executable from SystemRoot with a fixed, noninteractive, no-profile command and no shell. The command reads TimeZoneInfo.Local offsets for a bounded interval from 370 days before to 3 days after lookup, sampling six-hour intervals and locating changes to second precision. The result is validated as numeric, sorted transition data. The Windows zone ID itself is not exported or interpreted as IANA. The shared asynchronous reader coalesces requests and caches attempts for 30 minutes. There is no dedicated polling process; startup, save/sync and active panel checks can refresh the cache. The helper is limited to 8 seconds and 32 KiB standard output, opens no visible command window, takes no user-supplied script, changes no OS setting and makes no network request. Failed/blocked lookup uses cached valid rules within their covered dates or the runtime offset; macOS/Linux always use the runtime. Changes to system settings while the plugin is open may be reflected at the next eligible refresh. Existing snapshot labels and hashes are unchanged; new manifests use the corrected offset, and the same converter formats displayed times and retention calendar cutoffs. After upgrade, first valid current observation produces a snapshot with the current plugin version even if the payload fingerprint is unchanged. Scheduling and all remote integrity rules continue to use UTC.


## Beta.4 quest history

`src/quest-history.js` normalizes successful observed claim events (Poi documented game.response postBody, including wrapped and recognizable unwrapped response data), records numeric IDs, selections and explicit reward fields, and maintains an account-scoped, atomic local ledger. No game endpoint is called. Claim processing is serialized with existing storage operations; a failed disk write retains the sanitized pending claim in memory for retry, but an unexpected process exit or disk failure can still lose an uncommitted event. A session switch preserves queued claims under their captured original profile. A live local directory change carries the current profile's ledger to the new root (retaining the old one); other historical snapshots are not migrated. Ledger data is separately protected from ordinary cleanup; every 1.1.0 snapshot carries a verified copy and includes it in the fingerprint. Old 1.0.0 snapshots still verify and prune safely. Beta.6 removes manual task evidence import, its parser and clipboard access. Existing legacy evidence remains compatible and is retained; no background reading of other plugins. See FORMAT for limits.

Reference: https://dev.poi.moe/docs/api/events ; https://github.com/andanteyk/ElectronicObserver/blob/develop/ElectronicObserver/Other/Information/apilist.txt (community API field reference, not official game API guarantee). Quest Info 2 export README https://github.com/lawvs/poi-plugin-quest-2 and third-party importer description https://greasyfork.org/en/scripts/552252-kcmc-mission-importer/code indicate availability rows, not all historical claims. The redundant importer was removed in Beta.6; the source is not a dependency.
