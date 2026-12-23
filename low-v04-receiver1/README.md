# LOW v0.4 Receiver 1 design preview

English · [简体中文](README.zh-CN.md) · [繁體中文](#繁體中文)

## English

For sound designers and reviewers inspecting the Receiver 1 Stereo A Help1 rack design: macro mapping, snapshots, signal topology and the 16-bar score.

This is the design source for the Receiver 1 Stereo A Help1 candidate. It documents eight outer macros, 18 leaf targets and seven proxy mappings, the ANCHOR/TALK/ANSWER snapshots, and the MAIN path with parallel SUB, BODY, and GHOST branches. The design also includes a 16-bar performance score and annotation metadata for a synthetic dry diagnostic signal.

Run the static check with Python 3 (standard library only). A passing run prints JSON with `"offline_contract": "PASS"` and exit code 0.

```text
python validate_recipe.py
```

The static check verifies control ordering, raw macro range, snapshot scope, branch structure, and diagnostic dimensions. The source receiver was verified offline. The original ADG variants and serialized device state stay with that receiver package. Live loading, automation and units, DSP, listening, and save/reopen remain open. [MIT license](LICENSE.txt)

## 繁體中文

供檢視 Receiver 1 Stereo A Help1 機架設計（宏映射、快照、訊號拓撲與 16 小節操作譜）的音色設計者及審閱者使用。

這份設計資料來自 Receiver 1 的 Stereo A Help1 候選，包含八個外層宏、18 個實際參數映射、七個代理映射、ANCHOR／TALK／ANSWER 快照，以及 MAIN 訊號路徑中的 SUB、BODY、GHOST 平行分支。另附 16 小節操作譜及合成乾訊號的診斷標記資料。

以 Python 3 執行靜態檢查（僅用標準函式庫）。通過時會輸出含 `"offline_contract": "PASS"` 的 JSON，結束碼為 0。

```text
python validate_recipe.py
```

上方指令核對控制順序、原始宏值範圍、快照寫入範圍、分支結構和診斷資料規格。原接收包已有離線驗證；ADG 變體和序列化裝置狀態保留於原接收包。Live 載入、自動化與物理單位、DSP、試聽和存檔重開仍待驗證。[MIT 授權](LICENSE.txt)

© 2026 坏DJ
