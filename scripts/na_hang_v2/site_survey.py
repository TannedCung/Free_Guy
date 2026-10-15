#!/usr/bin/env python3
"""Phase 1 site survey: sample raw DEM / slope / WorldCover / road distance at candidate (x, z)."""
import json
import math
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
bp = json.loads((ROOT / "frontend/src/world3d_v2/data/na_hang_v2_blueprint.json").read_text())
W = bp["meta"]["world_size_m"]
dem = np.array(bp["copernicus_dem"]["elevation_grid_m"])
cov = np.array(bp["esa_worldcover"]["class_grid"])
N = dem.shape[0]
roads = [r for r in bp["openstreetmap"]["roads"]]


def elev(x, z):
    u = (x + W / 2) / W * (N - 1)
    v = (W / 2 - z) / W * (N - 1)
    i = min(max(int(u), 0), N - 2); j = min(max(int(v), 0), N - 2)
    fu, fv = u - i, v - j
    return (dem[j, i] * (1 - fu) + dem[j, i + 1] * fu) * (1 - fv) + (dem[j + 1, i] * (1 - fu) + dem[j + 1, i + 1] * fu) * fv


def cover(x, z):
    n = cov.shape[0]
    i = min(max(int((x + W / 2) / W * n), 0), n - 1); j = min(max(int((W / 2 - z) / W * n), 0), n - 1)
    return int(cov[j, i])


def seg_dist(p, a, b):
    ax, az = a; bx, bz = b; px, pz = p
    dx, dz = bx - ax, bz - az
    L = dx * dx + dz * dz
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (pz - az) * dz) / L))
    return math.hypot(px - ax - t * dx, pz - az - t * dz)


def road_dist(x, z):
    best = (1e9, None, None)
    for r in roads:
        pts = r["points"]
        for i in range(len(pts) - 1):
            d = seg_dist((x, z), pts[i], pts[i + 1])
            if d < best[0]:
                best = (d, r["id"], r["highway"])
    return best


def slope_deg(x, z, h=8.0):
    gx = (elev(x + h, z) - elev(x - h, z)) / (2 * h)
    gz = (elev(x, z + h) - elev(x, z - h)) / (2 * h)
    return math.degrees(math.atan(math.hypot(gx, gz)))


if __name__ == "__main__":
    pts = [tuple(map(float, a.split(","))) for a in sys.argv[1:]]
    if not pts:
        pts = [(x, z) for z in range(-550, 600, 100) for x in range(-550, 600, 100)]
    for x, z in pts:
        d, rid, hw = road_dist(x, z)
        corners = [elev(x + dx, z + dz) for dx in (-9, 9) for dz in (-9, 9)]
        print(f"({x:6.0f},{z:6.0f}) elev={elev(x, z):6.1f} slope={slope_deg(x, z):4.1f}° spread={max(corners) - min(corners):4.1f} "
              f"cover={cover(x, z):2d} road={d:5.0f}m {hw}:{rid}")
