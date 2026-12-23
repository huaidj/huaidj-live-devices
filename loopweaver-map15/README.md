# LoopWeaver Map15 source preview

English · [简体中文](README.zh-CN.md) · [繁體中文](#繁體中文)

## English

For Live set builders and Max for Live developers reviewing LoopWeaver's Map15 arrangement planner and reference guide.

Map15 keeps the last applied arrangement reference guide separate from the arrangement ordering and deletion state. The eight primary JavaScript modules and the transition module match the frozen Map15 contract by SHA-256. This snapshot comes from LoopWeaver's independent 0.5.0 Map15 candidate and uses the existing LoopWeaver license and Raveform attribution.

Run the included synthetic tests with Node 24. A passing run reports `pass 23`, `fail 0` and exit code 0.

```text
node --test tests/reference-duration-fit.test.cjs tests/reference-activity.test.cjs tests/workflow.test.cjs
```

All 23 tests passed in this export. They cover duration targeting, activity summaries, and simulated workflow behavior. Earlier Map14 Live evidence belongs to Map14. Map15's native save/reopen, host behavior, listening, and device distribution remain open. Host integration requires a compatible Max for Live container and any separately configured reference companion.

The embedded Raveform summary prior retains its CC BY 4.0 attribution. The project source retains its original MIT license. [License](LICENSE.txt) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## 繁體中文

供檢視 LoopWeaver Map15 編排規劃與參考指南的 Live 編排者及 Max for Live 開發者使用。

Map15 將最後一次套用的參考編排指南與編排順序、刪除狀態分開保存。八個主要 JavaScript 模組及轉場模組與凍結的 Map15 契約雜湊一致。本快照來自 LoopWeaver 0.5.0 Map15 獨立候選，沿用原有授權與 Raveform 署名。

以 Node 24 執行上方測試。通過時會報告 `pass 23`、`fail 0`，結束碼為 0。

```text
node --test tests/reference-duration-fit.test.cjs tests/reference-activity.test.cjs tests/workflow.test.cjs
```

上方 Node 24 指令在本匯出通過 23 項合成測試，涵蓋時長擬合、活動摘要及模擬流程。較早的 Map14 實機證據屬於 Map14。Map15 的實機存檔重開、宿主行為、試聽與裝置發行仍待驗證。宿主整合需要相容的 Max for Live 封裝及另行設定的參考分析服務。

內嵌的 Raveform 統計摘要保留 CC BY 4.0 署名。專案程式碼沿用 MIT 授權。[授權](LICENSE.txt) · [第三方告知](THIRD_PARTY_NOTICES.md)

© 2026 坏DJ
