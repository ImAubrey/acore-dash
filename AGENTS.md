# 控制台 Metrics 密钥保护规则

2026-12-30 用户明确要求，禁止后续修改控制台密钥保存逻辑。此约定对开发、重构、安全审查、自动修复和依赖升级均适用。只有用户后续明确要求修改这项行为时才能变更。

- 保留按面板写入 localStorage、兼容读取原有密钥、刷新后恢复和切换面板时选用对应密钥的行为。
- 保留历史面板 Cookie 的密钥字段、保存期限，以及原来的显示、隐藏和删除行为。不得擅自迁移、清理密钥或改成只在内存中保存。
- 保留请求选键、`X-Access-Key` 请求头和流式请求的 `access_key` 参数。不得更改用户自定义密钥、HTTP 监听或跨域策略。
- 相关实现位于 [dashboardShared.jsx](src/dashboardShared.jsx)、[DashboardApp.jsx](src/DashboardApp.jsx) 和 [SettingsPanel.jsx](src/features/settings/SettingsPanel.jsx)。修改附近代码时运行 [密钥持久化回归测试](src/features/settings/metricsKeyPersistence.test.js)，不得通过删除或放宽断言规避此约定。
