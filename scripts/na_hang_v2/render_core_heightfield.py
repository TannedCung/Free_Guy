#!/usr/bin/env python3
"""Render the graded V2 height field (from the real TS core via world_probe.ts) as a shaded map."""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
out_png = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "docs/na_hang_v2_captures/core_heightfield.png"
tmp = HERE / ".cache/heightgrid.json"
tmp.parent.mkdir(exist_ok=True)
subprocess.run(["node", str(HERE / "world_probe.ts"), "heightgrid", str(tmp)], check=True)
d = json.loads(tmp.read_text())
n = d["n"]
h = np.array(d["height"]).reshape(n, n)
w = np.array(d["water"]).reshape(n, n)
zone = np.array(d["zone"]).reshape(n, n)
gz, gx = np.gradient(h, 5.0)
light = np.array([-0.6, 0.55, 0.6]); light /= np.linalg.norm(light)
nrm = np.dstack([-gx, -gz, np.ones_like(h)]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
shade = np.clip(nrm @ np.array([light[0], light[1], light[2]]), 0, 1)
hn = (h - h.min()) / (h.max() - h.min())
rgb = np.dstack([0.35 + 0.5 * hn, 0.55 + 0.3 * hn, 0.3 + 0.2 * hn]) * (0.35 + 0.75 * shade[..., None])
rgb[w == 1] = [0.15, 0.35, 0.75]
rgb[w == 2] = [0.2, 0.6, 0.85]
for zn, col in {"dam_crest": (0.9, 0.9, 0.85), "dam_concrete_face": (0.65, 0.65, 0.68), "dam_rockfill": (0.55, 0.5, 0.45), "spillway_concrete": (0.8, 0.8, 0.8)}.items():
    m = (zone == zn) & (w == 0)
    rgb[m] = np.array(col) * (0.5 + 0.6 * shade[m][:, None])
img = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).resize((n * 4, n * 4), Image.BILINEAR)
dr = ImageDraw.Draw(img)
for r in d["roads"]:
    pts = [((x + 600) / 5 * 4, (z + 600) / 5 * 4) for x, z in r["points"]]
    dr.line(pts, fill=(255, 220, 60) if r["cls"] == "primary" else (250, 250, 250) if r["cls"] == "secondary" else (240, 150, 60), width=2)
img.save(out_png)
print("wrote", out_png, "h range", h.min(), h.max())
