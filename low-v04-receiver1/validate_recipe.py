"""Check the published LOW design contracts without loading any device."""

from __future__ import annotations

import json
import math
from pathlib import Path


ROOT = Path(__file__).resolve().parent


def load(file: str):
    return json.loads((ROOT / file).read_text(encoding="utf-8"))


def validate() -> dict:
    contract = load("contracts/macros-scenes.json")
    mappings = load("contracts/macro-mappings.json")
    topology = load("contracts/topology.json")
    score = load("performance/v04-scene-score.json")
    markers = load("synthetic-dry/markers.json")
    macros = contract["macros"]
    scenes = contract["snapshots"]
    if [macro["index"] for macro in macros] != list(range(16)) or any(
        not macro["name"] for macro in macros[:8]
    ) or any(macro["name"] for macro in macros[8:]):
        raise ValueError("Expected eight ordered outer macros")
    if macros[7]["name"] != "08 Out" or macros[7]["exclude_snapshots"] != "true":
        raise ValueError("The output macro must be excluded from snapshots")
    proxy_count = sum(row["is_proxy"] is True for row in mappings)
    if (len(mappings) - proxy_count, proxy_count) != (18, 7):
        raise ValueError("Expected 18 leaf targets and seven proxy mappings")
    for row in mappings:
        if row["macro_index"] not in range(8) or not all(
            math.isfinite(float(row[key])) for key in ("raw_min", "raw_max")
        ):
            raise ValueError("Mapping target has an invalid macro index or raw endpoint")
    scene_names = {scene["name"] for scene in scenes}
    if not scenes or len(scene_names) != len(scenes):
        raise ValueError("Scene names must be nonempty and unique")
    for scene in scenes:
        values = [float(value) for value in scene["values"]]
        flags = scene["has_value"]
        if len(values) != len(flags) or len(values) < len(macros):
            raise ValueError(f"Scene vector does not match its flags: {scene['name']}")
        if any(not math.isfinite(value) or not 0 <= value <= 127 for value in values):
            raise ValueError(f"Macro outside the raw 0–127 range: {scene['name']}")
        if flags[:7] != ["true"] * 7 or any(flag != "false" for flag in flags[7:]):
            raise ValueError(f"Scene writes beyond the seven performance macros: {scene['name']}")
    main_branches = topology["parallel_branches"]
    if len(main_branches) != 1 or main_branches[0]["name"] != "MAIN":
        raise ValueError("Expected one MAIN signal path")
    split = [device for device in main_branches[0]["device_order"] if device["name"] == "SPLIT"]
    if len(split) != 1:
        raise ValueError("Expected one SPLIT device in the MAIN signal path")
    branches = [branch["name"] for branch in split[0]["parallel_branches"]]
    if branches != ["SUB", "BODY", "GHOST"]:
        raise ValueError("Unexpected MAIN/SUB/BODY/GHOST design topology")
    if (score["bars"], markers["sample_rate"], markers["channels"], markers["bits"]) != (16, 48000, 2, 24):
        raise ValueError("Unexpected source-metadata dimensions")
    if markers["generated_from_user_music"] is not False:
        raise ValueError("The diagnostic design metadata must be synthetic")
    return {"active_macros": 8, "scenes": len(scenes), "parallel_branches": branches,
            "leaf_mappings": 18, "proxy_mappings": 7, "offline_contract": "PASS"}


if __name__ == "__main__":
    print(json.dumps(validate(), indent=2))
