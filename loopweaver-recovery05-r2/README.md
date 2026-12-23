# LoopWeaver Recovery05 R2 source preview

English · [简体中文](README.zh-CN.md) · [繁體中文](#繁體中文)

## English

For LoopWeaver reviewers checking how Recovery05 R2 guards newly supplied arrangement or source settings while recalled state waits for an explicit Read.

Recovery05 R2 guards newly supplied arrangement or source settings while recalled state is waiting for an explicit Read. Display preferences remain adjustable. The eleven JavaScript modules match the Recovery05 R2 source freeze. The public test harness uses simulated Live API objects and synthetic fixture paths.

Run the offline check with Node 24. A passing run reports `pass 17`, `fail 0` and exit code 0.

```text
node --test recall-option.tests.cjs
```

All 17 tests passed in this export using Node 24 and the checked-in source. The earlier native receipt reached the loaded Read/Preview checkpoint. Build remained unknown. Native restoration, automation interaction, save/reopen, and listening remain open.

The original source license and embedded Raveform prior attribution apply as described in the previous bundle's notices. [License](LICENSE.txt) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## 繁體中文

供檢視 Recovery05 R2 如何在還原狀態等待明確 Read 期間保護新輸入編排與音源設定的 LoopWeaver 審閱者使用。

Recovery05 R2 在還原狀態等待明確執行 Read 時，保護新輸入的編排與音源設定，顯示偏好仍可調整。十一個 JavaScript 模組與 Recovery05 R2 凍結來源一致。此測試使用模擬 Live API 物件及合成路徑。

以 Node 24 執行上方檢查。通過時會報告 `pass 17`、`fail 0`，結束碼為 0。

```text
node --test recall-option.tests.cjs
```

上方 Node 24 指令以本目錄來源通過 17 項測試。較早的實機回執到達裝置載入及 Read/Preview 檢查點，Build 結果仍未知。實機還原、自動化、存檔重開和試聽仍待驗證。

原有程式授權和內嵌 Raveform 統計來源的署名一併保留。[授權](LICENSE.txt) · [第三方告知](THIRD_PARTY_NOTICES.md)

© 2026 坏DJ
