# LoopWeaver Map15 源代码预览

[English](README.md) · 简体中文 · [繁體中文](README.md#繁體中文)

面向审阅 LoopWeaver Map15 编排规划器与参考指南的 Live 编排者和 Max for Live 开发者。

Map15 将最后一次套用的参考编排指南与编排顺序、删除状态分开保存。八个主要 JavaScript 模块及转场模块与冻结的 Map15 契约的 SHA-256 一致。本快照来自 LoopWeaver 0.5.0 Map15 独立候选，沿用现有 LoopWeaver 许可证与 Raveform 署名。

使用 Node 24 运行随附的合成测试。通过的运行会报告 `pass 23`、`fail 0`，退出码为 0。

```text
node --test tests/reference-duration-fit.test.cjs tests/reference-activity.test.cjs tests/workflow.test.cjs
```

本导出中全部 23 项测试通过，涵盖时长目标拟合、活动摘要及模拟工作流行为。较早的 Map14 实机证据属于 Map14。Map15 的实机存盘重开、宿主行为、试听及设备分发仍待验证。宿主集成需要兼容的 Max for Live 容器以及另行配置的参考配套程序。

内嵌的 Raveform 统计摘要保留其 CC BY 4.0 署名。项目源代码沿用原有 MIT 许可证。[许可证](LICENSE.txt) · [第三方声明](THIRD_PARTY_NOTICES.md)

© 2026 坏DJ
