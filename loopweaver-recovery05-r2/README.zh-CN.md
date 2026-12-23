# LoopWeaver Recovery05 R2 源代码预览

[English](README.md) · 简体中文 · [繁體中文](README.md#繁體中文)

面向需要核查 LoopWeaver Recovery05 R2 如何在已召回状态等待明确 Read 期间保护新输入编排与音源设置的审阅者。

Recovery05 R2 在已召回状态等待明确执行 Read 时，保护新输入的编排或音源设置。显示偏好仍可调整。十一个 JavaScript 模块与 Recovery05 R2 冻结源代码一致。公开测试框架使用模拟的 Live API 对象及合成的测试数据路径。

使用 Node 24 运行离线检查。通过的运行会报告 `pass 17`、`fail 0`，退出码为 0。

```text
node --test recall-option.tests.cjs
```

本导出中全部 17 项测试使用 Node 24 与已检入的源代码通过。较早的原生回执到达已加载的 Read/Preview 检查点，Build 结果仍未知。原生还原、自动化交互、保存/重开与试听仍待验证。

原始源代码许可证及内嵌的 Raveform 统计摘要署名按上一批包的通知所述适用。[许可证](LICENSE.txt) · [第三方声明](THIRD_PARTY_NOTICES.md)

© 2026 坏DJ
