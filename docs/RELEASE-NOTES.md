# Fleet Data Sync · 0.1.0-beta.6 (public preview / pre-release)

## 简体中文
舰队数据同步助手：自动从 Poi 只读采集舰娘、装备、舰队、资源、任务，保存本地或同步至独立网盘目录。自动记录任务实际领取及响应中明确的奖励。Beta.6 移除重复的任务信息2导入和剪贴板读取，不依赖任何其他插件；旧版证据独立保留。旧任务不能保证补齐，选择奖励只有实际观察到时才确认。

**安装**：完全退出 Poi，备份旧插件目录（不要删除独立数据目录），将解压后的整个插件文件夹替换到 plugins/node_modules；重新启用并确认 0.1.0-beta.6。新快照为格式 1.1.0，仍可读旧数据。不要用旧版在同一数据目录继续写。

**AI 场景**：舰娘改造材料缺口、任务补齐材料、活动前每周装备改修规划。插件只采集并同步，AI 根据授权数据与 Wiki 分析，不自动游戏操作。

**状态**：公开预发布测试版，Beta.6 最终实机回归尚待确认；不通过 Poi 插件目录或 npm 分发。日常领取及 Google Drive 已验证；选择奖励、macOS/Linux Poi、真实 WebDAV 仍待验证。反馈只需版本、错误代码及脱敏结果，不提供游戏报文、帐号凭据或完整私人舰队导出。

## English
Fleet Data Sync is a read-only, local-first poi plugin. Automatically records observed quest claims and rewards. Beta.6 removes redundant manual imports and clipboard access; legacy evidence remains readable. No other plugin is required. It does not reconstruct all old completions or reward choices. Fully exit poi, replace the plugin folder, preserve independent data/settings, and restart. New snapshots use schema 1.1.0; legacy 1.0.0 remains readable. Do not downgrade into the same data root.

Use exported/synced data with an authorized AI to plan remodels, quest rewards and improvements. No AI API, automatic upload to an AI, or gameplay automation. This is a public preview, not a Poi catalog or npm release; final Beta.6 host regression, selection rewards, macOS/Linux Poi and real WebDAV validation are pending. See README and TESTING.

Maintainer: Songshu100 (https://github.com/Songshu100)

Historical quest prerequisite inference is planned, not included in this build. No third-party quest database is bundled. / 历史任务前置关系推断尚待开发，本版未内置第三方任务数据库。
