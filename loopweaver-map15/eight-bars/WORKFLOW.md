# 操作证据和任务路径

XY StudioTools 的[官方工作流](https://xystudiotools.com/pages/about-song-sketch)列出 Session 素材、编排模板、分配校正、按段选 Scene、放入 Arrangement 后听、编辑与更新。[教程目录](https://xystudiotools.com/pages/support-tutorials)中链接的[公开手册](https://docs.google.com/document/d/1jWBr3WBEfDbjCDgxxHAr_DhxRPnzVSnqlzjNhGeaMyA/edit?usp=sharing)标题为 2.0.0 and later，标注 2023-04-05 更新。核对的是产品页和手册文字，未运行竞品或观看视频。

- Track Part Type 与 Reassigning tracks 区分自动匹配和人工改派。Multiple Scenes 说明默认第一场景，并可为某段换用其他场景。Section Length 可以逐段调整。无固定 64 小节要求。
- Placing on the Arrangement View 提醒先检查编排为空，To Arr 从第一小节放置。官网将放置和听回安排在同一工作流环节。这需要真实宿主写入，不能用静态表格声称已听到成品，也不能据此认定会自动开播。
- LoopWeaver 只借鉴任务。独立代码、合成输入、自编声部掩码和活动量规则遵循本仓 MIT 许可。未复制竞品资产、模板、代码或用户音频。

## 先按任务判定操作是否足够

1. 单 Scene。载入八小节结构。选择一种结构后才展示整曲。核对原片段、留白、轨道进出、能量与边界，可延长任一段并撤销。
2. 角色错配。模板先按明确角色映射到声部，轻量声部优先渐入。用户能改派一轨并查看变化。不可自动猜 kick、bass。改派导致缺失支点时拒绝该次操作，保留草稿、焦点及撤销历史。
3. 多 Scene。选择同一组轨道的第二套八小节，在任一段的参与格逐轨换源。其他格、留白和段长保持不动。按轨道代号核实，错版本、缺轨、时基不同则整次弃权。

本轮仅实现上述离线任务。所有段长为八小节的整数倍，每个参与格独立选择来源。源角色为显式输入，自动分配仅指映射到结构位置。真实 Session 读取、缺轨场景混配、任意小节剪裁、自动化包络、落副本、播放与回写都不在此次范围。下一关须先获独立许可，仅在空白或克隆 Set 验证目标范围、重读版本和撤销，再由用户试听，原工程始终禁写。
