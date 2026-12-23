# Groove Context Observer 04 / Groove 上下文观测器 04

[English](README.md) · 简体中文 · [繁體中文](README.md#繁體中文)

面向诊断传入音符、上下文和通知消息顺序并检查原始字典快照的 Max for Live 开发者与审阅者。

这个自行编写的 Max v8 旁路观测器记录传入音符、上下文和通知消息的接收顺序。它会复制观测到的字典文本，并报告溢出或解析错误以供诊断审阅。第四个入口上的明确控件负责快照与清空缓冲区。观测器发布观测数据和状态。

使用 Node 24 运行观测器测试。通过的运行会报告 `pass 10`、`fail 0`，退出码为 0。

```text
node --test test/probe.test.cjs
```

全部 10 项观测器测试在使用合成 Dict 实现的 Node 24 虚拟机中通过。研究用设备的 patch 与 AMXD 源自已安装的官方 Max MIDI Generator 模板，保留在各自原项目中。本源代码预览是独立编写的观测器及其测试。真实 Max／Live 的上下文时序、字典内容与宿主周期行为仍待验证。[MIT 许可证](LICENSE.txt)

© 2026 坏DJ
