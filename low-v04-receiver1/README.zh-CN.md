# LOW v0.4 Receiver 1 设计预览

[English](README.md) · 简体中文 · [繁體中文](README.md#繁體中文)

面向审阅 LOW Receiver 1 Stereo A Help1 机架设计的音色设计者与审阅者：宏映射、快照、信号拓扑和 16 小节演奏谱。

这份设计源对应 Receiver 1 Stereo A Help1 候选。它记录了八个外层宏、18 个叶节点目标和七条代理映射、ANCHOR／TALK／ANSWER 快照，以及带有并行 SUB、BODY、GHOST 分支的 MAIN 信号路径。设计还包含 16 小节演奏谱，以及一份合成干声诊断信号的标注元数据。

使用 Python 3 运行静态检查（仅用标准库）。通过时会输出含 `"offline_contract": "PASS"` 的 JSON，退出码为 0。

```text
python validate_recipe.py
```

静态检查核对控件顺序、原始宏值范围、快照写入范围、分支结构以及诊断数据规格。原接收器包已有离线验证。原始 ADG 变体与序列化设备状态保留在该接收器包中。Live 加载、自动化与物理单位、DSP、试听以及保存/重开仍待验证。[MIT 许可证](LICENSE.txt)

© 2026 坏DJ
