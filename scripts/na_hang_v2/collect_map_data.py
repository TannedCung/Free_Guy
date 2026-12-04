#!/usr/bin/env python3
"""Phase 1 — 4-source Earth-observation fusion for Hồ Thủy Điện Na Hang **V2**.

Sources (all read live from public, documented open-data endpoints):
  1. Copernicus DEM GLO-30 (AWS Open Data COG)            -> elevation grid + ASCII audit
  2. Sentinel-2 L2A (Element84 Earth-Search STAC + AWS COG) -> true colour + NDVI + palette
  3. OpenStreetMap (Overpass API, with mirror back-off)    -> roads, rivers, dam, buildings, POIs
  4. ESA WorldCover 10 m v200 (AWS Open Data COG)          -> biome class grid

Output: frontend/src/world3d_v2/data/na_hang_v2_blueprint.json
        docs/na_hang_v2_captures/phase1_*.png (diagnostic rasters)

Coordinate system (right-handed Three.js metric space, metres):
  +X = East, -Z = North, origin = window centre (Đập thủy điện Tuyên Quang axis centre).
Grid convention in JSON: row 0 = SOUTH (min_lat), row N-1 = NORTH (max_lat); col 0 = WEST.

Usage:  scripts/na_hang_v2/.venv/bin/python scripts/na_hang_v2/collect_map_data.py [--refresh-osm]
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
from PIL import Image
from rasterio.enums import Resampling
from rasterio.warp import transform_bounds
from rasterio.windows import from_bounds

ROOT = Path(__file__).resolve().parents[2]
OUT_JSON = ROOT / "frontend/src/world3d_v2/data/na_hang_v2_blueprint.json"
CAPTURE_DIR = ROOT / "docs/na_hang_v2_captures"
CACHE_DIR = Path(__file__).resolve().parent / ".cache"

# --- Window definition ---------------------------------------------------------------
# Centre = OSM way 482791233 "Đập thủy điện Tuyên Quang" centroid.
CENTER_LAT = 22.3601552
CENTER_LON = 105.3981508
WORLD_SIZE_M = 1200.0
HALF = WORLD_SIZE_M / 2.0
M_PER_DEG_LAT = 110_574.0
M_PER_DEG_LON = 111_320.0 * math.cos(math.radians(CENTER_LAT))
DLAT = HALF / M_PER_DEG_LAT
DLON = HALF / M_PER_DEG_LON
WEST, EAST = CENTER_LON - DLON, CENTER_LON + DLON
SOUTH, NORTH = CENTER_LAT - DLAT, CENTER_LAT + DLAT

DEM_GRID_N = 81          # 15 m sampling of GLO-30 (cubic) for terrain sampler
AUDIT_GRID_N = 24        # mandatory 24x24 ASCII audit
COVER_GRID_N = 120       # 10 m WorldCover classes
S2_GRID_N = 120          # 10 m Sentinel-2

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
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
UA = {"User-Agent": "FreeGuy-NaHangV2-MapBuilder/2.0 (open-data research)"}

WORLDCOVER_NAMES = {
    10: "tree_cover", 20: "shrubland", 30: "grassland", 40: "cropland", 50: "built_up",
    60: "bare_sparse", 70: "snow_ice", 80: "permanent_water", 90: "herbaceous_wetland",
    95: "mangroves", 100: "moss_lichen",
}


def to_xz(lat: float, lon: float) -> tuple[float, float]:
    """WGS84 -> scene metres (+X east, -Z north)."""
    return (round((lon - CENTER_LON) * M_PER_DEG_LON, 2), round(-(lat - CENTER_LAT) * M_PER_DEG_LAT, 2))


# --- 1. Copernicus DEM ----------------------------------------------------------------
def read_dem(n: int, resampling: Resampling) -> np.ndarray:
    with rasterio.open(GLO30_URL) as ds:
        win = from_bounds(WEST, SOUTH, EAST, NORTH, ds.transform)
        arr = ds.read(1, window=win, out_shape=(n, n), resampling=resampling).astype(np.float64)
    return arr[::-1].copy()  # flip so row 0 = south


def ascii_matrix(grid_south_first: np.ndarray, title: str) -> str:
    out = [title, "     " + " ".join(f"c{c:02d}" for c in range(grid_south_first.shape[1]))]
    for r in range(grid_south_first.shape[0] - 1, -1, -1):  # print north at top
        tag = "N" if r == grid_south_first.shape[0] - 1 else ("S" if r == 0 else " ")
        out.append(f"r{r:02d}{tag} " + " ".join(f"{int(round(v)):3d}" for v in grid_south_first[r]))
    return "\n".join(out)


# --- 2. Sentinel-2 L2A ----------------------------------------------------------------
def read_sentinel2() -> dict:
    body = {
        "collections": ["sentinel-2-l2a"],
        "bbox": [WEST, SOUTH, EAST, NORTH],
        "datetime": "2023-06-01T00:00:00Z/2026-10-31T23:59:59Z",
        "limit": 100,
        "query": {"eo:cloud_cover": {"lt": 5}},
    }
    r = requests.post(STAC_URL, json=body, timeout=90, headers=UA)
    r.raise_for_status()
    feats = r.json()["features"]
    if not feats:
        raise RuntimeError("No Sentinel-2 scenes found")
    # Prefer lush (wet-season-adjacent) low-cloud scenes: sort by cloud, then vegetation desc.
    feats.sort(key=lambda f: (round(f["properties"]["eo:cloud_cover"], 1), -f["properties"].get("s2:vegetation_percentage", 0)))
    item = feats[0]
    bands = {}
    for key in ("blue", "green", "red", "nir", "scl"):
        href = item["assets"][key]["href"]
        with rasterio.open("/vsicurl/" + href) as ds:
            b = transform_bounds("EPSG:4326", ds.crs, WEST, SOUTH, EAST, NORTH)
            win = from_bounds(*b, ds.transform)
            rs = Resampling.nearest if key == "scl" else Resampling.average
            arr = ds.read(1, window=win, out_shape=(S2_GRID_N, S2_GRID_N), resampling=rs).astype(np.float64)
            bands[key] = arr[::-1].copy()  # row 0 = south
    # L2A processing baseline >= 04.00 carries a +1000 BOA offset, unless Earth-Search
    # has already harmonised the COG pixels (earthsearch:boa_offset_applied == True;
    # verified empirically: open-water B04 ~= 75 DN, i.e. offset already removed).
    props = item["properties"]
    if props.get("earthsearch:boa_offset_applied"):
        offset = 0.0
    else:
        offset = -1000.0 if float(props.get("s2:processing_baseline", "0")) >= 4.0 else 0.0
    refl = {k: np.clip((bands[k] + offset) / 10000.0, 0, 1) for k in ("blue", "green", "red", "nir")}
    ndvi = (refl["nir"] - refl["red"]) / np.maximum(refl["nir"] + refl["red"], 1e-6)
    return {"item": item, "refl": refl, "ndvi": ndvi, "scl": bands["scl"]}


# --- 3. OpenStreetMap -----------------------------------------------------------------
def overpass(query: str, cache_name: str, refresh: bool) -> dict:
    CACHE_DIR.mkdir(exist_ok=True)
    cache = CACHE_DIR / cache_name
    if cache.exists() and not refresh:
        return json.loads(cache.read_text())
    delay = 4.0
    last_err = None
    for attempt in range(10):
        url = OVERPASS_MIRRORS[attempt % len(OVERPASS_MIRRORS)]
        try:
            resp = requests.post(url, data={"data": query}, headers=UA, timeout=150)
            if resp.status_code == 200 and resp.text.lstrip().startswith("{"):
                data = resp.json()
                cache.write_text(json.dumps(data))
                print(f"  overpass OK via {url} ({len(data.get('elements', []))} elements)")
                return data
            last_err = f"{url}: HTTP {resp.status_code}"
        except requests.RequestException as exc:  # network flake -> back off
            last_err = f"{url}: {exc}"
        print(f"  overpass retry {attempt + 1}: {last_err}; sleeping {delay:.0f}s", file=sys.stderr)
        time.sleep(delay)
        delay = min(delay * 2, 60)
    raise RuntimeError(f"Overpass failed: {last_err}")


def read_osm(refresh: bool) -> dict:
    pad = 0.004  # fetch slightly wider than the window so polylines continue to the edge
    bb = f"{SOUTH - pad},{WEST - pad},{NORTH + pad},{EAST + pad}"
    q = f"""[out:json][timeout:120];
(
  way({bb})["highway"];
  way({bb})["waterway"];
  way({bb})["natural"="water"];
  relation({bb})["natural"="water"];
  way({bb})["building"];
  way({bb})["power"];
  node({bb})["name"];
  node({bb})["place"];
  way({bb})["landuse"];
  way({bb})["bridge"];
  way({bb})["man_made"];
);
out geom tags;"""
    data = overpass(q, "osm_window.json", refresh)
    roads, waterways, water_areas, buildings, pois, power, landuse, dams = [], [], [], [], [], [], [], []
    for e in data["elements"]:
        tags = e.get("tags", {})
        if e["type"] == "node":
            x, z = to_xz(e["lat"], e["lon"])
            pois.append({"id": e["id"], "name": tags.get("name"), "tags": tags, "xz": [x, z],
                         "inside": abs(x) <= HALF and abs(z) <= HALF})
            continue
        geom = e.get("geometry")
        if not geom:
            if e["type"] == "relation":
                rings = []
                for m in e.get("members", []):
                    if m.get("geometry"):
                        rings.append({"role": m.get("role"), "points": [to_xz(p["lat"], p["lon"]) for p in m["geometry"] if p]})
                water_areas.append({"id": e["id"], "tags": tags, "rings": rings})
            continue
        pts = [list(to_xz(p["lat"], p["lon"])) for p in geom]
        rec = {"id": e["id"], "name": tags.get("name"), "tags": tags, "points": pts}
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
            water_areas.append({"id": e["id"], "tags": tags, "rings": [{"role": "outer", "points": pts}]})
        elif "building" in tags:
            buildings.append(rec)
        elif "power" in tags:
            power.append(rec)
        elif "landuse" in tags:
            landuse.append(rec)
    return {"roads": roads, "waterways": waterways, "water_areas": water_areas, "buildings": buildings,
            "pois": pois, "power": power, "landuse": landuse, "dams": dams}


# --- 4. ESA WorldCover ----------------------------------------------------------------
def read_worldcover() -> np.ndarray:
    with rasterio.open(WORLDCOVER_URL) as ds:
        win = from_bounds(WEST, SOUTH, EAST, NORTH, ds.transform)
        arr = ds.read(1, window=win, out_shape=(COVER_GRID_N, COVER_GRID_N), resampling=Resampling.mode)
    return arr[::-1].copy()


# --- Ghibli palette calibration ------------------------------------------------------
def ghibli_stylize(rgb: np.ndarray, sat_boost: float, lift: float) -> list[float]:
    """Push a measured reflectance colour toward a painterly, saturated, luminous tone.

    Keeps the *measured hue* (Sentinel-2 truth) but enforces a Ghibli-style minimum
    saturation and a luminous lightness band, since dry-season BOA reflectance is greyish.
    """
    import colorsys
    c = np.clip(rgb * 2.6, 0, 1) ** (1 / 2.2)  # exposure + display gamma
    h, l, s = colorsys.rgb_to_hls(*[float(v) for v in c])
    s = min(0.92, max(s * sat_boost, 0.42 + 0.25 * (sat_boost - 1.0)))
    l = min(0.72, max(0.28, l * (1 - lift) + lift * 0.62))
    out = colorsys.hls_to_rgb(h, l, s)
    return [round(float(v), 4) for v in np.clip(out, 0, 1)]


def rgb_hex(c: list[float]) -> str:
    return "#" + "".join(f"{int(round(v * 255)):02x}" for v in c)


def save_png(arr01: np.ndarray, path: Path, scale: int = 4) -> None:
    img = Image.fromarray((np.clip(arr01[::-1], 0, 1) * 255).astype(np.uint8))  # north up
    img = img.resize((img.width * scale, img.height * scale), Image.NEAREST)
    img.save(path)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh-osm", action="store_true")
    args = ap.parse_args()
    CAPTURE_DIR.mkdir(parents=True, exist_ok=True)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)

    print(f"Window: W{WEST:.5f} E{EAST:.5f} S{SOUTH:.5f} N{NORTH:.5f} ({WORLD_SIZE_M:.0f} m square)")

    print("[1/4] Copernicus DEM GLO-30 ...")
    dem = read_dem(DEM_GRID_N, Resampling.cubic)
    audit = read_dem(AUDIT_GRID_N, Resampling.average)
    audit_txt = ascii_matrix(audit, f"Copernicus GLO-30 24x24 audit (50 m/cell), metres a.s.l.; top=N")
    print(audit_txt)

    print("[2/4] Sentinel-2 L2A ...")
    s2 = read_sentinel2()
    item = s2["item"]
    print(f"  scene {item['id']} {item['properties']['datetime']} cloud={item['properties']['eo:cloud_cover']:.3f}%")

    print("[3/4] OpenStreetMap ...")
    osm = read_osm(args.refresh_osm)
    print(f"  roads={len(osm['roads'])} waterways={len(osm['waterways'])} water_areas={len(osm['water_areas'])} "
          f"buildings={len(osm['buildings'])} dams={len(osm['dams'])} pois={len(osm['pois'])}")

    print("[4/4] ESA WorldCover 10 m ...")
    cover = read_worldcover()
    vals, cnts = np.unique(cover, return_counts=True)
    cover_counts = {int(v): int(c) for v, c in zip(vals, cnts)}
    print("  classes:", {WORLDCOVER_NAMES.get(k, k): v for k, v in cover_counts.items()})

    # --- Per-biome Sentinel-2 palette calibration (10 m cover grid == 10 m S2 grid) ---
    rgb = np.stack([s2["refl"]["red"], s2["refl"]["green"], s2["refl"]["blue"]], axis=-1)
    palette = {}
    for cls, (sat, lift) in {10: (1.55, 0.10), 30: (1.6, 0.16), 40: (1.5, 0.18), 50: (1.2, 0.2), 60: (1.2, 0.2), 80: (1.7, 0.08)}.items():
        mask = cover == cls
        if mask.sum() < 4:
            continue
        med = np.median(rgb[mask], axis=0)
        nd = float(np.median(s2["ndvi"][mask]))
        sty = ghibli_stylize(med, sat, lift)
        palette[WORLDCOVER_NAMES[cls]] = {"class": cls, "pixels": int(mask.sum()), "median_reflectance_rgb": [round(float(v), 4) for v in med],
                                          "median_ndvi": round(nd, 3), "ghibli_rgb": sty, "ghibli_hex": rgb_hex(sty)}
    print("  palette:", {k: (v["ghibli_hex"], v["median_ndvi"]) for k, v in palette.items()})

    # Diagnostic rasters
    tc = np.clip((rgb * 3.2) ** (1 / 1.4), 0, 1)
    Image.fromarray((tc[::-1] * 255).astype(np.uint8)).resize((480, 480), Image.LANCZOS).save(CAPTURE_DIR / "phase1_sentinel2_truecolor.png")
    save_png((s2["ndvi"] + 0.2) / 1.1, CAPTURE_DIR / "phase1_sentinel2_ndvi.png")
    dem_norm = (dem - dem.min()) / max(1.0, dem.max() - dem.min())
    save_png(dem_norm, CAPTURE_DIR / "phase1_dem_hillshade_raw.png", scale=6)
    cover_rgb = np.zeros(cover.shape + (3,))
    for cls, col in {10: (0.13, 0.45, 0.2), 20: (0.6, 0.6, 0.2), 30: (0.6, 0.85, 0.35), 40: (0.95, 0.85, 0.35), 50: (0.85, 0.2, 0.2),
                     60: (0.7, 0.65, 0.6), 80: (0.1, 0.4, 0.85), 90: (0.3, 0.7, 0.7)}.items():
        cover_rgb[cover == cls] = col
    Image.fromarray((cover_rgb[::-1] * 255).astype(np.uint8)).resize((480, 480), Image.NEAREST).save(CAPTURE_DIR / "phase1_worldcover.png")

    blueprint = {
        "meta": {
            "region": "Hồ Thủy Điện Na Hang (Tuyên Quang Hydropower Reservoir) — V2",
            "version": 2,
            "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
            "center_lat": CENTER_LAT, "center_lon": CENTER_LON,
            "bbox": {"west": WEST, "east": EAST, "south": SOUTH, "north": NORTH},
            "world_size_m": WORLD_SIZE_M,
            "m_per_deg": {"lat": M_PER_DEG_LAT, "lon": M_PER_DEG_LON},
            "axes": "+X east, -Z north, origin = dam axis centre; grids row0=south col0=west",
        },
        "copernicus_dem": {
            "source": "Copernicus DSM GLO-30 (COG, AWS Open Data) N22 E105",
            "grid_n": DEM_GRID_N, "cell_m": WORLD_SIZE_M / (DEM_GRID_N - 1),
            "elevation_grid_m": [[round(float(v), 1) for v in row] for row in dem],
            "audit_grid_24": [[round(float(v), 1) for v in row] for row in audit],
            "min_m": round(float(dem.min()), 1), "max_m": round(float(dem.max()), 1),
        },
        "sentinel2": {
            "source": "Sentinel-2 L2A via Element84 Earth-Search STAC (AWS COG)",
            "item_id": item["id"], "datetime": item["properties"]["datetime"],
            "cloud_cover_pct": item["properties"]["eo:cloud_cover"],
            "grid_n": S2_GRID_N,
            "ndvi_grid": [[round(float(v), 3) for v in row] for row in s2["ndvi"][::2, ::2]],
            "ndvi_grid_n": S2_GRID_N // 2,
            "biome_palette": palette,
        },
        "esa_worldcover": {
            "source": "ESA WorldCover 10 m 2021 v200 (AWS Open Data)",
            "grid_n": COVER_GRID_N, "class_names": {str(k): v for k, v in WORLDCOVER_NAMES.items()},
            "class_counts": cover_counts,
            "class_grid": [[int(v) for v in row] for row in cover],
        },
        "openstreetmap": osm,
    }
    OUT_JSON.write_text(json.dumps(blueprint, ensure_ascii=False, separators=(",", ":")))
    (CAPTURE_DIR / "phase1_dem_audit_24x24.txt").write_text(audit_txt + "\n")
    print(f"Wrote {OUT_JSON.relative_to(ROOT)} ({OUT_JSON.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
