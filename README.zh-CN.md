# HuaiDJ Live 设备源代码预览

[English](README.md) · 简体中文 · [繁體中文](README.zh-TW.md)

面向希望检查五个 HuaiDJ Live 设备候选的源代码或设计资料，并在决定构建或进行宿主测试前重跑离线检查的 Ableton Live 与 Max for Live 开发者及审阅者。

**状态：这些是源代码与设计预览，不是已打包的设备。** 本仓库没有发行版、安装程序、`.amxd` 或 `.adg` 文件、音频或 Live Set。这里只重跑了下列离线检查；宿主验收状态仍以 [`SOURCE_MANIFEST.json`](SOURCE_MANIFEST.json) 的记录为准。

```mermaid
flowchart LR
    LWM["LoopWeaver Map15<br/>8 个 JS 模块 + 转场模块"] -->|"node --test"| O1["23 / 23 通过<br/>宿主：OPEN"]
    LWR["LoopWeaver Recovery05 R2<br/>11 个 JS 模块"] -->|"node --test"| O2["17 / 17 通过<br/>宿主：HISTORICAL_READ_<br/>PREVIEW_PASS_<br/>BUILD_UNKNOWN"]
    TM["Tidal Motion v0.3<br/>Max patch + 4 个 JS 模块"] -->|"node --test"| O3["96 / 96 通过<br/>宿主：NOT_RUN"]
    GCO["Groove Context Observer 04<br/>Max v8 观测器"] -->|"node --test"| O4["10 / 10 通过<br/>宿主：NOT_RUN"]
    LOW["LOW v0.4 Receiver 1<br/>设计契约"] -->|"python validate_recipe.py"| O5["静态配方：PASS<br/>宿主：NOT_RUN"]
```

## 预览内容

| 预览 | 包含内容 | 离线检查 | 宿主验收 |
| --- | --- | --- | --- |
| [LoopWeaver Map15](loopweaver-map15) | LoopWeaver 0.5.0 Map15 源代码：八个主要 JavaScript 模块及转场模块 | 23 项 Node 测试 | `OPEN` |
| [LoopWeaver Recovery05 R2](loopweaver-recovery05-r2) | LoopWeaver Recovery05 R2 源代码：十一个 JavaScript 模块及模拟 Live API 的测试框架 | 17 项 Node 测试 | `HISTORICAL_READ_PREVIEW_PASS_BUILD_UNKNOWN` |
| [Tidal Motion v0.3](tidal-motion-v03) | Max patch 源代码候选及其四个 JavaScript 依赖项 | 96 项 Node 测试 | `NOT_RUN` |
| [Groove Context Observer 04](groove-context-observer04) | Max v8 旁路观测器及其合成 Dict 测试 | 10 项 Node 测试 | `NOT_RUN` |
| [LOW v0.4 Receiver 1](low-v04-receiver1) | Receiver 1 Stereo A Help1 设计数据、16 小节演奏谱、合成干声诊断标记及静态配方检查器 | 静态配方检查 | `NOT_RUN` |

每个预览目录的 README 都记录了来源、许可证范围、可运行的检查与宿主验收状态。已打包的 Live 设备、私人工程与录音保留在各自原项目中。[`SOURCE_MANIFEST.json`](SOURCE_MANIFEST.json) 记录各预览的离线检查数量、宿主验收，以及除自身之外每个受跟踪文件的 SHA-256 与字节数。

## 运行离线检查

运行要求：四套 JavaScript 测试需要 **Node 24**；静态配方检查需要 **Python 3**，且只使用标准库。无需安装依赖，也不需要 `npm install`。各项检查都不使用网络、Live、Max、DAW 或音频硬件。请在仓库根目录运行以下命令：

```sh
cd loopweaver-map15
node --test tests/reference-duration-fit.test.cjs tests/reference-activity.test.cjs tests/workflow.test.cjs
cd ../loopweaver-recovery05-r2
node --test recall-option.tests.cjs
cd ../tidal-motion-v03
node --test tests/tidal_motion_core.test.js tests/max_host_tidal.test.js tests/binding_guard.test.js tests/v03_patch_contract.test.js
cd ../groove-context-observer04
node --test test/probe.test.cjs
cd ../low-v04-receiver1
python validate_recipe.py
```

首次成功的可观察结果：每条 Node 命令都会以 `tests`／`pass`／`fail` 摘要结束，按上述顺序分别为 `pass 23`、`pass 17`、`pass 96`、`pass 10`，并显示 `fail 0` 和退出码 0。`python validate_recipe.py` 会输出包含 `"offline_contract": "PASS"` 的 JSON，同时列出 `active_macros: 8`、`scenes: 3`、`parallel_branches: ["SUB", "BODY", "GHOST"]`、`leaf_mappings: 18` 与 `proxy_mappings: 7`，退出码为 0。

2026-12-23 在 Windows 上使用 Node v24.18.0 与 Python 3.11.15 重跑：五条命令均以 0 退出，结果与原记录一致（23、17、96、10 项测试通过；静态配方 PASS）。

## 状态与限制

- **LoopWeaver Map15 — `OPEN`。** 原生保存/重开、宿主行为、试听与设备分发仍待验证。更早的 Map14 实机证据属于 Map14。
- **LoopWeaver Recovery05 R2 — `HISTORICAL_READ_PREVIEW_PASS_BUILD_UNKNOWN`。** 较早的原生回执到达了已加载的 Read/Preview 检查点，Build 结果仍未知。原生还原、自动化交互、保存/重开与试听仍待验证。
- **Tidal Motion v0.3 — `NOT_RUN`。** 原生编译、设备打包、Live 宏映射、音频行为与工程还原仍待验证。清单还记录了其冻结源代码的 `FrozenHashesMatched: 13`。
- **Groove Context Observer 04 — `NOT_RUN`。** 真实 Max/Live 的上下文时序、字典内容与宿主周期行为仍待验证。
- **LOW v0.4 Receiver 1 — `NOT_RUN`。** Live 加载、自动化与物理单位、DSP、试听与保存/重开仍待验证。其 `StaticRecipe: PASS` 只验证设计契约，不是宿主或音频结果。

本仓库不声称任何预览具备已打包设备、Live 加载、音频输出、DAW 工程或真实设备验收。检查不会安装任何内容，也不会改动 Live Set；删除本地克隆即可移除预览。

## 这些预览适合做什么

- **源代码审阅**——在进行任何宿主工作前，先阅读候选模块或设计数据及其记录的限制。
- **变更核对**——重跑离线检查，并将文件与 [`SOURCE_MANIFEST.json`](SOURCE_MANIFEST.json) 比对。
- **宿主测试准备**——从各预览仍待验证的事项出发。Map15 的宿主集成需要兼容的 Max for Live 容器以及另行配置的参考配套程序。只有 Tidal Motion 包含 Max patch 源代码候选；其他目录提供模块或设计数据，其原生设备打包保留在原项目中。

## 许可证与署名

本仓库没有统一的根许可证文件，各目录的条款如下：

- **LoopWeaver Map15 与 LoopWeaver Recovery05 R2**——代码采用 [Map15 MIT 许可证](loopweaver-map15/LICENSE.txt)与 [Recovery05 R2 MIT 许可证](loopweaver-recovery05-r2/LICENSE.txt)。内嵌的 Raveform 标注及派生统计元数据采用 CC BY 4.0；见[第三方声明](loopweaver-map15/THIRD_PARTY_NOTICES.md)（[Recovery05 R2 同名声明](loopweaver-recovery05-r2/THIRD_PARTY_NOTICES.md)）。LoopWeaver 许可证只覆盖该独立实现；LOOP2TRACK 与 NA7AN 名称、第三方设备及参考视频不包含在内，也不随本包重新许可。
- **Tidal Motion v0.3、Groove Context Observer 04 与 LOW v0.4 Receiver 1**——各目录分别采用 MIT 许可证：[Tidal Motion](tidal-motion-v03/LICENSE.txt)、[Groove Context Observer](groove-context-observer04/LICENSE.txt)、[LOW](low-v04-receiver1/LICENSE.txt)。

Raveform 署名：Taejun Kim、Jongsoo Kim、Hyungyu Kim、Juhan Nam（2026），*Raveform: A Dataset of Metrical and Functional Structure Annotations for EDM Tracks in DJ Mixes*，DOI：[10.5334/tismir.288](https://doi.org/10.5334/tismir.288)，CC BY 4.0；固定版本 `f0fbae800603608c7d7a4f860524888313f92395`。原始 `segments.json` 未被改写；派生统计方法见第三方声明。

Groove Context Observer 预览包含独立编写的观测器及其测试；研究设备的 patch 与 AMXD 源自已安装的官方 Max MIDI Generator 模板，保留在原项目中。Tidal Motion 预览中的自编文件采用 MIT 许可证。

## 帮助与贡献

请在 [huaidj/huaidj-live-devices 的 Issues](https://github.com/huaidj/huaidj-live-devices/issues) 提交问题，并附上预览目录、审阅的提交或文件、Node 或 Python 版本，以及准确的命令与输出。请使用合成数据，并移除私人路径、工程、音频与日志。欢迎文档修正与离线测试改进；请勿包含私人工程或不可再分发的第三方素材。

© 2026 坏DJ
