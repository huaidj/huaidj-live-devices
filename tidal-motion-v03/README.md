# Tidal Motion v0.3 source preview

English · [简体中文](README.zh-CN.md) · [繁體中文](#繁體中文)

## English

For Max for Live developers and reviewers evaluating Tidal Motion's beat-synced Breath and Tide control candidate and its transport-to-target path.

This Max patch and its four JavaScript dependencies form the Tidal Motion source candidate from the Masher v0.3 continuation. The controller provides independent beat-synced Breath and Tide depths, with 2/4-bar and 8/16-bar period choices. The initial depths are zero and target binding starts disconnected.

The patch and its local script copies are in `devices/`. The `src/` copies support source review and tests.

Control path in the source candidate:

```mermaid
flowchart LR
    T["Live transport<br/>current_song_time · is_playing · loop"] --> H["max_motion_host.js (tidal)<br/>Task poll every 50 ms"]
    U["live.dial controls<br/>breathDepth · tideDepth · center<br/>shortBars · longBars"] --> H
    H -->|"tick(frame)"| C["TidalMotionCore<br/>Breath + Tide"]
    C -->|"breathDb · tideHz"| H
    G["BindingGuard<br/>claims · safe range"] -.-> H
    H -->|"raw value + target id"| R["live.remote~ ×8<br/>Tidal binds slots 0 and 1"]
    R --> B["Bound target 0<br/>calibrated gain (Breath)"]
    R --> F["Bound target 1<br/>calibrated frequency (Tide)"]
    I["loadmess id 0<br/>outputs start disconnected"] -.-> R
```

The target parameters come from the selected Live parameter plus a calibration JSON. Both outputs start disconnected and require an explicit Enable OWN. The diagram describes the control path implemented in this preview, not native acceptance.

Run the offline check with Node 24. A passing run reports `pass 96`, `fail 0` and exit code 0.

```text
node --test tests/tidal_motion_core.test.js tests/max_host_tidal.test.js tests/binding_guard.test.js tests/v03_patch_contract.test.js
```

All 96 Node 24 tests passed using structural checks and a simulated Max host. Native compilation, device packaging, Live macro mappings, audio behavior, and session restore remain open. The authored files in this preview use the [MIT license](LICENSE.txt).

## 繁體中文

供評估 Tidal Motion 隨拍點運作的 Breath 與 Tide 控制候選及其傳輸到目標路徑的 Max for Live 開發者與審閱者使用。

這份 Max patch 與四個 JavaScript 相依檔來自 Masher v0.3 接續階段的 Tidal Motion 候選。控制器提供隨拍點運作的 Breath 與 Tide 兩種獨立深度，週期分別可選 2／4 與 8／16 小節。預設深度為零，目標綁定起始為斷開。

`devices/` 內含 patch 與其本機相依檔，`src/` 提供審閱與測試。

原始碼候選中的控制路徑：

```mermaid
flowchart LR
    T["Live 傳輸狀態<br/>current_song_time · is_playing · loop"] --> H["max_motion_host.js（tidal）<br/>Task 每 50 ms 輪詢"]
    U["live.dial 控制項<br/>breathDepth · tideDepth · center<br/>shortBars · longBars"] --> H
    H -->|"tick(frame)"| C["TidalMotionCore<br/>Breath + Tide"]
    C -->|"breathDb · tideHz"| H
    G["BindingGuard<br/>佔用宣告 · 安全範圍"] -.-> H
    H -->|"原始值 + 目標 id"| R["live.remote~ ×8<br/>Tidal 綁定 slot 0 與 1"]
    R --> B["綁定目標 0<br/>校準後的增益（Breath）"]
    R --> F["綁定目標 1<br/>校準後的頻率（Tide）"]
    I["loadmess id 0<br/>輸出初始斷開"] -.-> R
```

目標參數取自所選的 Live 參數加上校準 JSON；兩路輸出初始均為斷開，須明確執行 Enable OWN。上圖描述本預覽實作的控制路徑，不代表實機驗收。

以 Node 24 執行上方檢查。通過時會報告 `pass 96`、`fail 0`，結束碼為 0。

```text
node --test tests/tidal_motion_core.test.js tests/max_host_tidal.test.js tests/binding_guard.test.js tests/v03_patch_contract.test.js
```

上方 Node 24 指令通過 96 項結構與模擬宿主測試。實機編譯、裝置封裝、Live 宏映射、音訊與工程還原仍待驗證。匯出的自製檔案採用 [MIT 授權](LICENSE.txt)。

© 2026 坏DJ
