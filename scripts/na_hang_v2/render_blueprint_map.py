#!/usr/bin/env python3
"""Phase 1 diagnostic: render the V2 blueprint as a labelled planimetric map.

Hillshaded Copernicus DEM + WorldCover tint + OSM roads/rivers/dam/water + 100 m scene
grid, so every placement (x, z) can be eyeballed against real terrain before building.

Optional overlay: --placements <json> with {"points": [{"label","x","z"}], "polylines": [...]}.
Output: docs/na_hang_v2_captures/phase1_blueprint_map.png (north up, +X right)
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
BP = ROOT / "frontend/src/world3d_v2/data/na_hang_v2_blueprint.json"
OUT = ROOT / "docs/na_hang_v2_captures/phase1_blueprint_map.png"
PX = 1200  # 1 px = 1 m


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--placements", type=Path)
    ap.add_argument("--out", type=Path, default=OUT)
    args = ap.parse_args()
    bp = json.loads(BP.read_text())
    W = bp["meta"]["world_size_m"]
    dem = np.array(bp["copernicus_dem"]["elevation_grid_m"])  # row0 = south
    n = dem.shape[0]
    # bilinear upsample DEM to PX
    ys = np.linspace(0, n - 1, PX)
    xs = np.linspace(0, n - 1, PX)
    y0 = np.floor(ys).astype(int).clip(0, n - 2); fy = ys - y0
    x0 = np.floor(xs).astype(int).clip(0, n - 2); fx = xs - x0
    a = dem[y0][:, x0]; b = dem[y0][:, x0 + 1]; c = dem[y0 + 1][:, x0]; d = dem[y0 + 1][:, x0 + 1]
    up = (a * (1 - fx) + b * fx) * (1 - fy)[:, None] + (c * (1 - fx) + d * fx) * fy[:, None]
    up = up[::-1]  # north at top
    gy, gx = np.gradient(up)
    light = np.array([-1.0, 1.0, 1.2]); light /= np.linalg.norm(light)
    nrm = np.dstack([-gx, gy, np.ones_like(up)])  # gy sign flipped since rows go north->south
    nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    shade = np.clip(nrm @ light, 0, 1)
    cover = np.array(bp["esa_worldcover"]["class_grid"])[::-1]
    cov = np.array(Image.fromarray(cover.astype(np.uint8)).resize((PX, PX), Image.NEAREST))
    tint = np.zeros((PX, PX, 3)) + 0.6
    for cls, col in {10: (0.35, 0.6, 0.35), 30: (0.7, 0.85, 0.45), 40: (0.95, 0.85, 0.45), 50: (0.85, 0.55, 0.5),
                     60: (0.8, 0.78, 0.7), 80: (0.45, 0.65, 0.95)}.items():
        tint[cov == cls] = col
    img = (tint * (0.35 + 0.75 * shade[..., None])).clip(0, 1)
    im = Image.fromarray((img * 255).astype(np.uint8)).convert("RGB")
    dr = ImageDraw.Draw(im)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 13)
    except OSError:
        font = ImageFont.load_default()

    def P(x: float, z: float) -> tuple[float, float]:
        return (x + W / 2, z + W / 2)

    # contour every 20 m
    for lvl in range(40, 260, 20):
        mask = (up[:-1, :] < lvl) != (up[1:, :] < lvl)
        yy, xx = np.nonzero(mask)
        for y, x in zip(yy[::3], xx[::3]):
            im.putpixel((int(x), int(y)), (60, 50, 40) if lvl % 100 else (20, 10, 0))
    for g in range(-500, 501, 100):
        dr.line([P(g, -600), P(g, 600)], fill=(255, 255, 255), width=1)
        dr.line([P(-600, g), P(600, g)], fill=(255, 255, 255), width=1)
        dr.text(P(g + 2, -598), str(g), fill=(0, 0, 0), font=font)
        dr.text(P(-598, g + 2), str(g), fill=(0, 0, 0), font=font)
    osm = bp["openstreetmap"]
    for wa in osm["water_areas"]:
        for ring in wa["rings"]:
            if len(ring["points"]) > 1:
                dr.line([P(*p) for p in ring["points"]], fill=(20, 60, 200), width=2)
    for w in osm["waterways"]:
        dr.line([P(*p) for p in w["points"]], fill=(0, 120, 255), width=3)
    colors = {"trunk": (220, 30, 30), "trunk_link": (220, 30, 30), "tertiary": (240, 140, 0), "unclassified": (200, 120, 0),
              "residential": (150, 90, 0), "service": (90, 90, 90), "track": (120, 100, 60)}
    for r in osm["roads"]:
        wdt = 5 if r["highway"].startswith("trunk") else 3 if r["highway"] in ("tertiary", "unclassified") else 2
        dr.line([P(*p) for p in r["points"]], fill=colors.get(r["highway"], (0, 0, 0)), width=wdt)
        mid = r["points"][len(r["points"]) // 2]
        if abs(mid[0]) < 600 and abs(mid[1]) < 600:
            dr.text(P(*mid), str(r["id"])[-4:], fill=(0, 0, 0), font=font)
    for dmm in osm["dams"]:
        dr.line([P(*p) for p in dmm["points"]], fill=(255, 0, 255), width=6)
    for pw in osm["power"]:
        if pw["tags"].get("power") in ("plant", "substation"):
            dr.line([P(*p) for p in pw["points"]], fill=(255, 220, 0), width=3)
            dr.text(P(*pw["points"][0]), pw["tags"].get("power"), fill=(0, 0, 0), font=font)
    if args.placements and args.placements.exists():
        pl = json.loads(args.placements.read_text())
        for line in pl.get("polylines", []):
            dr.line([P(*p) for p in line["points"]], fill=tuple(line.get("color", (255, 255, 0))), width=line.get("width", 3))
        for pt in pl.get("points", []):
            x, z = P(pt["x"], pt["z"])
            col = tuple(pt.get("color", (255, 255, 255)))
            r_ = 6 if pt["label"] else 2
            dr.ellipse([x - r_, z - r_, x + r_, z + r_], fill=col, outline=(0, 0, 0))
            dr.text((x + 8, z - 7), pt["label"], fill=(0, 0, 0), font=font)
    dr.text((10, 10), "N ↑   1 px = 1 m   +X east, +Z south", fill=(0, 0, 0), font=font)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    im.save(args.out)
    print("wrote", args.out)


if __name__ == "__main__":
    main()
