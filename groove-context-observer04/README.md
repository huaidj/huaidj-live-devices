# Groove Context Observer 04 / Groove 上下文觀測器 04

English · [简体中文](README.zh-CN.md) · [繁體中文](#繁體中文)

## English

For Max for Live developers and reviewers diagnosing the order of incoming notes, context and notification messages and inspecting raw dictionary snapshots.

This authored Max v8 sidecar records the order of incoming notes, context, and notification messages. It snapshots observed dictionary text and reports overflow or parse errors for diagnostic review. Explicit controls on the fourth inlet handle snapshots and buffer clearing. The observer publishes observation data and status.

Run the sidecar tests with Node 24. A passing run reports `pass 10`, `fail 0` and exit code 0.

```text
node --test test/probe.test.cjs
```

All 10 sidecar tests passed in a Node 24 VM with a synthetic Dict implementation. The research device's patch and AMXD were derived from the installed official Max MIDI Generator template and stay with their original project. This source preview is the independently authored observer and its tests. Real Max/Live context timing, dictionary contents, and host cycle behavior remain unverified. [MIT license](LICENSE.txt)

## 繁體中文

供診斷傳入音符、上下文與通知訊息次序並檢視原始字典快照的 Max for Live 開發者及審閱者使用。

這個自製 Max v8 觀測器記錄音符、上下文和通知訊息的接收次序。它複製觀測到的字典文字並回報溢位或解析錯誤，供診斷使用。第四輸入口接受明確的快照和清除命令，輸出觀測資料及狀態。

以 Node 24 執行旁路測試。通過時會報告 `pass 10`、`fail 0`，結束碼為 0。

```text
node --test test/probe.test.cjs
```

上方指令在 Node 24 的 VM 以合成 Dict 驅動，通過 10 項觀測器測試。原研究裝置的 patch 與 AMXD 源自安裝的官方 Max MIDI Generator 模板，保留於原專案。本預覽包含自製觀測器及測試。實機 Max／Live 的時序、字典內容與宿主週期仍待驗證。[MIT 授權](LICENSE.txt)

© 2026 坏DJ
