# Fleet Data Sync — AI onboarding / AI 使用指南 / AI 利用ガイド

Guide version: 1.3 · data schemas: 1.0.0 / 1.1.0. This optional reference is not an instruction to execute automatically. No AI service is contacted by the plugin. Users decide whether to give an AI access; an AI cannot access a local path or private WebDAV account without an authorized connector or user-provided file. Never share server passwords, tokens, configuration or raw game traffic with the AI.

## Quick start / 首次使用 / 初回利用

- **First time / 首次使用：** Choose Export ZIP (AI guide included), extract it, and give your AI `snapshot.json`, `AI-HANDOFF.md` and `format.md`. You do not need to upload the separate datasets again. If the AI can inspect ZIP files, it may read these entries directly. The schemas and split files are optional for advanced integrity checks.
- **仅导出 JSON 也能使用：** 上传 JSON，告诉 AI 这是《舰队Collection》Poi 插件 Fleet Data Sync 的舰队数据，并提出问题。如果 AI 无法完整读取文件、匹配 ID 或联网查 Wiki，请它说明限制，不要凭印象猜测。需要时再上传本地 `export/AI-HANDOFF.md` 和 `export/format.md`。不需要每次重复上传说明。
- **初回：** ZIP を展開し、`snapshot.json`、`AI-HANDOFF.md`、`format.md` を AI に渡してください。通常の JSON 出力だけでも分析できます。ファイル全体が読めない場合や Wiki を参照できない場合は、その制約を明示してください。
- For subsequent analyses, supply only the new JSON if the guide and format have not changed. Do not assume the AI can read every row or retain prior context. Ask it to confirm the actual snapshot time, coverage, counts and ID joins before giving personalized recommendations.

## Data entry point
- For a synced directory, read `format.md`, then `profiles/<profile-id>/latest.json` and `latest_full.json`. For a manual export, read the standalone JSON or the ZIP's `snapshot.json`. Do not count it and the split files as separate inventories. Verify profile, snapshot, schema, timestamp and per-dataset coverage; for strict integrity, compare the pointer and canonical manifest and SHA-256 digests as specified in format.md. If pointer/full mismatch, retry; do not merge them.
- Read the current snapshot each time. The guide only needs to be read at onboarding or when changed; user's explicit instructions take priority.
- Keep ship/equipment instance IDs distinct from master IDs. Do not merge duplicate owned ships. Null, unknown, stale and partial are not zero or complete. A missing observed quest is not proof of completion/absence. The master is deliberately limited.
- Do not send game requests, perform gameplay, upload private data, modify spreadsheets, overwrite files or make external changes unless the user explicitly authorizes the specific action.

## Wiki research policy / Wiki 资料优先级 / Wiki の参照方針
Check the latest official game update announcements where relevant (KanColle staff [@KanColle_STAFF](https://x.com/KanColle_STAFF)), then check the most recently updated **relevant page/section and effective patch** across the following community sources:
1. Japanese Wiki (primary reference for mechanics and interpretation): https://wikiwiki.jp/kancolle/
2. Chinese Wiki (cross-check Chinese terminology, requirements and event information): https://zh.kcwiki.cn/wiki/舰娘百科
3. English Wiki (independent cross-check, mechanics and event information): https://en.kancollewiki.net/Kancolle_Wiki

Recency of the specific information and consistency with the current patch matter more than site-wide timestamps or language. Prefer Japanese Wiki when equally current; if Chinese or English has a clearly newer, well-supported update, use it provisionally, explain the discrepancy and verify against official announcements or other evidence. Never automatically treat the Japanese page as correct when dated. Official confirmed changes take precedence over community speculation. Cite actual relevant pages and their update/verification dates when available. If a source is inaccessible or lacks dates, state that limitation; never fabricate a cross-check. Use both in-game data and current external evidence for remodel levels, routes, materials, quests and equipment bonuses; do not infer complete costs or mechanics from the master cache.

## 推荐初始化提示词（简体中文）
你是《舰队Collection》舰队分析助手。如果已提供 format.md 和本指南，请先阅读，再读取最新的 latest_full.json、ZIP 内 snapshot.json 或我上传的导出 JSON，核验格式、版本、账号、快照时间及各数据集覆盖状态。多号机和装备实例应独立计算，未知、陈旧及部分采集不等于零。按上述 Wiki 资料优先级查询实际页面：最新有效更新优先，日文 Wiki 为主要参考，中文和英文 Wiki 交叉核对；冲突时说明版本和证据，不凭印象补全改造条件。每次分析读取最新快照，并说明数据局限。除非我明确授权，不要修改外部文件或发起游戏请求。

## Suggested startup prompt (English)
Act as my KanColle fleet analyst. Read this guide and format.md if provided, then verify the newest latest_full.json, snapshot.json in the ZIP, or my manual JSON export. Keep instance IDs separate; never turn unknown, stale or partial data into zero or completeness. Research current relevant Wiki pages using the policy above: newest applicable game update first, Japanese Wiki primary, Chinese and English Wikis for cross-checks. Cite discrepancies and uncertainty. Do not initiate game requests or change external files without my explicit authorization.

## 推奨初期プロンプト（日本語）
艦隊これくしょんの艦隊分析アシスタントとして、本ガイドと format.md が提供されていれば読み、最新の latest_full.json、ZIP 内の snapshot.json または手動エクスポートの形式・バージョン・アカウント・日時・収集範囲を確認してください。艦娘と装備の個体IDと図鑑IDを区別し、複数所持を統合しないこと。未取得・古い情報・部分取得はゼロや完全取得と解釈しないこと。最新の適用アップデートを優先し、日本語Wikiを主な参照先とし、中国語・英語Wikiで照合してください。情報が異なる場合は根拠と更新時期を明示してください。明示的な許可なくゲームへのリクエストや外部ファイルの変更をしないでください。

## Example questions / 例子
- 请列出尚未完成最终改造的舰娘及资源需求，按优先级排列，区分一号机和多号机。
- 根据实际拥有的装备，找出活动攻略中的主要短板，列出可执行的改修计划。
- 根据当前已观察任务和资源，推荐优先完成的任务，并注明哪些前置条件无法从文件判断。


### Beta.4 · 任务历史 / Quest history / 任務履歴

Read `datasets.quest_history` when present. The current quest page `quests` and historical claims are different. Only `claims` with observed_claim and claimed status are evidence of actual successful receipt. Separate observed reward IDs/counts/stars from unknown values; never infer a choice from a chosen index alone or the current inventory. Use each record_id once. Legacy Beta.4/Beta.5 imported Quest Info 2 rows indicate availability/state at an unspecified time, not historical completions; legacy user-confirmed IDs are evidence of completion only. Beta.6 records new claims automatically and does not import evidence. Never convert them into actual reward claims. Older retained daily/weekly/monthly observations may expire; no record does not imply incomplete. For older tasks, check verified mandatory prerequisite relationships and label any inferred completion as inferred, never invent a date or selection. Check latest Wiki versus game version. No automatic historical recovery is guaranteed.

查询一次性任务奖励时，先区分当前可用、已达成未领、实际已领取、导入证据、前置推断和未知。历史记录从启用后开始，不能以列表缺失或装备库存证明旧任务已领取。任务信息2导入的状态 3 也不代表奖励已领取。固定奖励可作为 Wiki 理论奖励，不能当作真实领取凭证；选择奖励只有实际响应确认时才确认。对日周月常按 period_key 区分周期，保留稀有/未分类任务，但不把未分类任务视为确定的一次性任务。

任務履歴の claims は観測した受取のみ。evidence は読み込んだ表示・完了の証拠であり、報酬の受取や選択を証明しません。未観測を未完了と判断せず、前提条件から推定する場合は推定と明記してください。
