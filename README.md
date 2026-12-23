# HuaiDJ Live device source previews

English · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md)

For Ableton Live and Max for Live developers and reviewers who want to inspect the source or design data behind five HuaiDJ Live device candidates and rerun their offline checks before deciding whether to build or host-test them.

**Status: source and design previews, not packaged devices.** There is no release, installer, `.amxd` or `.adg` file, audio or Live Set in this repository. Only the offline checks below were rerun; host acceptance stays at the state recorded in [`SOURCE_MANIFEST.json`](SOURCE_MANIFEST.json).

```mermaid
flowchart LR
    LWM["LoopWeaver Map15<br/>8 JS modules + transition"] -->|"node --test"| O1["23 / 23 pass<br/>host: OPEN"]
    LWR["LoopWeaver Recovery05 R2<br/>11 JS modules"] -->|"node --test"| O2["17 / 17 pass<br/>host: HISTORICAL_READ_<br/>PREVIEW_PASS_<br/>BUILD_UNKNOWN"]
    TM["Tidal Motion v0.3<br/>Max patch + 4 JS modules"] -->|"node --test"| O3["96 / 96 pass<br/>host: NOT_RUN"]
    GCO["Groove Context Observer 04<br/>Max v8 observer"] -->|"node --test"| O4["10 / 10 pass<br/>host: NOT_RUN"]
    LOW["LOW v0.4 Receiver 1<br/>design contracts"] -->|"python validate_recipe.py"| O5["static recipe: PASS<br/>host: NOT_RUN"]
```

## Previews

| Preview | What it contains | Offline check | Host acceptance |
| --- | --- | --- | --- |
| [LoopWeaver Map15](loopweaver-map15) | LoopWeaver 0.5.0 Map15 source: eight primary JavaScript modules and the transition module | 23 Node tests | `OPEN` |
| [LoopWeaver Recovery05 R2](loopweaver-recovery05-r2) | LoopWeaver Recovery05 R2 source: eleven JavaScript modules and a simulated Live API harness | 17 Node tests | `HISTORICAL_READ_PREVIEW_PASS_BUILD_UNKNOWN` |
| [Tidal Motion v0.3](tidal-motion-v03) | Max patch source candidate and its four JavaScript dependencies | 96 Node tests | `NOT_RUN` |
| [Groove Context Observer 04](groove-context-observer04) | Max v8 observer sidecar and its synthetic Dict tests | 10 Node tests | `NOT_RUN` |
| [LOW v0.4 Receiver 1](low-v04-receiver1) | Receiver 1 Stereo A Help1 design data, 16-bar score, synthetic-dry markers and a static recipe checker | Static recipe check | `NOT_RUN` |

Each preview folder records its source, license scope, runnable checks and host acceptance status in its own README. Packaged Live devices, private sessions and recordings remain with their original projects. [`SOURCE_MANIFEST.json`](SOURCE_MANIFEST.json) records per-preview offline counts, host acceptance, and SHA-256 and byte values for every tracked file except itself.

## Run the offline checks

Requirements: **Node 24** for the four JavaScript test suites, and **Python 3** for the static recipe check, which uses only the standard library. No dependencies or `npm install` are needed. No check uses the network, Live, Max, a DAW or audio hardware. Run these commands from the repository root:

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

First observable success: each Node command ends with a `tests` / `pass` / `fail` summary — `pass 23`, `pass 17`, `pass 96` and `pass 10` respectively — with `fail 0` and exit code 0. `python validate_recipe.py` prints JSON containing `"offline_contract": "PASS"` plus `active_macros: 8`, `scenes: 3`, `parallel_branches: ["SUB", "BODY", "GHOST"]`, `leaf_mappings: 18` and `proxy_mappings: 7`, then exits 0.

Re-run on 2026-12-23 on Windows with Node v24.18.0 and Python 3.11.15: all five commands exited 0 and matched the recorded counts (23, 17, 96 and 10 tests passed; static recipe PASS).

## Status and limits

- **LoopWeaver Map15 — `OPEN`.** Native save/reopen, host behavior, listening and device distribution remain open. Earlier Map14 Live evidence belongs to Map14.
- **LoopWeaver Recovery05 R2 — `HISTORICAL_READ_PREVIEW_PASS_BUILD_UNKNOWN`.** An earlier native receipt reached the loaded Read/Preview checkpoint; build remained unknown. Native restoration, automation interaction, save/reopen and listening remain open.
- **Tidal Motion v0.3 — `NOT_RUN`.** Native compilation, device packaging, Live macro mappings, audio behavior and session restore remain open. The manifest also records `FrozenHashesMatched: 13` for its frozen source.
- **Groove Context Observer 04 — `NOT_RUN`.** Real Max/Live context timing, dictionary contents and host cycle behavior remain unverified.
- **LOW v0.4 Receiver 1 — `NOT_RUN`.** Live loading, automation and units, DSP, listening and save/reopen remain open. Its `StaticRecipe: PASS` verifies design contracts only, not a host or audio result.

No packaged device, Live loading, audio output, DAW session or real-device acceptance is claimed for any preview. The checks install nothing and do not modify a Live Set; delete the checkout to remove the preview.

## Where these previews fit

- **Source review** — read a candidate's modules or design data and its recorded limits before any host work.
- **Change checks** — rerun the offline checks and compare files with [`SOURCE_MANIFEST.json`](SOURCE_MANIFEST.json).
- **Host-test preparation** — start from each preview's open list. Map15 host integration requires a compatible Max for Live container and any separately configured reference companion. Tidal Motion is the only folder with a Max patch source candidate; the other folders hold modules or design data, and their native device packages stay with the original projects.

## Licensing and credits

There is no repository-wide license file. Terms are per folder:

- **LoopWeaver Map15 and LoopWeaver Recovery05 R2** — code under the [Map15 MIT license](loopweaver-map15/LICENSE.txt) and [Recovery05 R2 MIT license](loopweaver-recovery05-r2/LICENSE.txt). Embedded Raveform annotation and derived statistical metadata are CC BY 4.0; see [third-party notices](loopweaver-map15/THIRD_PARTY_NOTICES.md) ([same for Recovery05 R2](loopweaver-recovery05-r2/THIRD_PARTY_NOTICES.md)). The LoopWeaver license covers the independent implementation only; LOOP2TRACK and NA7AN names, third-party devices and reference video are not included or relicensed.
- **Tidal Motion v0.3, Groove Context Observer 04 and LOW v0.4 Receiver 1** — MIT license per folder: [Tidal Motion](tidal-motion-v03/LICENSE.txt), [Groove Context Observer](groove-context-observer04/LICENSE.txt), [LOW](low-v04-receiver1/LICENSE.txt).

Raveform attribution: Taejun Kim, Jongsoo Kim, Hyungyu Kim, Juhan Nam (2026), *Raveform: A Dataset of Metrical and Functional Structure Annotations for EDM Tracks in DJ Mixes*, DOI: [10.5334/tismir.288](https://doi.org/10.5334/tismir.288), CC BY 4.0; pinned revision `f0fbae800603608c7d7a4f860524888313f92395`. The original `segments.json` is not rewritten; the notices describe the derived-statistics method.

The Groove Context Observer preview is the independently authored observer and its tests; the research device's patch and AMXD were derived from the installed official Max MIDI Generator template and stay with their original project. The authored files in the Tidal Motion preview use the MIT license.

## Help and contributing

Open an issue in [huaidj/huaidj-live-devices](https://github.com/huaidj/huaidj-live-devices/issues) with the preview folder, the commit or file reviewed, your Node or Python version, and the exact command and output. Use synthetic data and remove private paths, sessions, audio and logs. Documentation fixes and offline-test improvements are welcome; do not include private sessions or third-party assets that cannot be redistributed.

© 2026 坏DJ
