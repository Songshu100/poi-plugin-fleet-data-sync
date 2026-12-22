# Personal alpha acceptance / 实机验收

## Automated
Run `npm test` in the source folder under Node >=20. Synthetic tests cover instance IDs, owner join, privacy exclusions, null values, checksum failure, recovery, duplicate saves, quest partial coverage, account isolation, folder transfer / idempotency, folder write failure and pending state, and ZIP CRC.

## Initial Windows / Poi 12.0.1 test plan (historical)
1. Install from ZIP using README.zh-CN.md. Confirm Fleet Data Sync appears and can be enabled, disabled, re-enabled. Screenshot **only the plugin panel**.
2. With no game reload yet, verify waiting/unknown, not fake zero roster. Reload normally; enter port. Within about 3–5s, expect current counts. Compare total ships/equipment with existing Noro6 export / Poi inventory.
3. Compare the 8 basic resource amounts, and specific consumables (勋章、图纸、详报、兵装资材) with the in-game item screen. Note which coverage labels are unknown or partial. Change one resource normally, verify snapshot updates.
4. Browse multiple task pages, then return to page 1; compare quest counts and status. Report any mismatch; partial is expected.
5. Set interval to 60 seconds and apply (then back to 1800 after testing). Confirm next scheduled time/countdown and last success and sync result. Manual sync should not reset the countdown. Local mode must not show cloud upload.
6. Export JSON and ZIP. Check directory and open ZIP with Windows Explorer. Share one combined JSON with your AI, not the entire config/poi folder.
7. Close Poi normally and reopen; reload game, verify same profile and no lost latest snapshot. Try saving several times without a data change; no unnecessary new snapshot. Verify UI follows the host language.
8. Optional: choose a separate **local test folder** as sync target, confirm the private-data notice, run sync; verify latest.json and snapshots copied. Repeat with no changes; expect unchanged. If testing a failure, choose the same directory as local root (rejected); ensure source latest stays readable. Do not test using a real public/shared cloud folder.
9. Optional: after making a backup of the test data only, corrupt one latest snapshot file and restart. Verify fallback is available and old data not silently overwritten. Do not alter real game data or POI config.
10. If errors occur, note exact error code, Poi version, whether plugin appeared, coverage and which screen was opened. Avoid copying game API requests, token, cookies, or raw Redux state.

## Release gate
Personal alpha is not public stable. Before publishing: verify Windows and other target OSes; exercise Poi 12.0.1 actual loader and Electron permissions; compare live item/ship/quest coverage; improve cross-platform path validation and cleanup; run fault tests; add CI, maintainers, contribution and security contacts, and release artifact checks. Test WebDAV with explicitly configured services before claiming support. No public release or package name reservation has been performed.

## Alpha build validation results
- Node.js 24.24.0: 10/10 synthetic tests passed.
- JSON Schema Draft 2020-12 syntax checked. `examples/synthetic-export.json` validated against the combined export schema.
- Synthetic snapshot ZIP tested with Python ZIP reader; CRC and all manifest-listed SHA-256 digest/byte lengths verified.
- npm pack dry run passed; no runtime npm dependencies.
- Live Poi/Windows/actual game data: not tested.

## Alpha.2 regression (settings hydration hotfix)
- Prior 10 core tests passed. Added 3 tests: panel mounted before asynchronous settings reload (saved 100-second interval and actual timer match after restart), editing only changed fields while saved settings update elsewhere, and persisted language/mode/custom paths/auto switch hydration.
- Node test suite: 13/13 passed. The new panel tests use a deterministic hook harness against the real controller, not the actual Poi/React UI.
- Alpha.2 Windows retest: set 100 seconds and apply; exit Poi completely; start Poi, enter port; verify both interval field and active interval show 100, and initial countdown starts near 100. Repeat after toggling automatic sync or changing language. Keep all existing data/config directories. No migration is necessary.

## Alpha.3 Windows retest (user reported eight items passed; layout defects noted)
1. Exit Poi, replace only the plugin folder; preserve settings and data. Open the plugin, check version and saved 100-second interval (if previously set). Old UTC-style names must still recover and export.
2. Change interval to 125 without applying. Toggle automatic sync OFF/ON: countdown must use the saved value, and the draft must remain 125. Test cleanup ON/OFF similarly. Apply edits; restart and check persistence.
3. Enlarge/narrow the plugin area; verify wrapping of cards/buttons, one-to-two-column layout and no clipped path fields. Change Poi language among zh-CN, zh-TW, English and Japanese. Check the plugin selector/tab and all UI labels. If Poi requires restart for language changes, restart. Verify no manual language setting is needed.
4. Export from both choices of the single dropdown. Verify new filename pattern, ZIP contents, JSON and per-profile latest_full.json. UTC created_at, offset-bearing created_at_local and timezone should agree.
5. **Use a separate local test data root or make a backup first.** Disable auto-cleanup, create several distinct snapshots through normal game actions, then verify usage increases. Click Clean now, cancel the confirmation, verify no files removed; then confirm and verify only historical valid snapshots removed, newest valid snapshot and manual exports kept, and usage decreases. The operation is permanent, not Recycle Bin. Enable auto-cleanup / set recent count to 1, generate changes and verify bounded history. Set desired defaults afterward.
6. If a second account exists, check latest snapshots for both remain. Folder sync target and unknown/invalid snapshot content should not be removed.
7. Return to default/current desired local root and interval, confirm saving and auto sync work again. Report exact failure code, build, and only plugin screenshot if needed.

Alpha.3 automated test results: see release validation below; tests use synthetic data and a deterministic React hook harness, not an Electron rendering test.

### Alpha.3 release validation
- Node.js 24.24.0: 19/19 tests passed, including previous 13 regression tests updated to reflect host-language settings and 6 new tests for local/legacy IDs, mixed-time chronology, latest_full repair, folder transfer, daily/size policy, cleanup protections and cancellation, symlink safety, immediate toggles and language changes.
- All JavaScript source files passed syntax checking. npm pack dry-run includes translation resources.
- Draft 2020-12 schema and old/new JSON validation passed; generated synthetic ZIP CRC, manifest byte counts and SHA-256 digests verified independently.
- Actual Electron/Windows layout, host title localization and game integration pending user testing.

## Alpha.4 regression / Windows retest
The user confirmed all eight Alpha.3 acceptance items passed and supplied screenshots of grid alignment and switch rendering defects. Source inspection found likely host styling collisions with generic class names (especially Bootstrap-style row clearfix and switch styling); actual host computed styles were not inspected.

- 23/23 Node.js regression tests passed, including four new tests: native Save As contract, cancellation and chosen JSON/ZIP paths, reserved path/session protection, and namespaced status/switch DOM. Dialog tests use a stub and do not launch a Windows dialog.
- On Poi 12.0.1, verify both JSON and ZIP open Save As and choosing another folder or filename writes exactly there. Cancel and check that no new export appears. Existing exports remain. Verify result path and native overwrite confirmation.
- At wide and narrow panel widths, confirm collection/other status labels and values share a line where space permits, left alignment and no negative margins or overflow; long paths may wrap.
- Toggle both switches on/off: thumb stays fully round and centered vertically, left when off and right when on; keyboard activation and immediate persisted state should work. Numeric fields and select should maintain consistent control sizes.
- No actual Electron or Chromium visual render available in the development environment. User subsequently confirmed alignment and switches and the checked functions; sync-mode dropdown indicator remains a staged visual change.

## Post-Alpha.4 / M3 Folder validation (unreleased)
User accepted Alpha.4 alignment and switch render; requested a visible dropdown indicator. The fix is staged for the next combined release. Node test suite: 27/27 passed, including a native-select indicator DOM check, concurrent Folder requests, target becomes unwritable, pending state persisted across restart, latest snapshot delivery after restoration, and a new byte-for-byte target preservation regression for both manual and automatic local cleanup. No new release package or Windows rendering validation of the staged indicator yet.

Manual M3 acceptance on current Alpha.4 (all six items reported passed on 2026-12-19; no new version needed):
1. Keep the existing local data root unchanged. Use a new, private ordinary local directory outside that root, not a public/shared or cloud-mirrored folder. Set mode to Folder, choose that directory as target, Apply and confirm private-data notice.
2. Run Sync now and check the result says folder written, not cloud verified. Under target/export/profiles/<profile-id>/ check latest.json, latest_full.json, snapshots/ and (if master exists) master/. The target must not contain config/ or outbox/. Run Sync now again without changed data; verify unchanged and no duplicate snapshot.
3. Enable auto sync at 60 seconds. Verify at least one scheduled synchronization and that the timer continues. Turn it off before the failure test.
4. Optional: use the exact local data root as a temporary target, Apply, Sync now. The plugin must reject overlap; local history and latest data must remain intact. Restore the original private test target and Sync now; success should return. For an actual target-unavailable test, use only disposable test directories; never rename or corrupt the real data root.
5. Restart Poi; verify mode and target persist and sync can resume. Switch back to Local only and restore 1800s after the test if desired.
6. For M3 evidence share only plugin screenshot and optionally the private test folder's latest_full.json when needed; do not send configuration or outbox. Folder target retains its own history; plugin's local cleanup does not delete target copies or verify any third-party upload.

M3 acceptance evidence (2026-12-19): user reported items 1–6 passed in Poi 12.0.1 on Windows. The supplied private Folder-export ZIP was checked locally: ZIP CRC, both historical snapshot manifests (six datasets per snapshot), common master file digest, latest pointer manifest digest, full-view equality to canonical datasets and master, and both pointer and combined-export JSON schemas all passed. Task coverage remains partial by design. No private data is included in this repository. This is personal-host acceptance, not a public cross-platform stability claim.

Cleanup scope: local cleanup operates only on verified older snapshots under the active local data root; a separate Folder target is not pruned. Regression verifies all target file digests stay identical across manual and auto local retention. Latest valid snapshot per account, master, configuration, queue, manual exports, and unknown/corrupt data are protected. The target has independent history; local byte limits do not limit target usage. External sync software can have its own deletion rules.

Historical Alpha.4 note (superseded by Alpha.5): M4 was unstarted: secure WebDAV adapter and connectivity tests (domestic service plus overseas/self-hosted). No WebDAV/API credentials or actual network use in Alpha.4. Proposed next-release improvement (awaiting direction): sync static, versioned format and optional AI onboarding guidance alongside export files, without private developer notes, settings, credentials or automatic prompt execution.

## Alpha.5 / M4 personal test
36 automated regressions cover prior Alpha.4 behavior, document backfill + custom-file preservation, HTTPS URL/redirect handling, simulated WebDAV conditional writes/readback, stale targets, TLS certificate verification on an actual loopback HTTPS server with an ephemeral test certificate, failure/restart, optional vault via a fake vault, and local-only cleanup. Real provider and actual Electron safeStorage/visual behavior remain pending.

Windows/Poi test (use a dedicated private test directory; do not share password, private URL or unredacted config):
1. Upgrade using README, retain old plugin backup and existing data. Verify Alpha.5, local and Folder settings/countdown, both switch states and dropdown arrow, narrow/wide layout.
2. Existing Folder mode: Sync now without game change. Verify format.md, AI-HANDOFF.md, schemas/ and documentation.json in target/export. Guide contains JP, CN and EN Wiki and recency policy. Sync again, no extra snapshot. Optionally edit a disposable copy of a target guide and verify it is not overwritten.
3. Create an independent private HTTPS WebDAV folder with a dedicated app password. Select mode, enter the final URL and username/password; confirm Apply. Sync now; check target latest.json, latest_full.json, master and snapshot + docs. Repeat unchanged; no duplicates. If error, report only code and provider type, not secrets.
4. Verify manual sync after normal gameplay writes a new snapshot and updates latest; interval 60 seconds for a short test, restore 1800 afterward. Do not configure multiple writers on the same target.
5. Disconnect network or intentionally enter an invalid app password using a test account. Verify failure and preserve local data. Restore correct credentials/network; sync succeeds. Try HTTP or redirect URL (must reject). Do not disable certificate validation.
6. Session-only/default credential: restart, prompt to enter password again; local data remains. Enable encrypted Remember only if desired and available, restart, verify sync. If unavailable, error is expected; use session-only. Clear saved password and confirm no access until re-entered. The real host credential vault has not been tested in development.
7. On disposable data, clean now and confirm old local snapshots are removed but no remote or Folder target snapshots/docs are deleted. Check newest remains both sides.
8. Switch back to Local or Folder if preferred. No network calls initiated by Local/Folder themselves; third-party sync clients remain outside plugin control.

## Alpha.6 scheduling / hours acceptance
1. Upgrade the plugin folder only, leave local data and config intact. Verify 0.5 hours for the default 1800-second setting, or the prior exact duration for a legacy non-aligned value. Test 0.5, 1.25, 0.01 (36 seconds), and 5. Reject invalid numbers (0, negative, >24, extra decimal places). Verify draft vs applied setting and restart persistence.
2. Set 0.05 hours (3 minutes), manually sync successfully, verify next count begins near 00:03:00. Restart within 3 minutes, enter port, check only the remaining time; manual sync resets it.
3. Exit completely for >3 minutes, then restart and enter port. Verify one immediate overdue sync, followed by 00:03:00, without replaying missed cycles. The plugin must not send stale roster data before current identity/roster is observed. With auto off no automatic attempt runs.
4. Restore desired interval, such as 0.5 hours. Folder mode: check Google Drive web latest pointer/full snapshot update after an automatic sync (cloud propagation is independent). On a disposable target only, check failure preserves local data and the countdown reflects bounded retry then normal interval.
5. Performance: compare enabled/disabled in the same poi version with the same game screen and other plugins, restart between runs, wait 2–3 min to settle, compare repeated idle samples and observe a manual sync; process metrics are aggregate, not per-plugin.

## Alpha.7 host compatibility retest

1. Fully exit poi and upgrade the plugin only; keep the data root, history, configuration and independent Folder target. Confirm 0.1.0-alpha.7 and WebDAV (experimental).
2. Enter port after restart. Verify local save says Saved and no active scheduling/storage error. Click Save now again. If an error occurs, report the sanitized operation, phase, code and optional file/line from the panel.
3. With auto sync enabled, set 0.05h (3 minutes) and use Sync now; wait without clicking until the countdown reaches zero. Confirm Last successful sync advances and a new countdown begins automatically. Observe at least two consecutive cycles.
4. Restart within one interval and enter port. Confirm remaining time, actual firing and next cycle. Restart after exceeding the interval; confirm one catch-up sync after fresh valid data, then normal cadence.
5. Verify automatic Folder sync reaches Google Drive cloud latest (independent of plugin write success); restore desired interval, e.g. 0.5h. If scheduled arming fails, no fake countdown should appear and local save should remain successful when the snapshot was committed. Do not require real WebDAV providers for V1.

## Beta.1 portable package and host acceptance

1. On the existing install, completely exit Poi, replace only the plugin folder, restart and enter port. Verify beta.1 and that the saved interval, sync target, retention switch and local history remain unchanged. A new installation with no saved config defaults to local-only, automatic sync 5 hours and automatic cleanup ON. **Do not reset/delete production config just to test defaults**; use an isolated Poi profile or fresh tester installation if available.
2. Verify Listening; after opening quest pages, observed (limited) and the local observed time on hover. Restart and enter port without opening quests: cached/refresh-needed; open quests to refresh. Master displays core fields loaded. Unknown/incomplete real datasets still show their coverage.
3. Choose JSON, save to a private test folder, verify exactly one file and unchanged schema. Choose ZIP (AI guide included); cancel once (no new file), then save. Extract and confirm snapshot.json, AI-HANDOFF.md, format.md, schemas/ and original split entries. Give the AI the JSON and guides, not both inventories. Re-export after a game change; docs remain included. Avoid posting raw data publicly.
4. Sync to the existing Folder target and verify latest pointer/full and updated bundled documentation (a customized guide is deliberately preserved). No change to cleanup scope or target history.
5. User feedback: report Poi version, OS, plugin version, display language, precise steps, expected/actual result and safe panel diagnostic. For layout issues include narrow/wide screenshots with personal info redacted. Real-provider WebDAV feedback is welcome but optional. Beta has no public npm release or official affiliation yet.

## Beta.2 maintainer and macOS test

- Check the Poi plugin manager displays Songshu100 and its author link leads to https://github.com/Songshu100. The package has npm-style author.url and the Poi-style author.link; actual host rendering/link click are not yet verified.
- GitHub Actions configuration includes ubuntu-latest and macos-latest, Node 20/22/24; no remote execution has been performed. A passing macOS runner validates synthetic Node filesystem/storage/dialog mocks, not Poi's live Electron/React host.
- On a Mac with working Poi, first verify fresh installation and actual app data directory, plugin metadata/listing and panel display. Enter port, check live roster and local snapshots, export JSON/ZIP (cancel, Unicode filename, overwrite), and restart to verify persisted settings and schedule. Use a dedicated sibling test folder for cleanup and Folder sync. WebDAV/keychain compatibility remains experimental and optional. Record OS version, CPU architecture, Poi version and safe diagnostic; no personal data.


## Beta.3 final public-beta gate

- Beta.2 personal Windows/Poi 12.0.1 checked author link, JSON Save As, ZIP Save As, quest refresh, two automatic cycles, settings persistence and OS clock. An actual 13-entry Beta.2 ZIP was verified against the independently read Google Drive combined JSON. Windows OS UTC offset and JS offset differed by one hour; Beta.3 adds the local clock converter.
- Fully exit Poi and replace only the plugin folder. Preserve all data, settings and independent sync target. After fresh port observation, confirm version 0.1.0-beta.3; change one game-observed value if necessary. Compare snapshot and last successful-sync times against the OS clock. Check **the new** snapshot folder name and created_at_local offset against system time. On Windows, `Get-Date -Format "yyyy-MM-dd HH:mm:ss zzz"` gives the actual local offset. Existing snapshot IDs/names are intentionally unchanged.
- Perform a manual sync. Check next scheduled time is five hours after last success (or the previously configured interval) and countdown advances normally. Compare the new cloud snapshot if a Folder target is configured. Restore normal interval. Old files, config, and separate sync target remain unaffected by the time fix; deduplication resumes after the first new-version snapshot.
- Native-clock tests on Windows CI run the actual bounded PowerShell reader and compare its current offset with .NET local clock. Linux/macOS unit tests use synthetic Windows rules and do not execute Windows commands. Mac and Linux actual Poi installation, real WebDAV provider and sustained-use performance remain optional community feedback targets. Do not claim host or CI execution until observed. No need to repeat the entire Alpha matrix if unchanged.


## Beta.4 personal acceptance (before public release)

1. Exit Poi completely; back up old plugin and independent data directory. Replace plugin folder only, verify 0.1.0-beta.4. Enter port; current settings, count, history start and schedule should persist; old snapshots must remain readable. Do not use an old writer in this directory after upgrading.
2. Open quests and claim a normal daily task (no need to spend rare resources). A claim must increment the Task history count once before any manual sync. If no count, note the safe error code and quest ID/name, no raw network payload or tokens.
3. Claim a second different quest, ideally one with a reward selection already planned by the player. Only choose as usual; do not do a rare quest merely for testing. Check history increments and actual reward ID/count and selection (stars may be null if API not explicit).
4. Export JSON/ZIP and sync; verify the 1.1.0 pointer, seventh dataset digest, combined JSON equality, history records and preserved older snapshots. For B4/B5 only, the experimental import workflow was superseded in B6. No import test is required in B6.
5. Restart; history remains. Trigger immediate cleanup and check latest history and independent sync target preserved. Check the next automatic countdown and ordinary saves. If supported, switch between two test accounts and verify isolation. No need to repeat every Beta.3 test.
6. If history count doesn't change or fields differ from UI, report the safe error code and expected reward name/count/stars (no raw traffic). Automatic tests use synthetic API payloads; current actual Poi formats and all reward types remain unverified. Do not publish before user acceptance.

### Beta.6 final simplified task history acceptance

- B4 real daily claim and JSON/ZIP/Drive manifests verified. B5 task-info export matches the current quest list, not claims; clipboard access failed on the real host. Beta.6 removes the import entry points. Do not test retired import workflows.
- Upgrade B5 → B6, preserving the plugin data root. Verify no import menu, no clipboard-related error, previous claims and settings remain. If old imported evidence exists it is separately labeled, never claimed.
- Claim a normal task, verify count increments and survives restart, sync and check the latest 1.1.0 snapshot and separate claim history. Real choice reward remains untested; validate when a planned selection occurs, not at unnecessary resource cost.
- If the prior one-time upgrade save/sync error recurs, record its safe error code and phase before retrying.
