# 舰队数据同步助手（Fleet Data Sync）

[English](README.md) · [下载安装](https://github.com/Songshu100/poi-plugin-fleet-data-sync/releases)

一款免费开源的 Poi 插件，自动采集舰队数据，方便搭配 ChatGPT、DeepSeek 等 AI 进行舰娘改造、装备改修、任务规划和活动备战分析。插件仅读取游戏数据，不涉及自动游戏操作。

## 主要功能

- 采集舰娘、装备、舰队、资源、道具、已观察到的任务及奖励领取记录。
- 导出 JSON 或 ZIP，ZIP 附带 AI 使用指引和数据格式说明。
- 定时保存本地快照，支持同步目录和 WebDAV。
- 自定义同步间隔、自动循环清理历史快照。
- 支持简体中文、繁体中文、英文、日文。

## 安装与更新

1. 在 Releases 下载插件 ZIP，完全退出 Poi。
2. 解压后，将 `poi-plugin-fleet-data-sync` 文件夹复制到 Poi 用户数据目录的 `plugins/node_modules/`（Windows 通常为 `%APPDATA%\poi\plugins\node_modules`）。
3. 重启 Poi，在设置中启用插件。进入母港并打开道具、任务页面，等待数据采集。

更新时替换旧插件文件夹，保留独立的舰队数据目录，无需额外安装依赖。

## 如何配合 AI 使用

- **手动导出**：将 JSON 文件交给 AI，或导出 ZIP 后提供其中的 `snapshot.json`、`AI-HANDOFF.md` 和 `format.md`。
- **自动同步**：将同步目标选为网盘文件夹（如 Google Drive、OneDrive）或 NAS，让已获授权的 AI 读取其中对应账号的 `latest_full.json`。

例如，可以问 AI：「结合最新 Wiki，看看我还有哪些舰娘没改造完成、缺多少材料、哪些任务值得做，以及下次活动前该怎么改修装备。」

## 同步模式

- **仅本地**：在本机保存数据。
- **同步目录**：写入指定文件夹，网盘上传由用户自己的客户端完成。
- **WebDAV（实验性）**：支持向兼容的 HTTPS WebDAV 服务同步，实际服务兼容性仍需验证。

## 注意事项

- 当前为 Beta.6 公开测试版，开发期间已在 Windows / Poi 12 测试；macOS、Linux 的 Poi 环境、实际 WebDAV 服务及选择奖励仍需进一步验证。
- 任务采集范围有限，历史奖励仅记录插件运行期间实际观察到的领取行为，不等于完整历史。
- 舰队数据属于私人信息，请勿公开未脱敏的导出文件。插件不主动连接 AI，不收集游戏凭据或原始通信，不进行遥测。
- 安装及降级前建议备份数据，旧版本可能无法读取新版快照。

## 更多信息

[AI 指引](docs/AI-HANDOFF.md) · [数据格式](docs/FORMAT.md) · [架构](docs/ARCHITECTURE.md) · [测试](docs/TESTING.md) · [更新日志](CHANGELOG.md) · [安全说明](SECURITY.md)

欢迎通过 GitHub Issues 反馈问题。基于任务前置关系推断历史任务的功能正在规划中，本版尚未提供。

MIT 开源协议 · 作者：[Songshu100](https://github.com/Songshu100) · 非官方社区项目。
