"""Spec 009 A1: the office stage layers, their sizes and the palette limit.

Run:  uv run --with pytest --with pillow --with numpy --with scipy pytest art/pipeline/tests -q
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import stage  # noqa: E402

STAGES = list(stage.load()["stages"].keys())
STAGE_DEFS = stage.load()["stages"]


def manifest(sid: str) -> dict:
    return json.loads((stage.PUBLIC / sid / "manifest.json").read_text())


@pytest.mark.parametrize("sid", STAGES)
def test_manifest_lists_the_far_and_mid_layers(sid):
    m = manifest(sid)
    assert m["stage"] == sid
    assert [layer["id"] for layer in m["layers"]] == ["far", "mid"]
    assert m["floorColor"].startswith("#") and len(m["floorColor"]) == 7
    assert m["thumb"] == "thumb.webp"
    thumb = Image.open(stage.PUBLIC / sid / m["thumb"])
    assert thumb.size == stage.THUMB_SIZE


@pytest.mark.parametrize("sid", STAGES)
@pytest.mark.parametrize("lid", ["far", "mid"])
def test_layer_size_matches_its_parallax_factor(sid, lid):
    defs = STAGE_DEFS[sid]["layers"]
    layer = next(x for x in manifest(sid)["layers"] if x["id"] == lid)
    expected_w = round(stage.VIEW_W + (stage.STAGE_W - stage.VIEW_W) * defs[lid]["factor"])
    assert layer["factor"] == defs[lid]["factor"]
    assert (layer["w"], layer["h"]) == (expected_w, 360)
    img = Image.open(stage.PUBLIC / sid / layer["file"])
    assert img.size == (expected_w, 360)


@pytest.mark.parametrize("sid", STAGES)
@pytest.mark.parametrize("lid", ["far", "mid"])
def test_layer_palette_limit(sid, lid):
    defs = STAGE_DEFS[sid]["layers"]
    img = np.array(Image.open(stage.master_path(sid, lid)).convert("RGBA"))
    opaque = img[img[..., 3] > 0][:, :3]
    colors = {tuple(c) for c in opaque.reshape(-1, 3)}
    assert len(colors) <= defs[lid]["colors"]


@pytest.mark.parametrize("sid", STAGES)
def test_far_is_opaque_and_mid_is_cut_out(sid):
    far = np.array(Image.open(stage.master_path(sid, "far")).convert("RGBA"))
    mid = np.array(Image.open(stage.master_path(sid, "mid")).convert("RGBA"))
    assert (far[..., 3] == 255).all()
    transparent = (mid[..., 3] == 0).mean()
    assert 0.2 < transparent < 0.95  # furniture over a see-through background
