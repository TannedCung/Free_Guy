#!/usr/bin/env python3
"""Na Hang V2 layout generator — curated road graph + functional placements.

Reads the Phase 1 blueprint (real OSM/DEM) and writes the single source of truth that both the
Three.js scene (frontend/src/world3d_v2) and the Python validators consume:

    frontend/src/world3d_v2/data/na_hang_v2_layout.json

Placements are expressed *functionally* (road id + arclength station + side + setback) and then
resolved to explicit (x, z, yaw, access_road_xz) so every building faces its access road.

Usage: python3 scripts/na_hang_v2/build_layout.py [--survey]
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
BP_PATH = ROOT / "frontend/src/world3d_v2/data/na_hang_v2_blueprint.json"
OUT = ROOT / "frontend/src/world3d_v2/data/na_hang_v2_layout.json"
bp = json.loads(BP_PATH.read_text())
W = bp["meta"]["world_size_m"]
HALF = W / 2
DEM = np.array(bp["copernicus_dem"]["elevation_grid_m"])
N = DEM.shape[0]

# ------------------------------------------------------------------------------------------------
# Vertical datum & hydrology (calibrated from the Phase 1 ASCII DEM audit)
#   - reservoir surface flat at 104 m a.s.l. in GLO-30 (acquired at drawdown; NWL is 120 m)
#   - downstream Sông Gâm channels flat at 42 m a.s.l.
#   - CFRD crest inferred at ~110 m a.s.l. from abutment DSM samples (r17 c07=106, r06 c17=106)
# ------------------------------------------------------------------------------------------------
BASE_ELEV_M = 40.0
VERTICAL_EXAGGERATION = 1.0
RESERVOIR_WATER_ELEV = 104.4
RIVER_WATER_ELEV = 42.8
DAM_CREST_ELEV = 110.0


def scene_y(elev_m: float) -> float:
    return round((elev_m - BASE_ELEV_M) * VERTICAL_EXAGGERATION, 3)


# Dam (concrete-face rockfill) crest = exact OSM crest road 938727073 (729 m polyline: a 608 m straight
# main embankment (4,-173)->(347,329) plus the curved left-abutment arm) — matches the published 717.9 m.
DAM_AXIS = [(-110.0, -182.0), (-28.0, -192.0), (4.0, -173.0), (347.0, 329.0)]
# Spillway service bridge = OSM way 938726543 (crosses the gated spillway on the NW abutment).
SPILLWAY_BRIDGE = [(-198.0, -222.0), (-303.0, -344.0)]
# Water divide polyline (reservoir on the LEFT of travel): NW ridge-top road OSM 938726544 -> spillway weir ->
# abutment road -> dam crest -> SE hill.
WATER_DIVIDE = [(-640.0, -540.0), (-563.0, -469.0), (-459.0, -373.0), (-433.0, -349.0), (-374.0, -346.0),
                (-303.0, -344.0), (-198.0, -222.0), (-110.0, -182.0), (-28.0, -192.0), (4.0, -173.0),
                (347.0, 329.0), (470.0, 470.0)]


def raw_elev(x: float, z: float) -> float:
    u = (x + HALF) / W * (N - 1)
    v = (HALF - z) / W * (N - 1)
    i = min(max(int(math.floor(u)), 0), N - 2)
    j = min(max(int(math.floor(v)), 0), N - 2)
    fu, fv = u - i, v - j
    return float((DEM[j, i] * (1 - fu) + DEM[j, i + 1] * fu) * (1 - fv) + (DEM[j + 1, i] * (1 - fu) + DEM[j + 1, i + 1] * fu) * fv)


def seg_closest(p, a, b):
    ax, az = a; bx, bz = b
    dx, dz = bx - ax, bz - az
    L = dx * dx + dz * dz
    t = 0.0 if L == 0 else max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - az) * dz) / L))
    cx, cz = ax + t * dx, az + t * dz
    return math.hypot(p[0] - cx, p[1] - cz), (cx, cz), t


def polyline_closest(p, pts):
    best = (1e18, None, 0, 0.0)
    for i in range(len(pts) - 1):
        d, c, t = seg_closest(p, pts[i], pts[i + 1])
        if d < best[0]:
            best = (d, c, i, t)
    return best


def divide_signed_distance(x: float, z: float) -> float:
    """+ = upstream reservoir side, - = downstream (normal = rotate segment dir by -90deg)."""
    d, _, i, _ = polyline_closest((x, z), WATER_DIVIDE)
    a, b = WATER_DIVIDE[i], WATER_DIVIDE[i + 1]
    tx, tz = b[0] - a[0], b[1] - a[1]
    L = math.hypot(tx, tz)
    nx, nz = tz / L, -tx / L
    s = (x - a[0]) * nx + (z - a[1]) * nz
    return math.copysign(d, s)


# ------------------------------------------------------------------------------------------------
# Road curation
# ------------------------------------------------------------------------------------------------
def rdp(pts, eps):
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    dmax, idx = 0.0, 0
    for i in range(1, len(pts) - 1):
        d, _, _ = seg_closest(pts[i], a, b)
        if d > dmax:
            dmax, idx = d, i
    if dmax > eps:
        return rdp(pts[: idx + 1], eps)[:-1] + rdp(pts[idx:], eps)
    return [a, b]


def clip_polyline(pts, lim):
    """Split a polyline into pieces fully inside |x|,|z| <= lim (with boundary intersection points)."""
    def inside(p):
        return abs(p[0]) <= lim and abs(p[1]) <= lim

    def boundary_cross(p, q):
        best_t = None
        for axis in (0, 1):
            for sgn in (-1, 1):
                if q[axis] == p[axis]:
                    continue
                t = (sgn * lim - p[axis]) / (q[axis] - p[axis])
                if 0 <= t <= 1:
                    c = (p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]))
                    if abs(c[0]) <= lim + 1e-6 and abs(c[1]) <= lim + 1e-6 and (best_t is None or t < best_t):
                        best_t = t
        return best_t

    pieces, cur = [], []
    for i, p in enumerate(pts):
        if inside(p):
            if not cur and i > 0:
                q = pts[i - 1]
                t = boundary_cross(p, q)
                if t is not None:
                    cur.append((round(p[0] + t * (q[0] - p[0]), 2), round(p[1] + t * (q[1] - p[1]), 2)))
            cur.append(tuple(p))
        else:
            if cur:
                q = cur[-1]
                t = boundary_cross(q, p)
                if t is not None:
                    cur.append((round(q[0] + t * (p[0] - q[0]), 2), round(q[1] + t * (p[1] - q[1]), 2)))
                pieces.append(cur)
                cur = []
    if cur:
        pieces.append(cur)
    return [pc for pc in pieces if len(pc) >= 2]


OSM_ROADS = {r["id"]: r for r in bp["openstreetmap"]["roads"]}

# (curated id, display name, class, [osm way ids in travel order], reverse flags)
ROAD_SPECS = [
    ("ql279", "Quốc lộ 279 (Đường Nguyễn Tất Thành)", "primary", [(942506400, False), (1183371528, False), (936399261, False)]),
    ("dam_crest", "Đường đỉnh đập Thủy điện Tuyên Quang", "secondary", [(938727073, True)]),
    ("spillway_link", "Đường vai đập & cầu tràn", "secondary", [(938726542, True), (938726543, True), (938726544, True)]),
    ("toe_road", "Đường chân đập – Bản Nà Hang", "secondary", [(764079089, False)]),
]
ROAD_WIDTH = {"primary": 10.8, "secondary": 7.2, "driveway": 4.2}


def build_roads():
    roads = []
    for rid, name, cls, ways in ROAD_SPECS:
        chain: list[tuple[float, float]] = []
        for wid, rev in ways:
            pts = [tuple(p) for p in OSM_ROADS[wid]["points"]]
            if rev:
                pts = pts[::-1]
            if chain and math.dist(chain[-1], pts[0]) < 0.5:
                pts = pts[1:]
            chain.extend(pts)
        # Shallow excursions (< 15 m) beyond the map edge (QL279 dips to z=610 near x=-170) are
        # pulled back inside so the highway stays one continuous, routable polyline.
        lim_in = HALF - 4.0
        chain = [(max(-lim_in, min(lim_in, x)) if HALF < abs(x) < HALF + 15 else x,
                  max(-lim_in, min(lim_in, z)) if HALF < abs(z) < HALF + 15 else z) for x, z in chain]
        pieces = clip_polyline(chain, HALF)
        for k, pc in enumerate(pieces):
            simp = rdp(pc, 1.2)
            roads.append({
                "id": rid if len(pieces) == 1 else f"{rid}_{k}",
                "name": name, "class": cls, "width_m": ROAD_WIDTH[cls],
                "osm_ways": [w for w, _ in ways],
                "points": [[round(x, 2), round(z, 2)] for x, z in simp],
            })
    for er in EXTRA_ROADS:
        roads.append({"id": er["id"], "name": er["name"], "class": er["class"], "width_m": ROAD_WIDTH[er["class"]],
                      "osm_ways": [], "points": er["points"]})
    return roads


def arclen(pts):
    s = [0.0]
    for i in range(1, len(pts)):
        s.append(s[-1] + math.dist(pts[i - 1], pts[i]))
    return s


def point_at(pts, station):
    s = arclen(pts)
    station = max(0.0, min(s[-1], station))
    for i in range(1, len(pts)):
        if s[i] >= station:
            t = (station - s[i - 1]) / max(1e-9, s[i] - s[i - 1])
            p = (pts[i - 1][0] + t * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]))
            tx, tz = pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]
            L = math.hypot(tx, tz)
            return p, (tx / L, tz / L)
    tx, tz = pts[-1][0] - pts[-2][0], pts[-1][1] - pts[-2][1]
    L = math.hypot(tx, tz)
    return tuple(pts[-1]), (tx / L, tz / L)


def place(roads_by_id, road_id, station, side, setback):
    """side=+1 -> right-hand side of travel direction (tangent rotated -90deg in X/Z plane)."""
    pts = roads_by_id[road_id]["points"]
    (px, pz), (tx, tz) = point_at(pts, station)
    rx, rz = -tz * side, tx * side  # right normal for side=+1 in +X east / +Z south frame
    x, z = px + rx * setback, pz + rz * setback
    yaw = math.atan2(px - x, pz - z)  # +Z local front faces the access point
    return round(x, 2), round(z, 2), round(yaw, 4), [round(px, 2), round(pz, 2)]


# ------------------------------------------------------------------------------------------------
# Building program (V2): role, footprint (w x d metres), height, functional placement
# ------------------------------------------------------------------------------------------------
BUILDING_SPECS = [
    # id, name, role, (road, station, side, setback), footprint w, d, height
    ("tay_stilt_house_luong", "Nhà sàn bà Lương Thị Mai", "tay_stilt_house", ("toe_road", 268, -1, 27), 13.0, 9.0, 11.8),
    ("tay_stilt_house_hoang", "Nhà sàn ông Hoàng Văn Pó", "tay_stilt_house", ("toe_road", 330, 1, 26), 13.0, 9.0, 11.8),
    ("ban_tay_homestay", "Homestay Bản Tày Nà Hang", "homestay", ("toe_road", 395, -1, 28), 18.0, 11.0, 13.2),
    ("nha_van_hoa", "Nhà văn hóa Bản Nà Hang", "community_house", ("toe_road", 470, -1, 28), 16.0, 11.0, 12.6),
    ("cho_phien", "Chợ phiên Nà Hang", "market_hall", ("toe_road", 545, -1, 27), 20.0, 13.0, 11.4),
    ("tiem_banh_ngo", "Tiệm Bánh Ngô Gâm", "bakery", ("ql279", 940, 1, 26), 12.0, 10.0, 11.6),
    ("mieu_than_song_gam", "Miếu Thần Sông Gâm", "temple", ("ql279", 1130, 1, 30), 15.0, 12.0, 14.2),
    ("ca_phe_ho_na_hang", "Cà phê Hồ Na Hang", "lakeview_cafe", ("spillway_link", 330, 1, 25), 15.0, 11.0, 11.8),
    ("nha_trung_bay_thuy_dien", "Nhà trưng bày Thủy điện Tuyên Quang", "visitor_center", ("ql279", 560, -1, 28), 20.0, 12.0, 12.4),
]

def _unit(v):
    L = math.hypot(*v)
    return (v[0] / L, v[1] / L)


# main (straight) embankment direction & upstream normal
AXIS_DIR = _unit((DAM_AXIS[3][0] - DAM_AXIS[2][0], DAM_AXIS[3][1] - DAM_AXIS[2][1]))
DAM_UPSTREAM_NORMAL = (AXIS_DIR[1], -AXIS_DIR[0])  # points NE into the reservoir

# Powerhouse: OSM way 1227602231 sits at the toe of the LEFT ABUTMENT (south of the abutment road), fed by
# the headrace tunnel OSM 482791206 whose intake is at (-142,-240) in the reservoir. Its local -Z (penstock
# side) points straight at that intake; the draft tubes discharge south into the eastern Sông Gâm channel.
PH_X, PH_Z = -170.0, -125.0
INTAKE = (-142.0, -240.0)
_back = _unit((INTAKE[0] - PH_X, INTAKE[1] - PH_Z))
PH_YAW = math.atan2(-_back[0], -_back[1])
PH_FRONT = (math.sin(PH_YAW), math.cos(PH_YAW))
PH_SIDE = (math.cos(PH_YAW), -math.sin(PH_YAW))  # local +X (east flank)
PH_ACCESS = [round(PH_X + PH_SIDE[0] * 31, 2), round(PH_Z + PH_SIDE[1] * 31, 2)]
POWERHOUSE = {"id": "nha_may_thuy_dien", "name": "Nhà máy Thủy điện Tuyên Quang (342 MW)", "role": "hydro_powerhouse",
              "x": PH_X, "z": PH_Z, "yaw": round(PH_YAW, 4), "w": 46.0, "d": 26.0, "h": 19.7,
              "pad_y": scene_y(RIVER_WATER_ELEV) + 8.0,
              "intake_xz": list(INTAKE),
              "tailrace": [[round(PH_X + PH_FRONT[0] * 13, 2), round(PH_Z + PH_FRONT[1] * 13, 2)], [-178.0, -92.0], [-176.0, -62.0]],
              "access_road_xz": PH_ACCESS}

# Powerhouse access road: leaves the OSM berm road (764079089 vertex (122,144)), runs along the foot of the
# downstream face and ends at the powerhouse east flank in an interior turnaround forecourt.
EXTRA_ROADS = [
    {"id": "powerhouse_road", "name": "Đường xuống Nhà máy thủy điện", "class": "secondary",
     "points": [[122.0, 144.0], [20.0, 60.0], [-60.0, -20.0], [-112.0, -84.0], PH_ACCESS]},
]

SUBSTATION_OSM = next(p for p in bp["openstreetmap"]["power"] if p["id"] == 1264568832)
SUBSTATION = {"id": "tram_bien_ap_220kv", "name": "Trạm biến áp 220/110 kV Thủy điện Tuyên Quang", "role": "substation",
              "polygon": [[round(x, 2), round(z, 2)] for x, z in SUBSTATION_OSM["points"]]}

# Gated spillway under the service bridge (OSM 938726543). The curved, training-walled chute follows the
# natural NW gorge visible in GLO-30 (91 m -> 77 -> 66 -> 43 m) down to the western Sông Gâm channel,
# keeping spillway discharge (west channel) separate from the powerhouse tailrace (east channel).
_BR_MID = ((SPILLWAY_BRIDGE[0][0] + SPILLWAY_BRIDGE[1][0]) / 2, (SPILLWAY_BRIDGE[0][1] + SPILLWAY_BRIDGE[1][1]) / 2)
_BR_DIR = _unit((SPILLWAY_BRIDGE[1][0] - SPILLWAY_BRIDGE[0][0], SPILLWAY_BRIDGE[1][1] - SPILLWAY_BRIDGE[0][1]))
_FLOW = (_BR_DIR[1], -_BR_DIR[0])  # perpendicular, pointing downstream (SW)
SPILLWAY = {
    "weir_center": [round(_BR_MID[0], 2), round(_BR_MID[1], 2)],
    "weir_dir": [round(_BR_DIR[0], 4), round(_BR_DIR[1], 4)],
    "flow_dir": [round(_FLOW[0], 4), round(_FLOW[1], 4)],
    "weir_width_m": 84.0,
    "centerline": [[round(_BR_MID[0], 2), round(_BR_MID[1], 2)],
                   [round(_BR_MID[0] + _FLOW[0] * 52, 2), round(_BR_MID[1] + _FLOW[1] * 52, 2)],
                   [-325.0, -212.0], [-352.0, -172.0], [-384.0, -136.0]],
    "chute_length_m": 0.0,  # filled below
    "end_width_m": 40.0,
    "sill_y": scene_y(90.0),
    "basin_y": scene_y(RIVER_WATER_ELEV) - 4.0,
    "bays": 6,
    "open_bays": [2, 3],
}
SPILLWAY["chute_length_m"] = round(sum(math.dist(SPILLWAY["centerline"][i], SPILLWAY["centerline"][i + 1])
                                       for i in range(len(SPILLWAY["centerline"]) - 1)), 2)


def survey(roads_by_id):
    for bid, name, role, (rid, st, side, sb), w, d, h in BUILDING_SPECS:
        for sd in (side, -side):
            x, z, yaw, acc = place(roads_by_id, rid, st, sd, sb)
            corners = [raw_elev(x + cx, z + cz) for cx in (-w / 2, w / 2) for cz in (-d / 2, d / 2)]
            sdist = divide_signed_distance(x, z)
            print(f"{bid:26s} side={sd:+d} ({x:7.1f},{z:7.1f}) elev={raw_elev(x, z):6.1f} spread={max(corners) - min(corners):5.1f} "
                  f"divide={sdist:7.1f} {'UPSTREAM' if sdist > 0 else 'down'}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--survey", action="store_true")
    args = ap.parse_args()
    roads = build_roads()
    roads_by_id = {r["id"]: r for r in roads}
    if args.survey:
        for r in roads:
            print(r["id"], r["class"], len(r["points"]), f"len={arclen(r['points'])[-1]:.0f}m", r["points"][0], r["points"][-1])
        survey(roads_by_id)
        return

    # Elevated spillway service bridge: mark its stations on the curated road so the terrain is NOT benched
    # beneath it and walkers use the deck height.
    sl = roads_by_id["spillway_link"]["points"]
    s_cum = arclen(sl)
    st = [s_cum[min(range(len(sl)), key=lambda i: math.dist(sl[i], p))] for p in SPILLWAY_BRIDGE]
    roads_by_id["spillway_link"]["bridge_spans"] = [{"id": "cau_tran_xa_lu", "from_station": round(min(st), 2),
                                                     "to_station": round(max(st), 2), "deck_y": scene_y(DAM_CREST_ELEV)}]

    buildings = []
    for bid, name, role, (rid, st, side, sb), w, d, h in BUILDING_SPECS:
        x, z, yaw, acc = place(roads_by_id, rid, st, side, sb)
        buildings.append({"id": bid, "name": name, "role": role, "x": x, "z": z, "yaw": yaw,
                          "access_road_xz": acc, "access_road_id": rid, "footprint": [w, d], "height_m": h,
                          "ground_elev_m": round(raw_elev(x, z), 2)})

    layout = {
        "version": 2,
        "datum": {
            "base_elev_m": BASE_ELEV_M, "vertical_exaggeration": VERTICAL_EXAGGERATION,
            "reservoir_water_elev_m": RESERVOIR_WATER_ELEV, "river_water_elev_m": RIVER_WATER_ELEV,
            "dam_crest_elev_m": DAM_CREST_ELEV,
            "RESERVOIR_WATER_Y": scene_y(RESERVOIR_WATER_ELEV), "RIVER_WATER_Y": scene_y(RIVER_WATER_ELEV),
            "DAM_CREST_Y": scene_y(DAM_CREST_ELEV),
        },
        "dam": {"axis": DAM_AXIS, "axis_dir": [round(v, 5) for v in AXIS_DIR],
                "upstream_normal": [round(v, 5) for v in DAM_UPSTREAM_NORMAL],
                "spillway_bridge": SPILLWAY_BRIDGE, "water_divide": WATER_DIVIDE},
        "spillway": SPILLWAY,
        "roads": roads,
        "buildings": buildings,
        "powerhouse": POWERHOUSE,
        "substation": SUBSTATION,
    }
    OUT.write_text(json.dumps(layout, ensure_ascii=False, indent=1))
    print(f"wrote {OUT.relative_to(ROOT)}: {len(roads)} roads, {len(buildings)} buildings")


if __name__ == "__main__":
    main()
