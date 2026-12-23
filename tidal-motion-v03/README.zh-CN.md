# Tidal Motion v0.3 源代码预览

[English](README.md) · 简体中文 · [繁體中文](README.md#繁體中文)

面向评估 Tidal Motion 随拍点运作的 Breath 与 Tide 控制候选及其传输到目标路径的 Max for Live 开发者与审阅者。

这份 Max patch 及其四个 JavaScript 依赖项构成 Masher v0.3 延续阶段的 Tidal Motion 源代码候选。控制器提供随拍点运作、彼此独立的 Breath 与 Tide 深度，周期可选 2／4 小节与 8／16 小节。初始深度为零，目标绑定初始为断开状态。

patch 及其本地脚本副本位于 `devices/`，`src/` 下的副本用于源代码审阅和测试。

源代码候选中的控制路径：

```mermaid
flowchart LR
    T["Live 传输状态<br/>current_song_time · is_playing · loop"] --> H["max_motion_host.js（tidal）<br/>Task 每 50 ms 轮询"]
    U["live.dial 控件<br/>breathDepth · tideDepth · center<br/>shortBars · longBars"] --> H
    H -->|"tick(frame)"| C["TidalMotionCore<br/>Breath + Tide"]
    C -->|"breathDb · tideHz"| H
    G["BindingGuard<br/>占用声明 · 安全范围"] -.-> H
    H -->|"原始值 + 目标 id"| R["live.remote~ ×8<br/>Tidal 绑定 slot 0 与 1"]
    R --> B["绑定目标 0<br/>校准后的增益（Breath）"]
    R --> F["绑定目标 1<br/>校准后的频率（Tide）"]
    I["loadmess id 0<br/>输出初始断开"] -.-> R
```

目标参数取自所选的 Live 参数并需要校准 JSON；两路输出初始均为断开状态，须明确执行 Enable OWN。此图描述本预览中实现的控制路径，不代表实机验收。

使用 Node 24 运行离线检查。通过的运行会报告 `pass 96`、`fail 0`，退出码为 0。

```text
node --test tests/tidal_motion_core.test.js tests/max_host_tidal.test.js tests/binding_guard.test.js tests/v03_patch_contract.test.js
```

全部 96 项 Node 24 测试使用结构检查与模拟 Max 宿主通过。原生编译、设备打包、Live 宏映射、音频行为与工程还原仍待验证。本预览中自行编写的文件采用 [MIT 许可证](LICENSE.txt)。

© 2026 坏DJ
