# HuaiDJ Live 裝置來源預覽

[English](README.md) · [简体中文](README.zh-CN.md) · 繁體中文

供要檢視五個 HuaiDJ Live 裝置候選的原始碼或設計資料，並在決定建置或進行宿主測試前重跑離線檢查的 Ableton Live 與 Max for Live 開發者及審閱者使用。

**狀態：這些是原始碼與設計預覽，不是已封裝的 Live 裝置。** 本儲存庫沒有發行版、安裝程式、`.amxd` 或 `.adg` 檔案、音訊或 Live Set。這裡只重跑了下列離線檢查；宿主驗收狀態仍以 [`SOURCE_MANIFEST.json`](SOURCE_MANIFEST.json) 的記錄為準。

```mermaid
flowchart LR
    LWM["LoopWeaver Map15<br/>8 個 JS 模組 + 轉場"] -->|"node --test"| O1["23 / 23 通過<br/>宿主：OPEN"]
    LWR["LoopWeaver Recovery05 R2<br/>11 個 JS 模組"] -->|"node --test"| O2["17 / 17 通過<br/>宿主：HISTORICAL_READ_<br/>PREVIEW_PASS_<br/>BUILD_UNKNOWN"]
    TM["Tidal Motion v0.3<br/>Max patch + 4 個 JS 模組"] -->|"node --test"| O3["96 / 96 通過<br/>宿主：NOT_RUN"]
    GCO["Groove Context Observer 04<br/>Max v8 觀測器"] -->|"node --test"| O4["10 / 10 通過<br/>宿主：NOT_RUN"]
    LOW["LOW v0.4 Receiver 1<br/>設計契約"] -->|"python validate_recipe.py"| O5["靜態配方：PASS<br/>宿主：NOT_RUN"]
```

## 預覽內容

| 來源預覽 | 內容 | 離線驗證 | 宿主驗收 |
| --- | --- | --- | --- |
| [LoopWeaver Map15](loopweaver-map15) | LoopWeaver 0.5.0 Map15 原始碼：八個主要 JavaScript 模組及轉場模組 | 23 項測試 | `OPEN` |
| [LoopWeaver Recovery05 R2](loopweaver-recovery05-r2) | LoopWeaver Recovery05 R2 原始碼：十一個 JavaScript 模組及模擬 Live API 的測試架構 | 17 項測試 | `HISTORICAL_READ_PREVIEW_PASS_BUILD_UNKNOWN` |
| [Tidal Motion v0.3](tidal-motion-v03) | Max patch 原始碼候選及其四個 JavaScript 相依檔 | 96 項測試 | `NOT_RUN` |
| [Groove Context Observer 04](groove-context-observer04) | Max v8 旁路觀測器及其合成 Dict 測試 | 10 項測試 | `NOT_RUN` |
| [LOW v0.4 Receiver 1](low-v04-receiver1) | Receiver 1 Stereo A Help1 設計資料、16 小節操作譜、合成乾訊號診斷標記及靜態配方檢查器 | 靜態配方檢查 | `NOT_RUN` |

各目錄記錄來源、授權範圍、可執行的檢查與宿主驗收狀態。這些預覽提供可獨立審閱的原始碼或設計資料。已封裝的 Live 裝置、私人工程與錄音保留於原始專案。[`SOURCE_MANIFEST.json`](SOURCE_MANIFEST.json) 記錄各預覽的離線檢查數量、宿主驗收，以及除自身之外每個受追蹤檔案的 SHA-256 與位元組數。

## 執行離線檢查

執行需求：四套 JavaScript 測試需要 **Node 24**；靜態配方檢查需要 **Python 3**，且只使用標準函式庫。無需安裝相依套件，也不需要 `npm install`。各項檢查都不使用網路、Live、Max、DAW 或音訊硬體。請在儲存庫根目錄執行以下命令：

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

第一次成功的可觀察結果：每條 Node 命令都會以 `tests`／`pass`／`fail` 摘要結束，依上述順序分別為 `pass 23`、`pass 17`、`pass 96`、`pass 10`，並顯示 `fail 0` 與結束碼 0。`python validate_recipe.py` 會輸出包含 `"offline_contract": "PASS"` 的 JSON，同時列出 `active_macros: 8`、`scenes: 3`、`parallel_branches: ["SUB", "BODY", "GHOST"]`、`leaf_mappings: 18` 與 `proxy_mappings: 7`，結束碼為 0。

2026-12-23 在 Windows 上使用 Node v24.18.0 與 Python 3.11.15 重跑：五條命令均以 0 結束，結果與原記錄一致（23、17、96、10 項測試通過；靜態配方 PASS）。

## 狀態與限制

- **LoopWeaver Map15 — `OPEN`。** 實機存檔重開、宿主行為、試聽與裝置發行仍待驗證。較早的 Map14 實機證據屬於 Map14。
- **LoopWeaver Recovery05 R2 — `HISTORICAL_READ_PREVIEW_PASS_BUILD_UNKNOWN`。** 較早的實機回執到達裝置載入及 Read/Preview 檢查點，Build 結果仍未知。實機還原、自動化、存檔重開和試聽仍待驗證。
- **Tidal Motion v0.3 — `NOT_RUN`。** 實機編譯、裝置封裝、Live 宏映射、音訊與工程還原仍待驗證。清單另記錄其凍結原始碼的 `FrozenHashesMatched: 13`。
- **Groove Context Observer 04 — `NOT_RUN`。** 實機 Max／Live 的時序、字典內容與宿主週期仍待驗證。
- **LOW v0.4 Receiver 1 — `NOT_RUN`。** Live 載入、自動化與物理單位、DSP、試聽和存檔重開仍待驗證。其 `StaticRecipe: PASS` 只驗證設計契約，不是宿主或音訊結果。

本儲存庫不聲稱任何預覽具備已封裝裝置、Live 載入、音訊輸出、DAW 工程或真實裝置驗收。檢查不會安裝任何內容，也不會改動 Live Set；刪除本機複本即可移除預覽。

## 這些預覽適合做什麼

- **原始碼審閱**——在進行任何宿主工作前，先閱讀候選模組或設計資料及其記錄的限制。
- **變更核對**——重跑離線檢查，並將檔案與 [`SOURCE_MANIFEST.json`](SOURCE_MANIFEST.json) 比對。
- **宿主測試準備**——從各預覽仍待驗證的事項出發。Map15 的宿主整合需要相容的 Max for Live 容器及另行設定的參考配套程式。只有 Tidal Motion 包含 Max patch 原始碼候選；其他目錄提供模組或設計資料，其原生裝置封裝保留於原專案。

## 授權與署名

本儲存庫沒有統一的根授權檔案，各目錄條款如下：

- **LoopWeaver Map15 與 LoopWeaver Recovery05 R2**——程式碼採用 [Map15 MIT 授權](loopweaver-map15/LICENSE.txt)與 [Recovery05 R2 MIT 授權](loopweaver-recovery05-r2/LICENSE.txt)。內嵌的 Raveform 標註及衍生統計中繼資料採用 CC BY 4.0；見[第三方告知](loopweaver-map15/THIRD_PARTY_NOTICES.md)（[Recovery05 R2 同名告知](loopweaver-recovery05-r2/THIRD_PARTY_NOTICES.md)）。LoopWeaver 授權只涵蓋該獨立實作；LOOP2TRACK 與 NA7AN 名稱、第三方裝置及參考影片不包含在內，也不隨本包重新授權。
- **Tidal Motion v0.3、Groove Context Observer 04 與 LOW v0.4 Receiver 1**——各目錄分別採用 MIT 授權：[Tidal Motion](tidal-motion-v03/LICENSE.txt)、[Groove Context Observer](groove-context-observer04/LICENSE.txt)、[LOW](low-v04-receiver1/LICENSE.txt)。

Raveform 署名：Taejun Kim、Jongsoo Kim、Hyungyu Kim、Juhan Nam（2026），*Raveform: A Dataset of Metrical and Functional Structure Annotations for EDM Tracks in DJ Mixes*，DOI：[10.5334/tismir.288](https://doi.org/10.5334/tismir.288)，CC BY 4.0；固定版本 `f0fbae800603608c7d7a4f860524888313f92395`。原始 `segments.json` 未被改寫；衍生統計方法見第三方告知。

Groove Context Observer 預覽包含獨立撰寫的觀測器及其測試；研究裝置的 patch 與 AMXD 源自已安裝的官方 Max MIDI Generator 模板，保留於原專案。Tidal Motion 預覽中的自寫檔案採用 MIT 授權。

## 求助與貢獻

請在 [huaidj/huaidj-live-devices 的 Issues](https://github.com/huaidj/huaidj-live-devices/issues) 回報問題，並附上預覽目錄、檢視的提交或檔案、Node 或 Python 版本，以及完整命令與輸出。請使用合成資料，並移除私人路徑、工程、音訊與日誌。歡迎文件修正與離線測試改進；請勿包含私人工程或不可再散布的第三方素材。

© 2026 坏DJ
