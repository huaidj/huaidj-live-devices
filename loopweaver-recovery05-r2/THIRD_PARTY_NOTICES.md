# 第三方数据署名

本包包含 Raveform 公开结构标注及本次独立计算的统计结果；数据部分按 CC BY 4.0 使用，代码部分另见 MIT LICENSE.txt。

作者：Taejun Kim、Jongsoo Kim、Hyungyu Kim、Juhan Nam（2026）。Raveform: A Dataset of Metrical and Functional Structure Annotations for EDM Tracks in DJ Mixes。DOI：https://doi.org/10.5334/tismir.288 。

官方项目：https://mir-aidj.github.io/raveform/ 。官方数据集：https://huggingface.co/datasets/taejunkim/raveform 。许可：https://creativecommons.org/licenses/by/4.0/ 。固定版本 f0fbae800603608c7d7a4f860524888313f92395 。原标注 SHA-256：ab7d0b2d0dd74c645794ca9c085f30b5de42202bdc544069b035e05d97237708。

原始 segments.json 未改写。派生统计做了明确标签归一、连续相同功能合并、BPM 分段积分、时长子集选择及 8 小节量化。全部方法与变化见 source/work/raveform-research/README.md、stats.json 和脚本。未包含音乐、模型或原版付费设备。
