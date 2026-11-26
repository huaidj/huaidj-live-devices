# Tidal Motion v0.3 source preview / 來源預覽

## English

This Max patch and its four JavaScript dependencies form the Tidal Motion source candidate from the Masher v0.3 continuation. The controller provides independent beat-synced Breath and Tide depths, with 2/4-bar and 8/16-bar period choices. The initial depths are zero and target binding starts disconnected.

The patch and its local script copies are in `devices/`. The `src/` copies support source review and tests.

```text
node --test tests/tidal_motion_core.test.js tests/max_host_tidal.test.js tests/binding_guard.test.js tests/v03_patch_contract.test.js
```

All 96 Node 24 tests passed using structural checks and a simulated Max host. Native compilation, device packaging, Live macro mappings, audio behavior, and session restore remain open. The authored files in this preview use the [MIT license](LICENSE.txt).

## 繁體中文

這份 Max patch 與四個 JavaScript 相依檔來自 Masher v0.3 接續階段的 Tidal Motion 候選。控制器提供隨拍點運作的 Breath 與 Tide 兩種獨立深度，週期分別可選 2／4 與 8／16 小節。預設深度為零，目標綁定起始為斷開。

`devices/` 內含 patch 與其本機相依檔，`src/` 提供審閱與測試。上方 Node 24 指令通過 96 項結構與模擬宿主測試。實機編譯、裝置封裝、Live 宏映射、音訊與工程還原仍待驗證。匯出的自製檔案採用 [MIT 授權](LICENSE.txt)。
