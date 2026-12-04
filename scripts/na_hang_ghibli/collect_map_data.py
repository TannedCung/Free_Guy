#!/usr/bin/env python3
"""Phase 1A — 4-source Earth-observation extraction for Studio Ghibli Na Hang Dam 3D Map.

Fetches live open-data geospatial ground truth locked 1:1 to `user_roi_map.jpg`:
  1. Copernicus DEM GLO-30 (AWS Open Data COG):
       - Core ROI grid: 128 x 128 cubic resampling (~20.7 m x 15.2 m spacing)
       - Outer 2.4x horizon skirt grid: 96 x 96 cubic resampling (~6360 m x 4666 m)
  2. Sentinel-2 L2A (Element84 Earth-Search STAC + AWS COG):
       - True-color B04/B03/B02 + NIR B08 + SCL at 160 x 120 (proper boa_offset handling)
       - NDVI (160 x 120) & NDWI water-index grid (160 x 120)
  3. ESA WorldCover 10 m v200 (AWS Open Data COG):
       - Land-cover classes at 160 x 120 (10=Forest, 30=Grass, 40=Crop, 50=Built, 60=Bare, 80=Water)
  4. OpenStreetMap (Overpass API, cached in scripts/na_hang_ghibli/.cache/osm_roi.json):
       - Dam (way 482791233), Spillway bridge (way 938726543), Powerhouse (way 1227602231),
         220kV Substation (way 1264568832), Sông Gâm bridge (way 932657207), QL279,
         Đường Trần Nhật Duật (way 932657214), Sông Gâm river polygon (way 1341735947), buildings & POIs.

Outputs:
  - frontend/src/world3d_nahang/data/nahang_blueprint.json
  - docs/na_hang_ghibli_captures/dem_osm_vs_satellite.png

Coordinate convention:
  +X = East (m), -Z = North (m) relative to (CENTER_LAT, CENTER_LON).
  Raster grids in JSON: row 0 = SOUTH (min_lat), row H-1 = NORTH (max_lat); col 0 = WEST (min_lon).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import sys
import time
from pathlib import Path

import numpy as np
import rasterio
import requests
from PIL import Image, ImageDraw, ImageFont
from rasterio.enums import Resampling
from rasterio.warp import transform_bounds
from rasterio.windows import from_bounds

ROOT = Path(__file__).resolve().parents[2]
ROI_IMAGE_PATH = ROOT / "docs/na_hang_ghibli_refs/_roi_target/user_roi_map.jpg"
OUT_JSON = ROOT / "frontend/src/world3d_nahang/data/nahang_blueprint.json"
OUT_DIAG_PNG = ROOT / "docs/na_hang_ghibli_captures/dem_osm_vs_satellite.png"
CACHE_DIR = Path(__file__).resolve().parent / ".cache"

# --- Locked WGS84 ROI matching user_roi_map.jpg 1:1 (verified <2px registration) ---
CENTER_LAT = 22.360805
CENTER_LON = 105.396820
REAL_WIDTH_M = 2650.0
REAL_DEPTH_M = 1944.0
HALF_REAL_W = REAL_WIDTH_M / 2.0
HALF_REAL_D = REAL_DEPTH_M / 2.0

M_PER_DEG_LAT = 110_574.0
M_PER_DEG_LON = 111_320.0 * math.cos(math.radians(CENTER_LAT))

DLON = HALF_REAL_W / M_PER_DEG_LON
DLAT = HALF_REAL_D / M_PER_DEG_LAT
WEST, EAST = CENTER_LON - DLON, CENTER_LON + DLON
SOUTH, NORTH = CENTER_LAT - DLAT, CENTER_LAT + DLAT

# Outer 2.4x horizon skirt (~6360 m E-W x ~4666 m N-S)
SKIRT_SCALE = 2.4
SKIRT_WIDTH_M = REAL_WIDTH_M * SKIRT_SCALE
SKIRT_DEPTH_M = REAL_DEPTH_M * SKIRT_SCALE
SKIRT_WEST = CENTER_LON - DLON * SKIRT_SCALE
SKIRT_EAST = CENTER_LON + DLON * SKIRT_SCALE
SKIRT_SOUTH = CENTER_LAT - DLAT * SKIRT_SCALE
SKIRT_NORTH = CENTER_LAT + DLAT * SKIRT_SCALE

DEM_CORE_N = 128          # 128 x 128 core DEM
DEM_SKIRT_N = 96          # 96 x 96 outer 2.4x skirt DEM
RASTER_W = 160            # 160 cols (E-W) for Sentinel-2 & WorldCover
RASTER_H = 120            # 120 rows (N-S) for Sentinel-2 & WorldCover

GLO30_URL = (
    "/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/"
    "Copernicus_DSM_COG_10_N22_00_E105_00_DEM/Copernicus_DSM_COG_10_N22_00_E105_00_DEM.tif"
)
WORLDCOVER_URL = (
    "/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
    "ESA_WorldCover_10m_2021_v200_N21E105_Map.tif"
)
STAC_URL = "https://earth-search.aws.element84.com/v1/search"
OVERPASS_MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
UA = {"User-Agent": "FreeGuy-NaHangGhibli-MapBuilder/1.0 (open-data research)"}

WORLDCOVER_NAMES = {
    10: "tree_cover",
    20: "shrubland",
    30: "grassland",
    40: "cropland",
    50: "built_up",
    60: "bare_sparse",
    80: "permanent_water",
    90: "herbaceous_wetland",
}


def to_real_xz(lat: float, lon: float) -> list[float]:
    """WGS84 -> uncompressed real metric coordinates (+X East, -Z North) around ROI center."""
    rx = (lon - CENTER_LON) * M_PER_DEG_LON
    rz = -(lat - CENTER_LAT) * M_PER_DEG_LAT
    return [round(rx, 2), round(rz, 2)]


def read_dem_box(west: float, south: float, east: float, north: float, h: int, w: int) -> np.ndarray:
    with rasterio.open(GLO30_URL) as ds:
        win = from_bounds(west, south, east, north, ds.transform)
        arr = ds.read(1, window=win, out_shape=(h, w), resampling=Resampling.cubic).astype(np.float64)
    return arr[::-1].copy()  # row 0 = SOUTH


def read_sentinel2() -> dict:
    body = {
        "collections": ["sentinel-2-l2a"],
        "bbox": [WEST, SOUTH, EAST, NORTH],
        "datetime": "2023-06-01T00:00:00Z/2026-10-31T23:59:59Z",
        "limit": 80,
        "query": {"eo:cloud_cover": {"lt": 5}},
    }
    resp = requests.post(STAC_URL, json=body, timeout=90, headers=UA)
    resp.raise_for_status()
    feats = resp.json().get("features", [])
    if not feats:
        raise RuntimeError("No low-cloud Sentinel-2 L2A scenes found for Na Hang ROI")
    feats.sort(
        key=lambda f: (
            round(f["properties"]["eo:cloud_cover"], 1),
            -f["properties"].get("s2:vegetation_percentage", 0.0),
        )
    )
    item = feats[0]
    bands: dict[str, np.ndarray] = {}
    for key in ("blue", "green", "red", "nir", "scl"):
        href = item["assets"][key]["href"]
        with rasterio.open("/vsicurl/" + href) as ds:
            b = transform_bounds("EPSG:4326", ds.crs, WEST, SOUTH, EAST, NORTH)
            win = from_bounds(*b, ds.transform)
            rs = Resampling.nearest if key == "scl" else Resampling.bilinear
            arr = ds.read(1, window=win, out_shape=(RASTER_H, RASTER_W), resampling=rs).astype(np.float64)
            bands[key] = arr[::-1].copy()  # row 0 = SOUTH

    props = item["properties"]
    if props.get("earthsearch:boa_offset_applied"):
        boa_offset = 0.0
    else:
        boa_offset = -1000.0 if float(props.get("s2:processing_baseline", "0")) >= 4.0 else 0.0

    refl = {
        k: np.clip((bands[k] + boa_offset) / 10000.0, 0.0, 1.0)
        for k in ("blue", "green", "red", "nir")
    }
    ndvi = (refl["nir"] - refl["red"]) / np.maximum(refl["nir"] + refl["red"], 1e-6)
    ndwi = (refl["green"] - refl["nir"]) / np.maximum(refl["green"] + refl["nir"], 1e-6)
    return {
        "item": item,
        "boa_offset": boa_offset,
        "refl": refl,
        "ndvi": np.clip(ndvi, -1.0, 1.0),
        "ndwi": np.clip(ndwi, -1.0, 1.0),
        "scl": bands["scl"],
    }


def read_worldcover() -> np.ndarray:
    with rasterio.open(WORLDCOVER_URL) as ds:
        win = from_bounds(WEST, SOUTH, EAST, NORTH, ds.transform)
        arr = ds.read(1, window=win, out_shape=(RASTER_H, RASTER_W), resampling=Resampling.mode)
    return arr[::-1].copy()  # row 0 = SOUTH


def fetch_overpass(refresh: bool) -> dict:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE_DIR / "osm_roi.json"
    if cache_file.exists() and not refresh:
        return json.loads(cache_file.read_text())

    pad = 0.0025
    bb = f"{SOUTH - pad:.6f},{WEST - pad:.6f},{NORTH + pad:.6f},{EAST + pad:.6f}"
    query = f"""[out:json][timeout:120];
(
  way({bb})["highway"];
  way({bb})["waterway"];
  way({bb})["natural"="water"];
  relation({bb})["natural"="water"];
  way({bb})["building"];
  way({bb})["power"];
  node({bb})["name"];
  node({bb})["tourism"];
  node({bb})["amenity"];
  way({bb})["landuse"];
  way({bb})["bridge"];
  way({bb})["man_made"];
);
out geom tags;"""

    delay = 4.0
    last_err = ""
    for attempt in range(8):
        url = OVERPASS_MIRRORS[attempt % len(OVERPASS_MIRRORS)]
        try:
            r = requests.post(url, data={"data": query}, headers=UA, timeout=120)
            if r.status_code == 200 and r.text.lstrip().startswith("{"):
                data = r.json()
                cache_file.write_text(json.dumps(data))
                return data
            last_err = f"{url} -> HTTP {r.status_code}"
        except requests.RequestException as exc:
            last_err = f"{url} -> {exc}"
        time.sleep(delay)
        delay = min(delay * 2.0, 45.0)
    raise RuntimeError(f"Overpass query failed: {last_err}")


def clip_points_to_margin(pts: list[list[float]], margin_x: float, margin_z: float) -> list[list[float]]:
    """Keep polyline vertices inside generous ROI margin so far-away 30 km river tails don't bloat JSON."""
    out: list[list[float]] = []
    for i, p in enumerate(pts):
        inside = abs(p[0]) <= margin_x and abs(p[1]) <= margin_z
        prev_in = i > 0 and abs(pts[i - 1][0]) <= margin_x and abs(pts[i - 1][1]) <= margin_z
        next_in = i + 1 < len(pts) and abs(pts[i + 1][0]) <= margin_x and abs(pts[i + 1][1]) <= margin_z
        if inside or prev_in or next_in:
            out.append(p)
    return out


def parse_osm(raw: dict) -> dict:
    mx = HALF_REAL_W + 320.0
    mz = HALF_REAL_D + 320.0
    roads, waterways, water_areas, buildings, power, dams, pois = [], [], [], [], [], [], []

    for e in raw.get("elements", []):
        tags = e.get("tags", {})
        eid = e["id"]
        if e["type"] == "node":
            rx, rz = to_real_xz(e["lat"], e["lon"])
            if abs(rx) <= mx and abs(rz) <= mz and tags:
                pois.append({
                    "id": eid,
                    "name": tags.get("name"),
                    "tags": tags,
                    "real_xz": [rx, rz],
                })
            continue

        geom = e.get("geometry")
        if not geom:
            if e["type"] == "relation" and tags.get("natural") == "water":
                rings = []
                for m in e.get("members", []):
                    if m.get("geometry"):
                        rpts = clip_points_to_margin(
                            [to_real_xz(p["lat"], p["lon"]) for p in m["geometry"] if p],
                            mx,
                            mz,
                        )
                        if len(rpts) >= 3:
                            rings.append({"role": m.get("role", "outer"), "points": rpts})
                if rings:
                    water_areas.append({"id": eid, "tags": tags, "rings": rings})
            continue

        pts = clip_points_to_margin([to_real_xz(p["lat"], p["lon"]) for p in geom], mx, mz)
        if len(pts) < 2:
            continue

        rec = {"id": eid, "name": tags.get("name"), "tags": tags, "points": pts}
        if "highway" in tags:
            rec["highway"] = tags["highway"]
            rec["bridge"] = tags.get("bridge") == "yes"
            roads.append(rec)
        elif tags.get("waterway") == "dam":
            dams.append(rec)
        elif "waterway" in tags:
            rec["waterway"] = tags["waterway"]
            waterways.append(rec)
        elif tags.get("natural") == "water":
            water_areas.append({"id": eid, "tags": tags, "rings": [{"role": "outer", "points": pts}]})
        elif "building" in tags:
            buildings.append(rec)
        elif "power" in tags:
            # Skip ultra-long cross-province transmission lines unless near switchyard
            if tags.get("power") in ("plant", "substation") or len(pts) <= 12:
                power.append(rec)

    return {
        "dams": dams,
        "roads": roads,
        "waterways": waterways,
        "water_areas": water_areas,
        "buildings": buildings,
        "power": power,
        "pois": pois,
    }


def compute_hillshade(dem_south_first: np.ndarray, cell_x_m: float, cell_z_m: float) -> np.ndarray:
    """Analytical NW-sun hillshade (azimuth 315 deg, altitude 42 deg); returns [0, 1] north-up."""
    dem_north_up = dem_south_first[::-1]
    dz_dy, dz_dx = np.gradient(dem_north_up, cell_z_m, cell_x_m)
    az = math.radians(315.0)
    alt = math.radians(42.0)
    slope = np.arctan(np.hypot(dz_dx, dz_dy) * 1.35)
    aspect = np.arctan2(-dz_dx, dz_dy)
    hs = np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect)
    return np.clip(hs, 0.0, 1.0)


def render_diagnostic_panel(
    dem_core: np.ndarray,
    s2: dict,
    cover: np.ndarray,
    osm: dict,
) -> None:
    """Render high-res 3-panel `dem_osm_vs_satellite.png` for visual gate inspection."""
    OUT_DIAG_PNG.parent.mkdir(parents=True, exist_ok=True)
    pw, ph = 820, 602  # exact 2650 : 1944 aspect (~1.362)
    header_h = 54
    pad = 16
    canvas_w = pw * 3 + pad * 4
    canvas_h = ph + header_h + pad * 2
    canvas = Image.new("RGB", (canvas_w, canvas_h), (24, 28, 34))
    draw = ImageDraw.Draw(canvas)

    def rxz_to_px(rx: float, rz: float) -> tuple[float, float]:
        u = (rx + HALF_REAL_W) / REAL_WIDTH_M
        v = (rz + HALF_REAL_D) / REAL_DEPTH_M
        return (u * pw, v * ph)

    # Panel 1: Exact user ROI target map
    p1 = Image.open(ROI_IMAGE_PATH).convert("RGB").resize((pw, ph), Image.LANCZOS)
    canvas.paste(p1, (pad, header_h))

    # Panel 2: Sentinel-2 L2A true-color + OSM polylines/polygons overlaid
    rgb = np.stack([s2["refl"]["red"], s2["refl"]["green"], s2["refl"]["blue"]], axis=-1)
    tc = np.clip((rgb[::-1] * 3.35) ** (1.0 / 1.48), 0.0, 1.0)
    p2 = Image.fromarray((tc * 255).astype(np.uint8)).resize((pw, ph), Image.BICUBIC)
    d2 = ImageDraw.Draw(p2, "RGBA")

    # Water areas (Sông Gâm downstream polygon)
    for wa in osm["water_areas"]:
        for ring in wa["rings"]:
            pts = [rxz_to_px(p[0], p[1]) for p in ring["points"]]
            if len(pts) >= 3:
                d2.line(pts, fill=(76, 210, 235, 210), width=2)

    # Roads & bridges
    for rd in osm["roads"]:
        pts = [rxz_to_px(p[0], p[1]) for p in rd["points"]]
        if rd.get("bridge"):
            d2.line(pts, fill=(0, 255, 255, 255), width=4)
        elif rd["highway"] in ("trunk", "primary", "secondary"):
            d2.line(pts, fill=(255, 214, 92, 235), width=3)
        else:
            d2.line(pts, fill=(242, 168, 224, 215), width=2)

    # Dam polygon
    for dm in osm["dams"]:
        pts = [rxz_to_px(p[0], p[1]) for p in dm["points"]]
        d2.line(pts, fill=(255, 78, 66, 255), width=4)

    # Powerhouse & 220kV substation
    for pw_item in osm["power"]:
        kind = pw_item["tags"].get("power")
        pts = [rxz_to_px(p[0], p[1]) for p in pw_item["points"]]
        if kind == "plant":
            d2.line(pts, fill=(90, 255, 120, 255), width=3)
        elif kind == "substation":
            d2.line(pts, fill=(170, 255, 95, 240), width=3)

    # Center crosshair (+X East, -Z North)
    cx, cy = rxz_to_px(0.0, 0.0)
    d2.line([(cx - 14, cy), (cx + 14, cy)], fill=(255, 255, 255, 230), width=2)
    d2.line([(cx, cy - 14), (cx, cy + 14)], fill=(255, 255, 255, 230), width=2)
    canvas.paste(p2, (pad * 2 + pw, header_h))

    # Panel 3: Copernicus DEM 128x128 analytical hillshade + contours + fused water masks
    hs = compute_hillshade(
        dem_core,
        REAL_WIDTH_M / (DEM_CORE_N - 1),
        REAL_DEPTH_M / (DEM_CORE_N - 1),
    )
    dem_nu = dem_core[::-1]
    e_norm = np.clip((dem_nu - 55.0) / (520.0 - 55.0), 0.0, 1.0)
    # Hypsometric Ghibli tint: valley olive -> forest sage -> warm limestone highland
    r_ch = (0.34 + 0.48 * e_norm) * (0.42 + 0.68 * hs)
    g_ch = (0.52 + 0.24 * e_norm) * (0.42 + 0.68 * hs)
    b_ch = (0.32 + 0.28 * e_norm) * (0.45 + 0.62 * hs)
    hs_rgb = np.clip(np.stack([r_ch, g_ch, b_ch], axis=-1), 0.0, 1.0)

    # Upsample hillshade + elevation + water mask to (ph, pw)
    p3_arr = np.array(
        Image.fromarray((hs_rgb * 255).astype(np.uint8)).resize((pw, ph), Image.BICUBIC),
        dtype=np.float32,
    ) / 255.0
    elev_up = np.array(
        Image.fromarray(dem_nu.astype(np.float32)).resize((pw, ph), Image.BICUBIC),
        dtype=np.float32,
    )
    ndwi_up = np.array(
        Image.fromarray(s2["ndwi"][::-1].astype(np.float32)).resize((pw, ph), Image.BILINEAR),
        dtype=np.float32,
    )
    wc_water_up = np.array(
        Image.fromarray(((cover[::-1] == 80).astype(np.float32))).resize((pw, ph), Image.NEAREST),
        dtype=np.float32,
    )
    water_mask = (ndwi_up > 0.03) | (wc_water_up > 0.5)

    # Distinguish upstream reservoir (higher DEM > ~92m a.s.l.) vs downstream Sông Gâm / plunge pool
    res_mask = water_mask & (elev_up > 92.0)
    riv_mask = water_mask & (~res_mask)
    p3_arr[res_mask] = p3_arr[res_mask] * 0.25 + np.array([0.11, 0.44, 0.48]) * 0.75
    p3_arr[riv_mask] = p3_arr[riv_mask] * 0.25 + np.array([0.24, 0.64, 0.62]) * 0.75

    # 25 m contour lines
    contour_mod = np.mod(elev_up, 25.0)
    grad_e = np.hypot(*np.gradient(elev_up))
    contour_px = (contour_mod < np.maximum(1.2, grad_e * 0.95)) & (~water_mask)
    p3_arr[contour_px] = p3_arr[contour_px] * 0.55 + np.array([0.18, 0.16, 0.14]) * 0.45

    p3 = Image.fromarray((np.clip(p3_arr, 0.0, 1.0) * 255).astype(np.uint8))
    d3 = ImageDraw.Draw(p3, "RGBA")
    for dm in osm["dams"]:
        pts = [rxz_to_px(p[0], p[1]) for p in dm["points"]]
        d3.line(pts, fill=(255, 92, 74, 240), width=3)
    canvas.paste(p3, (pad * 3 + pw * 2, header_h))

    font = ImageFont.load_default()
    titles = [
        f"1. Locked User ROI Target ({REAL_WIDTH_M:.0f}m x {REAL_DEPTH_M:.0f}m, center {CENTER_LAT:.4f}N {CENTER_LON:.4f}E)",
        "2. Sentinel-2 L2A True-Color + OSM Registration (Red=Dam, Cyan=Bridge, Gold=QL279, Green=Plant/220kV)",
        "3. Copernicus DEM GLO-30 (128x128 Cubic Hillshade + 25m Contours + Fused Water/Island Masks)",
    ]
    for idx, t in enumerate(titles):
        draw.text((pad * (idx + 1) + pw * idx + 8, 18), t, fill=(238, 242, 246), font=font)

    canvas.save(OUT_DIAG_PNG)
    print(f"Saved diagnostic panel -> {OUT_DIAG_PNG.relative_to(ROOT)} ({canvas.size[0]}x{canvas.size[1]})")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh-osm", action="store_true")
    args = ap.parse_args()

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    print(
        f"ROI Locked: W={WEST:.5f} E={EAST:.5f} S={SOUTH:.5f} N={NORTH:.5f} "
        f"({REAL_WIDTH_M:.0f}m x {REAL_DEPTH_M:.0f}m)"
    )
    print(
        f"Skirt 2.4x: W={SKIRT_WEST:.5f} E={SKIRT_EAST:.5f} S={SKIRT_SOUTH:.5f} N={SKIRT_NORTH:.5f} "
        f"({SKIRT_WIDTH_M:.0f}m x {SKIRT_DEPTH_M:.0f}m)"
    )

    print("[1/4] Sampling Copernicus DEM GLO-30 (128x128 core + 96x96 2.4x skirt) ...")
    dem_core = read_dem_box(WEST, SOUTH, EAST, NORTH, DEM_CORE_N, DEM_CORE_N)
    dem_skirt = read_dem_box(SKIRT_WEST, SKIRT_SOUTH, SKIRT_EAST, SKIRT_NORTH, DEM_SKIRT_N, DEM_SKIRT_N)
    print(
        f"  core DEM: min={dem_core.min():.1f}m max={dem_core.max():.1f}m | "
        f"skirt DEM: min={dem_skirt.min():.1f}m max={dem_skirt.max():.1f}m"
    )

    print("[2/4] Sampling Sentinel-2 L2A (160x120 true-color, NDVI & NDWI) ...")
    s2 = read_sentinel2()
    item = s2["item"]
    print(
        f"  scene={item['id']} date={item['properties']['datetime']} "
        f"cloud={item['properties']['eo:cloud_cover']:.2f}% boa_offset={s2['boa_offset']}"
    )

    print("[3/4] Sampling ESA WorldCover 10m v200 (160x120) ...")
    cover = read_worldcover()
    u_vals, u_cnts = np.unique(cover, return_counts=True)
    cover_counts = {int(v): int(c) for v, c in zip(u_vals, u_cnts)}
    print("  classes:", {WORLDCOVER_NAMES.get(k, str(k)): v for k, v in cover_counts.items()})

    print("[4/4] Parsing OpenStreetMap Overpass ROI features ...")
    osm_raw = fetch_overpass(args.refresh_osm)
    osm = parse_osm(osm_raw)
    print(
        f"  dams={len(osm['dams'])} roads={len(osm['roads'])} water_areas={len(osm['water_areas'])} "
        f"power={len(osm['power'])} buildings={len(osm['buildings'])} pois={len(osm['pois'])}"
    )

    # Fused 160x120 binary water mask (1 = water, 0 = land/island/mole) from Sentinel-2 NDWI + WorldCover
    water_160x120 = ((s2["ndwi"] > 0.035) | (cover == 80)).astype(np.uint8)

    render_diagnostic_panel(dem_core, s2, cover, osm)

    blueprint = {
        "meta": {
            "region": "Đập & Hồ Thủy Điện Tuyên Quang (Na Hang) — Studio Ghibli Living Diorama",
            "version": 3,
            "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
            "center_lat": CENTER_LAT,
            "center_lon": CENTER_LON,
            "real_width_m": REAL_WIDTH_M,
            "real_depth_m": REAL_DEPTH_M,
            "skirt_width_m": SKIRT_WIDTH_M,
            "skirt_depth_m": SKIRT_DEPTH_M,
            "bbox": {"west": round(WEST, 6), "east": round(EAST, 6), "south": round(SOUTH, 6), "north": round(NORTH, 6)},
            "skirt_bbox": {
                "west": round(SKIRT_WEST, 6),
                "east": round(SKIRT_EAST, 6),
                "south": round(SKIRT_SOUTH, 6),
                "north": round(SKIRT_NORTH, 6),
            },
            "m_per_deg": {"lat": round(M_PER_DEG_LAT, 3), "lon": round(M_PER_DEG_LON, 3)},
            "axes": "+X East (m), -Z North (m); grids row 0 = SOUTH (min_lat), col 0 = WEST (min_lon)",
        },
        "copernicus_dem": {
            "source": "Copernicus DSM GLO-30 (AWS Open Data COG) N22 E105",
            "core_n": DEM_CORE_N,
            "core_min_m": round(float(dem_core.min()), 1),
            "core_max_m": round(float(dem_core.max()), 1),
            "core_elev_m": [[round(float(v), 1) for v in row] for row in dem_core],
            "skirt_n": DEM_SKIRT_N,
            "skirt_min_m": round(float(dem_skirt.min()), 1),
            "skirt_max_m": round(float(dem_skirt.max()), 1),
            "skirt_elev_m": [[round(float(v), 1) for v in row] for row in dem_skirt],
        },
        "sentinel2": {
            "source": "Sentinel-2 L2A via Element84 Earth-Search STAC (AWS COG)",
            "item_id": item["id"],
            "datetime": item["properties"]["datetime"],
            "cloud_cover_pct": round(float(item["properties"]["eo:cloud_cover"]), 3),
            "boa_offset": s2["boa_offset"],
            "width": RASTER_W,
            "height": RASTER_H,
            "ndvi_grid": [[round(float(v), 3) for v in row] for row in s2["ndvi"]],
            "ndwi_grid": [[round(float(v), 3) for v in row] for row in s2["ndwi"]],
            "water_mask_grid": [[int(v) for v in row] for row in water_160x120],
        },
        "esa_worldcover": {
            "source": "ESA WorldCover 10m 2021 v200 (AWS Open Data COG)",
            "width": RASTER_W,
            "height": RASTER_H,
            "class_names": {str(k): v for k, v in WORLDCOVER_NAMES.items()},
            "class_counts": cover_counts,
            "class_grid": [[int(v) for v in row] for row in cover],
        },
        "openstreetmap": osm,
    }

    OUT_JSON.write_text(json.dumps(blueprint, ensure_ascii=False, separators=(",", ":")))
    size_kb = OUT_JSON.stat().st_size / 1024.0
    print(f"Wrote {OUT_JSON.relative_to(ROOT)} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
