"""Reusable GIS-to-Unity Region Compiler (`tools/gis_to_unity/compile_region.py`).

Compiles declarative `regions/<slug>/region_spec.yaml` + Earth Observation inputs
(Copernicus GLO-30 DEM, Sentinel-2 L2A NDVI/NDWI, ESA WorldCover 10m, Overpass OSM)
into a deterministic, git/CI-friendly Unity 6 URP + FastAPI v2 region bundle:

  regions/<slug>/bundle/
    ├── terrain_core.raw       (513x513 uint16 LE, row 0 = South -Z, row 512 = North +Z)
    ├── terrain_skirt.raw      (257x257 uint16 LE, 2.4x surrounding karst horizon)
    ├── splatmap_0.png         (512x512 RGBA8: Meadow, Forest, Karst, DrawdownOchre)
    ├── splatmap_1.png         (512x512 RGBA8: Asphalt, Shoulder, Riprap, RiverbankSilt)
    ├── sentinel2_biome.png    (512x512 RGBA8: Gouache ground tint RGB + A=NDVI)
    ├── bathymetry_flow.png    (512x512 RGBA8: R=resDepth, G=riverDepth, BA=flowXZ)
    ├── scatter_density.png    (512x512 RGBA8: Broadleaf, Bamboo/Banana, Grass, Rock)
    ├── world_vectors.json     (Validated WorldVectorsManifest for Unity C# & FastAPI v2)
    └── bundle_diagnostic.png  (North-up 4-panel visual verification chart)
"""

from __future__ import annotations

import argparse
from collections import deque
import copy
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw
import yaml

from tools.gis_to_unity.projection import (
    GeoProjector,
    WarpAxisConfig,
    three_rh_to_unity_lh_xz,
    three_rh_yaw_to_unity_lh_yaw,
    wrap_pi,
)
from tools.gis_to_unity.region_schema import (
    BreezeAndKomorebiManifest,
    BuildingFootprintManifest,
    CameraPresetManifest,
    CameraPresetsSpecManifest,
    CameraStationPoseManifest,
    CoupledMechanicsManifest,
    EcologicalZoneManifest,
    GeoMetaManifest,
    GhibliVfxSpecManifest,
    HillsideTerraceManifest,
    KineticCorridorManifest,
    KineticCorridorsSpecManifest,
    LandmarkAnchorManifest,
    NavEdgeManifest,
    NavGraphManifest,
    NavNodeManifest,
    RegionSpecYaml,
    RiverSplineManifest,
    RoadDeckSpanManifest,
    RoadSplineManifest,
    SharedBladeProfileSpec,
    SharedKomorebiGroveZone,
    SharedKomorebiSpec,
    SharedMeadowClearingZone,
    SharedMeadowPaletteSpec,
    SharedMeadowScatterSpec,
    SharedWildflowerDriftsSpec,
    SharedWindFieldSpec,
    SpillwayProfileManifest,
    SpillwayStationManifest,
    SplineKnot3D,
    WorldVectorsManifest,
)

DEFAULT_BREEZE_KOMOREBI_REL_PATH = (
    "packages/regions/na_hang/ghibli_breeze_and_komorebi.json"
)
DEFAULT_DETAIL_PLACEMENTS_REL_PATH = (
    "packages/regions/na_hang/ghibli_detail_placements.json"
)
DEFAULT_FIELDS_SPEC_REL_PATH = (
    "packages/regions/na_hang/nahang_fields_spec.json"
)
DEFAULT_VIVID_PONDS_REL_PATH = (
    "packages/regions/na_hang/ghibli_vivid_ponds.json"
)
DEFAULT_CAMERA_PRESETS_REL_PATH = (
    "packages/regions/na_hang/camera_presets.json"
)
DEFAULT_COUPLED_MECHANICS_REL_PATH = (
    "packages/regions/na_hang/coupled_mechanics.json"
)
DEFAULT_KINETIC_CORRIDORS_REL_PATH = (
    "packages/regions/na_hang/kinetic_corridors.json"
)
DEFAULT_VILLAGERS_CORNER_REL_PATH = (
    "packages/regions/na_hang/ghibli_villagers_every_corner.json"
)
DEFAULT_VFX_SPEC_REL_PATH = "packages/regions/na_hang/ghibli_vfx_spec.json"

Vec2 = Tuple[float, float]

CORE_RAW_N = 513
SKIRT_RAW_N = 257
TEX_RES = 512
LUT_N = 257


# ============================================================================
# Pure Math & Geometry Helpers
# ============================================================================


def clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def quintic_smooth01(t: float) -> float:
    u = clamp(t, 0.0, 1.0)
    return u * u * u * (u * (u * 6.0 - 15.0) + 10.0)


def quintic_falloff(d: float, width: float) -> float:
    if d <= 0.0:
        return 1.0
    if d >= width or width <= 1e-6:
        return 0.0
    return 1.0 - quintic_smooth01(d / width)


def catmull_rom_1d(p0: float, p1: float, p2: float, p3: float, t: float) -> float:
    t2 = t * t
    t3 = t2 * t
    return 0.5 * (
        2.0 * p1
        + (-p0 + p2) * t
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
    )


def sample_grid_bicubic_south_first(
    grid: np.ndarray, u01: float, v_south01: float
) -> float:
    gh, gw = grid.shape
    fx = clamp(u01, 0.0, 1.0) * (gw - 1)
    fy = clamp(v_south01, 0.0, 1.0) * (gh - 1)
    ix = int(math.floor(fx))
    iy = int(math.floor(fy))
    tx = fx - ix
    ty = fy - iy
    cols = [0.0, 0.0, 0.0, 0.0]
    for m in (-1, 0, 1, 2):
        ry = max(0, min(gh - 1, iy + m))
        row = grid[ry]
        c0 = float(row[max(0, min(gw - 1, ix - 1))])
        c1 = float(row[max(0, min(gw - 1, ix))])
        c2 = float(row[max(0, min(gw - 1, ix + 1))])
        c3 = float(row[max(0, min(gw - 1, ix + 2))])
        cols[m + 1] = catmull_rom_1d(c0, c1, c2, c3, tx)
    return catmull_rom_1d(cols[0], cols[1], cols[2], cols[3], ty)


def sample_grid_bilinear_south_first(
    grid: np.ndarray, u01: float, v_south01: float
) -> float:
    gh, gw = grid.shape
    fx = clamp(u01, 0.0, 1.0) * (gw - 1)
    fy = clamp(v_south01, 0.0, 1.0) * (gh - 1)
    i0 = max(0, min(gw - 2, int(math.floor(fx))))
    j0 = max(0, min(gh - 2, int(math.floor(fy))))
    tx = fx - i0
    ty = fy - j0
    r00 = float(grid[j0, i0])
    r01 = float(grid[j0, i0 + 1])
    r10 = float(grid[j0 + 1, i0])
    r11 = float(grid[j0 + 1, i0 + 1])
    return lerp(lerp(r00, r01, tx), lerp(r10, r11, tx), ty)


def polyline_cum_lengths(pts: Sequence[Vec2]) -> List[float]:
    cum = [0.0]
    for i in range(1, len(pts)):
        cum.append(cum[-1] + math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    return cum


def closest_point_on_polyline_rh(
    x: float, z_rh: float, pts_rh: Sequence[Vec2], cum_len: Sequence[float]
) -> Tuple[float, float, float, float, float, float, float]:
    """Returns `(dist, station, cx, cz_rh, tx, tz_rh, signed_left_ne)` in Three.js RH `(x, z_south)`."""
    best_d2 = float("inf")
    best_station = 0.0
    best_cx = pts_rh[0][0]
    best_cz = pts_rh[0][1]
    best_tx = 1.0
    best_tz = 0.0
    best_left = 0.0
    for i in range(len(pts_rh) - 1):
        ax, az = pts_rh[i]
        bx, bz = pts_rh[i + 1]
        dx = bx - ax
        dz = bz - az
        seg_l2 = dx * dx + dz * dz
        if seg_l2 < 1e-9:
            continue
        t = clamp(((x - ax) * dx + (z_rh - az) * dz) / seg_l2, 0.0, 1.0)
        qx = ax + dx * t
        qz = az + dz * t
        ex = x - qx
        ez = z_rh - qz
        d2 = ex * ex + ez * ez
        if d2 < best_d2:
            best_d2 = d2
            seg_l = math.sqrt(seg_l2)
            best_station = cum_len[i] + t * seg_l
            best_cx = qx
            best_cz = qz
            best_tx = dx / seg_l
            best_tz = dz / seg_l
            best_left = ex * best_tz - ez * best_tx
    return (
        math.sqrt(best_d2),
        best_station,
        best_cx,
        best_cz,
        best_tx,
        best_tz,
        best_left,
    )


def point_in_polygon_2d(x: float, z: float, poly: Sequence[Vec2]) -> bool:
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if ((zi > z) != (zj > z)) and (
            x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi
        ):
            inside = not inside
        j = i
    return inside


def oriented_rounded_rect_dist_rh(
    x: float,
    z_rh: float,
    cx: float,
    cz_rh: float,
    yaw_rh: float,
    half_w: float,
    half_d: float,
    corner_r: float = 10.0,
) -> float:
    c = math.cos(yaw_rh)
    s = math.sin(yaw_rh)
    dx = x - cx
    dz = z_rh - cz_rh
    lx = abs(dx * c - dz * s)
    lz = abs(dx * s + dz * c)
    r = min(corner_r, half_w * 0.45, half_d * 0.45)
    qx = max(lx - (half_w - r), 0.0)
    qz = max(lz - (half_d - r), 0.0)
    return max(0.0, math.hypot(qx, qz) - r)


def compute_signed_distance_grid(
    mask: np.typing.NDArray[np.uint8], step_x: float, step_z: float
) -> np.typing.NDArray[np.float32]:
    """Chamfer 5-7 Euclidean signed distance transform (+ inside mask, - outside mask) in meters."""
    gh, gw = mask.shape
    inf = 1e6
    d_in = np.where(mask > 0, inf, 0.0).astype(np.float32)
    d_out = np.where(mask > 0, 0.0, inf).astype(np.float32)
    diag = math.hypot(step_x, step_z)

    def _sweep(d: np.ndarray) -> None:
        for j in range(gh):
            for i in range(gw):
                v = float(d[j, i])
                if i > 0:
                    v = min(v, float(d[j, i - 1]) + step_x)
                if j > 0:
                    v = min(v, float(d[j - 1, i]) + step_z)
                if i > 0 and j > 0:
                    v = min(v, float(d[j - 1, i - 1]) + diag)
                if i < gw - 1 and j > 0:
                    v = min(v, float(d[j - 1, i + 1]) + diag)
                d[j, i] = v
        for j in range(gh - 1, -1, -1):
            for i in range(gw - 1, -1, -1):
                v = float(d[j, i])
                if i < gw - 1:
                    v = min(v, float(d[j, i + 1]) + step_x)
                if j < gh - 1:
                    v = min(v, float(d[j + 1, i]) + step_z)
                if i < gw - 1 and j < gh - 1:
                    v = min(v, float(d[j + 1, i + 1]) + diag)
                if i > 0 and j < gh - 1:
                    v = min(v, float(d[j + 1, i - 1]) + diag)
                d[j, i] = v

    _sweep(d_in)
    _sweep(d_out)
    half_step = 0.25 * (step_x + step_z)
    return np.where(mask > 0, d_in - half_step, -(d_out - half_step)).astype(np.float32)


def sample_lut_rh(
    grid_rh: np.ndarray, world_w: float, world_d: float, x: float, z_rh: float
) -> float:
    gh, gw = grid_rh.shape
    u = clamp(((x + world_w * 0.5) / world_w) * (gw - 1), 0.0, gw - 1.0001)
    v = clamp(((z_rh + world_d * 0.5) / world_d) * (gh - 1), 0.0, gh - 1.0001)
    i = int(math.floor(u))
    j = int(math.floor(v))
    fu = u - i
    fv = v - j
    a = float(grid_rh[j, i])
    b = float(grid_rh[j, i + 1])
    c = float(grid_rh[j + 1, i])
    d = float(grid_rh[j + 1, i + 1])
    return (a * (1.0 - fu) + b * fu) * (1.0 - fv) + (c * (1.0 - fu) + d * fu) * fv


# ============================================================================
# Landmark Metadata Mapping (Prefabs, Roles & Affordances)
# ============================================================================

LANDMARK_METADATA: Dict[str, Dict[str, Any]] = {
    "cfrd_dam": {
        "role": "hydro_station",
        "prefab_key": "Arch_CFRDDam_Main",
        "seating_mode": "terrain",
        "affordances": [
            "inspect CFRD dam crest telemetry",
            "monitor reservoir water level",
            "walk across the panoramic dam crest",
        ],
    },
    "spillway_chute": {
        "role": "hydro_station",
        "prefab_key": "Arch_SpillwayChute_Gates",
        "seating_mode": "terrain",
        "affordances": [
            "check 4-bay Tainter radial floodgates",
            "monitor ski-jump spillway discharge",
        ],
    },
    "dividing_mole": {
        "role": "lookout_pavilion",
        "prefab_key": "Arch_DividingMole_Wall",
        "seating_mode": "terrain",
        "affordances": [
            "observe plunge pool mist rainbow",
            "inspect tailrace training wall",
        ],
    },
    "powerhouse": {
        "role": "hydro_station",
        "prefab_key": "Arch_TurbinePowerhouse_342MW",
        "seating_mode": "terrain",
        "affordances": [
            "inspect turbine hall telemetry",
            "monitor 342 MW Francis generator output",
            "check spillway floodgates",
        ],
    },
    "substation_220kv": {
        "role": "hydro_station",
        "prefab_key": "Arch_Substation_220kV",
        "seating_mode": "terrain",
        "affordances": [
            "inspect 220kV switchyard transformers",
            "log high-voltage grid dispatch",
        ],
    },
    "gam_river_bridge": {
        "role": "lookout_pavilion",
        "prefab_key": "Arch_SongGamBridge_QL279",
        "seating_mode": "terrain",
        "affordances": [
            "cross Cầu Sông Gâm along QL279",
            "watch wooden sampans below on Sông Gâm",
        ],
    },
    "la_ca_quan_cafe": {
        "role": "cafe",
        "prefab_key": "Arch_LaCaQuan_RiversideCafe",
        "seating_mode": "terrain",
        "affordances": [
            "enjoy Na Hang mountain coffee",
            "chat with travelers on the riverside terrace",
            "listen to Đàn Tính melodies under warm lanterns",
        ],
    },
    "na_hang_camping": {
        "role": "town_hall",
        "prefab_key": "Arch_NaHangCamping_Meadow",
        "seating_mode": "terrain",
        "affordances": [
            "coordinate Nà Hang community events",
            "gather around the riverside meadow camp",
            "review Tuyên Quang eco-tourism plans",
        ],
    },
    "hao_nam_pier": {
        "role": "marina_pavilion",
        "prefab_key": "Arch_HaoNamPier_Landing",
        "seating_mode": "reservoir_water",
        "affordances": [
            "welcome eco-tourists at Bến Thuyền Hào Nam",
            "prepare DU LỊCH NA HANG boat departures",
            "admire emerald karst coves",
        ],
    },
    "lang_chai_floating_village": {
        "role": "marina_pavilion",
        "prefab_key": "Arch_LangChai_FloatingRaft",
        "seating_mode": "reservoir_water",
        "affordances": [
            "prepare fresh Sông Gâm fish dishes on the floating raft",
            "mend fishing nets in the northern cove",
        ],
    },
    "be_ca_fish_cages": {
        "role": "marina_pavilion",
        "prefab_key": "Arch_BeCa_AquacultureCages",
        "seating_mode": "reservoir_water",
        "affordances": [
            "feed Cá Lăng & Cá Bỗng in floating bamboo cages",
            "check pontoon moorings on the reservoir",
        ],
    },
    "tay_homestead_west_1": {
        "role": "homestay",
        "prefab_key": "Arch_TayStiltHouse_Loom",
        "seating_mode": "terrain",
        "affordances": [
            "weave traditional Tày indigo brocade",
            "host highland homestay guests",
            "prepare Shan Tuyết tea on the stilt veranda",
        ],
    },
    "tay_homestead_west_2": {
        "role": "homestay",
        "prefab_key": "Arch_TayStiltHouse_Distillery",
        "seating_mode": "terrain",
        "affordances": [
            "distill traditional Rượu Men Lá",
            "dry forest herbs in bamboo trays",
            "play Đàn Tính on the timber porch",
        ],
    },
    "tay_homestead_west_3": {
        "role": "cottage",
        "prefab_key": "Arch_TayStiltHouse_Tile",
        "seating_mode": "terrain",
        "affordances": [
            "tend hillside Shan Tuyết tea bushes",
            "read by the warm stilt-house window",
            "rest and recharge",
        ],
    },
    "tay_homestead_west_4": {
        "role": "cottage",
        "prefab_key": "Arch_TayStiltHouse_Thatch",
        "seating_mode": "terrain",
        "affordances": [
            "overlook Hào Nam cove from the ridge veranda",
            "tend highland bees and orchard trees",
        ],
    },
    "tay_homestead_south_1": {
        "role": "farmhouse",
        "prefab_key": "Arch_TayStiltHouse_Waterwheel",
        "seating_mode": "terrain",
        "affordances": [
            "tend Sông Gâm valley rice & orchard terraces",
            "maintain bamboo Cọn nước irrigation wheel",
            "harvest valley crops",
        ],
    },
    "tay_homestead_south_2": {
        "role": "farmhouse",
        "prefab_key": "Arch_TayStiltHouse_Thatch",
        "seating_mode": "terrain",
        "affordances": [
            "dry golden corn on the courtyard rack",
            "tend banana & bamboo garden",
        ],
    },
    "tay_homestead_south_3": {
        "role": "bakery",
        "prefab_key": "Arch_TayBridgehead_ShopHouse",
        "seating_mode": "terrain",
        "affordances": [
            "bake warm artisan bread & bánh ngô",
            "brew highland herbal tea for QL279 travelers",
            "arrange fresh pastries on the wooden cart",
        ],
    },
    "se_dam_viewpoint": {
        "role": "temple",
        "prefab_key": "Arch_SEDamOverlook_Pavilion",
        "seating_mode": "terrain",
        "affordances": [
            "offer incense at the mountain overlook shrine",
            "sketch panoramic views of Hồ Thủy Điện Tuyên Quang",
            "tend stone courtyard lanterns",
        ],
    },
    "forested_eastern_island": {
        "role": "lookout_pavilion",
        "prefab_key": "Arch_EasternIsland_SanctuaryMarker",
        "seating_mode": "terrain",
        "affordances": [
            "observe Tonkin snub-nosed monkeys in the canopy",
            "survey emerald reservoir drawdown cliffs",
        ],
    },
    "diem_cau_ca_fishing_spot": {
        "role": "lookout_pavilion",
        "prefab_key": "Arch_FishingCove_BambooJetty",
        "seating_mode": "terrain",
        "affordances": [
            "cast bamboo fishing rod in the quiet reed cove",
            "listen to morning birds across the southern bay",
        ],
    },
}


# ============================================================================
# Cross-Engine Ghibli Breeze & Komorebi Compiler (Three.js RH -> Unity LH)
# ============================================================================


def compile_breeze_and_komorebi_manifest(
    spec_json_path: Path,
    sample_height_u: Optional[Callable[[float, float], float]] = None,
) -> BreezeAndKomorebiManifest:
    """Loads canonical Three.js RH `ghibli_breeze_and_komorebi.json` and flips Z-handedness
    (`z_unity = -z_three`, `windDirUnityZ = -windDirThreeZ`) for Left-Handed Unity 6 (`+Z = North`).
    """
    if not spec_json_path.exists():
        raise FileNotFoundError(
            f"Shared Breeze & Komorebi JSON spec not found at {spec_json_path}"
        )

    raw_source = BreezeAndKomorebiManifest.model_validate_json(
        spec_json_path.read_text(encoding="utf-8")
    )

    is_three_rh = raw_source.coordinateSystem == "three_right_handed_y_up"

    def flip_xz(x_in: float, z_in: float) -> Tuple[float, float]:
        if is_three_rh:
            ux, uz = three_rh_to_unity_lh_xz(x_in, z_in)
            return (round(ux, 4), round(uz, 4))
        return (round(x_in, 4), round(z_in, 4))

    wf_src = raw_source.windField
    wind_dx_u, wind_dz_u = flip_xz(wf_src.defaultDirXZ[0], wf_src.defaultDirXZ[1])
    compiled_wind = SharedWindFieldSpec(
        warpSpatialFreq=wf_src.warpSpatialFreq,
        warpTimeFreq=wf_src.warpTimeFreq,
        warpAmp=wf_src.warpAmp,
        primarySpatialFreq=wf_src.primarySpatialFreq,
        primaryTimeFreq=wf_src.primaryTimeFreq,
        secondarySpatialFreq=wf_src.secondarySpatialFreq,
        secondaryTimeFreq=wf_src.secondaryTimeFreq,
        secondaryCrossFreq=wf_src.secondaryCrossFreq,
        microSpatialFreq=wf_src.microSpatialFreq,
        microTimeFreq=wf_src.microTimeFreq,
        microCrossFreq=wf_src.microCrossFreq,
        primaryWeight=wf_src.primaryWeight,
        secondaryWeight=wf_src.secondaryWeight,
        baseGustFloor=wf_src.baseGustFloor,
        gustSwellGain=wf_src.gustSwellGain,
        microFlutterGain=wf_src.microFlutterGain,
        minWindStrength=wf_src.minWindStrength,
        defaultDirXZ=(wind_dx_u, wind_dz_u),
        defaultDirX=wind_dx_u,
        defaultDirZ=wind_dz_u,
        clearWindStrength=wf_src.clearWindStrength,
        sunnyBreezeWindStrength=wf_src.sunnyBreezeWindStrength,
        gustCrestSheenHex=wf_src.gustCrestSheenHex,
        gustCrestSheenStrength=wf_src.gustCrestSheenStrength,
        steadyPrevailingLeanM=wf_src.steadyPrevailingLeanM,
        grassQuadraticBendM=wf_src.grassQuadraticBendM,
        grassForeshortenRatio=wf_src.grassForeshortenRatio,
        cloudShadowScale=wf_src.cloudShadowScale,
        cloudShadowSpeed=wf_src.cloudShadowSpeed,
        cloudShadowStrength=wf_src.cloudShadowStrength,
        cloudShadowCoolTintHex=wf_src.cloudShadowCoolTintHex,
    )

    mp_src = raw_source.meadowPalette
    compiled_palette = SharedMeadowPaletteSpec(
        rootViridianHex=mp_src.rootViridianHex,
        troughEmeraldHex=mp_src.troughEmeraldHex,
        midMeadowHex=mp_src.midMeadowHex,
        lushMeadowHex=mp_src.lushMeadowHex,
        gustCrestSheenHex=mp_src.gustCrestSheenHex,
        rimTipHex=mp_src.rimTipHex,
    )

    bp_src = raw_source.bladeProfile
    compiled_blade_profile = SharedBladeProfileSpec(
        highMaxGrassTufts=bp_src.highMaxGrassTufts,
        bladesPerTuft=bp_src.bladesPerTuft,
        bladeSegments=bp_src.bladeSegments,
        bladeBaseWidthM=bp_src.bladeBaseWidthM,
        bladeHeightMinM=bp_src.bladeHeightMinM,
        bladeHeightMaxM=bp_src.bladeHeightMaxM,
        steadyPrevailingLeanM=bp_src.steadyPrevailingLeanM,
        grassQuadraticBendM=bp_src.grassQuadraticBendM,
        grassForeshortenRatio=bp_src.grassForeshortenRatio,
        normalTransferUpBlend=bp_src.normalTransferUpBlend,
        terrainNormalUpMix=bp_src.terrainNormalUpMix,
    )

    wd_src = raw_source.wildflowerDrifts
    df_x = round(float(wd_src.driftFreqXZ[0]), 5)
    df_z = round(float(wd_src.driftFreqXZ[1]), 5)
    compiled_wildflower_drifts = SharedWildflowerDriftsSpec(
        driftFreqXZ=(df_x, df_z),
        driftFreqX=df_x,
        driftFreqZ=df_z,
        crestThreshold=wd_src.crestThreshold,
        salmonSwathThreshold=wd_src.salmonSwathThreshold,
        crestWhiteHex=wd_src.crestWhiteHex,
        salmonRoseHex=wd_src.salmonRoseHex,
        salmonCosmosHex=wd_src.salmonCosmosHex,
        coralPeachHex=wd_src.coralPeachHex,
        buttercupHex=wd_src.buttercupHex,
        scarletPoppyHex=wd_src.scarletPoppyHex,
        violetLupineHex=wd_src.violetLupineHex,
        daylilyOrangeHex=wd_src.daylilyOrangeHex,
        whiteTipHeightScale=wd_src.whiteTipHeightScale,
    )

    ms_src = raw_source.meadowScatter
    compiled_clearings: List[SharedMeadowClearingZone] = []
    for c in ms_src.meadowClearings:
        cx_u, cz_u = flip_xz(c.center[0], c.center[1])
        compiled_clearings.append(
            SharedMeadowClearingZone(
                id=c.id,
                label=c.label,
                center=(cx_u, cz_u),
                centerX=cx_u,
                centerZ=cz_u,
                innerRadiusM=c.innerRadiusM,
                outerRadiusM=c.outerRadiusM,
                grassDensity=c.grassDensity,
            )
        )
    compiled_meadow_scatter = SharedMeadowScatterSpec(
        highMaxGrassTufts=ms_src.highMaxGrassTufts,
        balancedScale=ms_src.balancedScale,
        fastScale=ms_src.fastScale,
        wildflowerRatio=ms_src.wildflowerRatio,
        wildflowerPigmentsHex=list(ms_src.wildflowerPigmentsHex),
        meadowClearings=compiled_clearings,
    )

    km_src = raw_source.komorebi
    compiled_groves: List[SharedKomorebiGroveZone] = []
    for g in km_src.komorebiGroves:
        gx_u, gz_u = flip_xz(g.center[0], g.center[1])
        ground_y: Optional[float] = None
        canopy_y: Optional[float] = None
        if sample_height_u is not None:
            ground_y = round(float(sample_height_u(gx_u, gz_u)), 2)
            canopy_y = round(ground_y + g.crownHeightOffsetM, 2)
        compiled_groves.append(
            SharedKomorebiGroveZone(
                id=g.id,
                landmarkName=g.landmarkName,
                center=(gx_u, gz_u),
                centerX=gx_u,
                centerZ=gz_u,
                groundY=ground_y,
                canopyAnchorY=canopy_y,
                radiusM=g.radiusM,
                crownHeightOffsetM=g.crownHeightOffsetM,
                crownRadiusM=g.crownRadiusM,
                shaftCount=g.shaftCount,
                kind=g.kind,
                intensityBoost=g.intensityBoost,
            )
        )
    compiled_komorebi = SharedKomorebiSpec(
        maxShaftsHigh=km_src.maxShaftsHigh,
        balancedScale=km_src.balancedScale,
        fastScale=km_src.fastScale,
        pollenMoteCount=km_src.pollenMoteCount,
        fresnelPower=km_src.fresnelPower,
        leafShutterScrollSpeed=km_src.leafShutterScrollSpeed,
        groundDappleScale=km_src.groundDappleScale,
        tyndallMistBoost=km_src.tyndallMistBoost,
        rainSuppressionScale=km_src.rainSuppressionScale,
        nearFadeStartM=km_src.nearFadeStartM,
        nearFadeEndM=km_src.nearFadeEndM,
        dayColorHex=km_src.dayColorHex,
        dayTipHex=km_src.dayTipHex,
        goldenSunsetColorHex=km_src.goldenSunsetColorHex,
        goldenSunsetTipHex=km_src.goldenSunsetTipHex,
        dawnColorHex=km_src.dawnColorHex,
        komorebiGroves=compiled_groves,
    )

    return BreezeAndKomorebiManifest(
        schemaVersion=raw_source.schemaVersion,
        coordinateSystem="unity_left_handed_y_up",
        referenceWorldWidthM=raw_source.referenceWorldWidthM,
        referenceWorldDepthM=raw_source.referenceWorldDepthM,
        windField=compiled_wind,
        meadowPalette=compiled_palette,
        bladeProfile=compiled_blade_profile,
        wildflowerDrifts=compiled_wildflower_drifts,
        meadowScatter=compiled_meadow_scatter,
        komorebi=compiled_komorebi,
    )


def _negate_flat_xz_pairs_in_place(flat_coords: List[float]) -> None:
    """Negates every odd-indexed Z coordinate in a packed `[x0, z0, x1, z1, ...]` array."""
    for idx in range(1, len(flat_coords), 2):
        flat_coords[idx] = round(-float(flat_coords[idx]), 4)


def compile_vivid_ponds_for_unity(spec_json_path: Path) -> Dict[str, Any]:
    """Loads canonical RH `ghibli_vivid_ponds.json`, strips ponds flagged
    `unitySkipInMeshPass`, and converts coordinates ONCE from Three.js RH to Unity LH
    (`z_u = -z_three`, `yaw_u = -yaw_three`, `dirXZ_u = [x, -z]`, angles negated).
    """
    raw = json.loads(spec_json_path.read_text(encoding="utf-8"))
    out = copy.deepcopy(raw)
    is_three_rh = out.get("coordinateSystem", "three_right_handed_y_up") == "three_right_handed_y_up"

    kept_ponds: List[Dict[str, Any]] = []
    for pond in out.get("ponds", []):
        if pond.get("unitySkipInMeshPass"):
            continue
        p = copy.deepcopy(pond)
        p.pop("unitySkipInMeshPass", None)
        if is_three_rh:
            cx, cz = p.get("centerXZ", [0.0, 0.0])
            ux, uz = three_rh_to_unity_lh_xz(float(cx), float(cz))
            p["centerXZ"] = [round(ux, 4), round(uz, 4)]
            p["yawRad"] = round(-float(p.get("yawRad", 0.0)), 6)
            dx, dz = p.get("currentDirXZ", [1.0, 0.0])
            fx, fz = three_rh_to_unity_lh_xz(float(dx), float(dz))
            p["currentDirXZ"] = [round(fx, 4), round(fz, 4)]
            p["celShadowAngleRad"] = round(-float(p.get("celShadowAngleRad", 0.0)), 6)
            if isinstance(p.get("weir"), dict) and "upstreamAngleRad" in p["weir"]:
                p["weir"]["upstreamAngleRad"] = round(
                    -float(p["weir"]["upstreamAngleRad"]), 6
                )
            for log in p.get("driftwoodLogs", []):
                ox, oz = log.get("localOffsetXZ", [0.0, 0.0])
                lu_x, lu_z = three_rh_to_unity_lh_xz(float(ox), float(oz))
                log["localOffsetXZ"] = [round(lu_x, 4), round(lu_z, 4)]
                log["yawRad"] = round(-float(log.get("yawRad", 0.0)), 6)
        kept_ponds.append(p)

    out["ponds"] = kept_ponds

    if is_three_rh:
        for shoal in out.get("slackwaterShoals", []):
            cx, cz = shoal.get("centerXZ", [0.0, 0.0])
            ux, uz = three_rh_to_unity_lh_xz(float(cx), float(cz))
            shoal["centerXZ"] = [round(ux, 4), round(uz, 4)]
            if "yawRad" in shoal:
                shoal["yawRad"] = round(-float(shoal["yawRad"]), 6)
        for angler in out.get("mooredSampanAnglers", []):
            px, pz = angler.get("posXZ", [0.0, 0.0])
            ux, uz = three_rh_to_unity_lh_xz(float(px), float(pz))
            angler["posXZ"] = [round(ux, 4), round(uz, 4)]
            if "yawRad" in angler:
                angler["yawRad"] = round(-float(angler["yawRad"]), 6)
            bx, bz = angler.get("bobberOffsetXZ", [2.5, 0.0])
            ubx, ubz = three_rh_to_unity_lh_xz(float(bx), float(bz))
            angler["bobberOffsetXZ"] = [round(ubx, 4), round(ubz, 4)]

    out["coordinateSystem"] = "unity_left_handed_y_up"
    out["unityHandednessRule"] = (
        "Pre-converted ONCE by tools/gis_to_unity/compile_region.py "
        "(x_unity = x_three, y_unity = y_three, z_unity = -z_three, "
        "yaw_unity = -yaw_three, angles & flow/local Z negated); "
        "DO NOT re-flip when coordinateSystem == unity_left_handed_y_up."
    )
    return out


def compile_villagers_every_corner_for_unity(spec_json_path: Path) -> Dict[str, Any]:
    """Loads canonical RH `ghibli_villagers_every_corner.json` and converts every
    villager's patrol waypoints ONCE from Three.js RH to Unity LH (`z_u = -z_three`).
    """
    raw = json.loads(spec_json_path.read_text(encoding="utf-8"))
    out = copy.deepcopy(raw)
    is_three_rh = (
        out.get("coordinateSystem", "three_right_handed_y_up")
        == "three_right_handed_y_up"
    )
    if is_three_rh:
        for v in out.get("villagers", []):
            pts = v.get("waypointsXZ", [])
            if isinstance(pts, list):
                converted_pts = []
                for pt in pts:
                    if isinstance(pt, list) and len(pt) >= 2:
                        ux, uz = three_rh_to_unity_lh_xz(float(pt[0]), float(pt[1]))
                        converted_pts.append([round(ux, 4), round(uz, 4)])
                v["waypointsXZ"] = converted_pts
    out["coordinateSystem"] = "unity_left_handed_y_up"
    out["unityHandednessRule"] = (
        "Pre-converted ONCE by tools/gis_to_unity/compile_region.py "
        "(x_unity = x_three, z_unity = -z_three); DO NOT double-flip when "
        "coordinateSystem == unity_left_handed_y_up."
    )
    return out


def compile_vfx_spec_for_unity(spec_json_path: Path) -> Dict[str, Any]:
    """Loads canonical RH `ghibli_vfx_spec.json`, validates its schema, and performs an
    idempotent single-pass RH -> Unity LH conversion (`z -> -z`, `yawRad -> -yawRad`),
    preserving any explicit `unityPosXYZ` override (e.g. `forge_chimney`).
    """
    raw = json.loads(spec_json_path.read_text(encoding="utf-8"))
    GhibliVfxSpecManifest.model_validate(raw)
    out = copy.deepcopy(raw)
    is_three_rh = (
        out.get("coordinateSystem", "three_right_handed_y_up")
        == "three_right_handed_y_up"
    )

    def _convert_xyz_list(xyz: Sequence[float]) -> List[float]:
        ux, uz = three_rh_to_unity_lh_xz(float(xyz[0]), float(xyz[2]))
        return [round(ux, 4), round(float(xyz[1]), 4), round(uz, 4)]

    if is_three_rh:
        for group_key in ("woodsmokeEmitters", "campfireEmitters", "lanternHaloAnchors"):
            for item in out.get(group_key, []):
                unity_override = item.get("unityPosXYZ")
                if isinstance(unity_override, list) and len(unity_override) >= 3:
                    preserved = [
                        round(float(unity_override[0]), 4),
                        round(float(unity_override[1]), 4),
                        round(float(unity_override[2]), 4),
                    ]
                    item["unityPosXYZ"] = preserved
                    item["posXYZ"] = list(preserved)
                else:
                    pos = item.get("posXYZ")
                    if isinstance(pos, list) and len(pos) >= 3:
                        item["posXYZ"] = _convert_xyz_list(pos)

        for zone in out.get("petalAndLeafZones", []):
            center = zone.get("centerXZ")
            if isinstance(center, list) and len(center) >= 2:
                ux, uz = three_rh_to_unity_lh_xz(float(center[0]), float(center[1]))
                zone["centerXZ"] = [round(ux, 4), round(uz, 4)]

        for ribbon in out.get("valleyMistRibbons", []):
            pos = ribbon.get("posXYZ")
            if isinstance(pos, list) and len(pos) >= 3:
                ribbon["posXYZ"] = _convert_xyz_list(pos)
            if "yawRad" in ribbon:
                ribbon["yawRad"] = round(-float(ribbon["yawRad"]), 6)

        spillway_spray = out.get("spillwaySprayAnchor")
        if isinstance(spillway_spray, dict):
            for key in ("lipPosXYZ", "impactPosXYZ"):
                vec = spillway_spray.get(key)
                if isinstance(vec, list) and len(vec) >= 3:
                    spillway_spray[key] = _convert_xyz_list(vec)

    out["coordinateSystem"] = "unity_left_handed_y_up"
    out["unityHandednessRule"] = (
        "Pre-converted ONCE by tools/gis_to_unity/compile_region.py "
        "(x_unity = x_three, y_unity = y_three, z_unity = -z_three, "
        "yawRad_unity = -yawRad_three; explicit unityPosXYZ overrides preserved); "
        "DO NOT re-flip when coordinateSystem == unity_left_handed_y_up."
    )
    return out


def compile_detail_placements_for_unity(spec_json_path: Path) -> Dict[str, Any]:
    """Loads canonical RH `ghibli_detail_placements.json` and emits pre-converted
    Unity LH coordinates (`z -> -z`, `yawRad -> -yawRad`) with
    `coordinateSystem = "unity_left_handed_y_up"`.
    """
    raw = json.loads(spec_json_path.read_text(encoding="utf-8"))
    out = copy.deepcopy(raw)
    is_three_rh = out.get("coordinateSystem", "three_right_handed_y_up") == "three_right_handed_y_up"

    if is_three_rh:
        for bridge in out.get("bridgeDecks", []):
            bridge["az"] = round(-float(bridge.get("az", 0.0)), 4)
            bridge["bz"] = round(-float(bridge.get("bz", 0.0)), 4)
        for road in out.get("roadCorridors", []):
            pts = road.get("pointsXZ")
            if isinstance(pts, list):
                _negate_flat_xz_pairs_in_place(pts)
        for circle in out.get("waterAvoidCircles", []):
            circle["z"] = round(-float(circle.get("z", 0.0)), 4)
        for box in out.get("exclusionBoxes", []):
            box["z"] = round(-float(box.get("z", 0.0)), 4)
            box["yawRad"] = round(-float(box.get("yawRad", 0.0)), 6)
        for zone in out.get("botanicalZones", []):
            zone["centerZ"] = round(-float(zone.get("centerZ", 0.0)), 4)
            zone["yawRad"] = round(-float(zone.get("yawRad", 0.0)), 6)
            wpts = zone.get("waypointsXZ")
            if isinstance(wpts, list):
                _negate_flat_xz_pairs_in_place(wpts)
        for hero in out.get("heroPlacements", []):
            hero["z"] = round(-float(hero.get("z", 0.0)), 4)
            hero["yawRad"] = round(-float(hero.get("yawRad", 0.0)), 6)
        for line in out.get("utilityPoleLines", []):
            sockets = line.get("socketsLocalXYZ")
            if isinstance(sockets, list):
                for s_idx in range(2, len(sockets), 3):
                    sockets[s_idx] = round(-float(sockets[s_idx]), 4)
            for pole in line.get("poles", []):
                pole["z"] = round(-float(pole.get("z", 0.0)), 4)
                pole["yawRad"] = round(-float(pole.get("yawRad", 0.0)), 6)

    out["coordinateSystem"] = "unity_left_handed_y_up"
    out["unityHandednessRule"] = (
        "Pre-converted ONCE by tools/gis_to_unity/compile_region.py "
        "(x_unity = x_three, y_unity = y_three, z_unity = -z_three, "
        "yaw_unity = -yaw_three); DO NOT flip Z or yaw again when "
        "coordinateSystem == unity_left_handed_y_up."
    )
    return out


def _flip_bbox_xz_to_unity(bbox: Sequence[float]) -> List[float]:
    """Converts `[minX, minZ_three, maxX, maxZ_three]` into `[minX, -maxZ_three, maxX, -minZ_three]`."""
    return [
        round(float(bbox[0]), 4),
        round(-float(bbox[3]), 4),
        round(float(bbox[2]), 4),
        round(-float(bbox[1]), 4),
    ]


def compile_nahang_fields_spec_for_unity(spec_json_path: Path) -> Dict[str, Any]:
    """Loads canonical RH `nahang_fields_spec.json` and converts parcel geometry & zone
    bounding boxes ONCE from Three.js RH to Unity LH (`z_u = -z_three`).
    """
    raw = json.loads(spec_json_path.read_text(encoding="utf-8"))
    out = copy.deepcopy(raw)
    is_three_rh = (
        out.get("coordinateSystem", "three_right_handed_y_up")
        == "three_right_handed_y_up"
    )

    if is_three_rh:
        for zone in out.get("zones", []):
            bbox = zone.get("bboxXZ")
            if isinstance(bbox, list) and len(bbox) == 4:
                zone["bboxXZ"] = _flip_bbox_xz_to_unity(bbox)

        for parcel in out.get("parcels", []):
            for vec_key in ("contourTangentXZ", "centerXZ"):
                vec = parcel.get(vec_key)
                if isinstance(vec, list) and len(vec) >= 2:
                    ux, uz = three_rh_to_unity_lh_xz(float(vec[0]), float(vec[1]))
                    parcel[vec_key] = [round(ux, 4), round(uz, 4)]

            p_bbox = parcel.get("bboxXZ")
            if isinstance(p_bbox, list) and len(p_bbox) == 4:
                parcel["bboxXZ"] = _flip_bbox_xz_to_unity(p_bbox)

            for rail_key in ("upperRailXZ", "lowerRailXZ", "verticesXZ"):
                pts = parcel.get(rail_key)
                if isinstance(pts, list):
                    parcel[rail_key] = [
                        [round(float(pt[0]), 4), round(-float(pt[1]), 4)]
                        for pt in pts
                        if isinstance(pt, list) and len(pt) >= 2
                    ]

            flat_pts = parcel.get("flatVerticesXZ")
            if isinstance(flat_pts, list):
                _negate_flat_xz_pairs_in_place(flat_pts)

    out["coordinateSystem"] = "unity_left_handed_y_up"
    out["unityHandednessRule"] = (
        "Pre-converted ONCE by tools/gis_to_unity/compile_region.py "
        "(x_unity = x_three, y_unity = y_three, z_unity = -z_three, "
        "bboxXZ Z bounds negated and swapped); DO NOT re-flip when "
        "coordinateSystem == unity_left_handed_y_up."
    )
    return out


def _flip_xyz_to_unity(xyz: Sequence[float], is_three_rh: bool) -> Tuple[float, float, float]:
    x = float(xyz[0])
    y = float(xyz[1])
    z = -float(xyz[2]) if is_three_rh else float(xyz[2])
    return (round(x, 2), round(y, 2), round(z, 2))


def compile_camera_presets_spec(
    spec_json_path: Path,
    override_core_presets_lh: Optional[List[CameraPresetManifest]] = None,
) -> Tuple[CameraPresetsSpecManifest, Dict[str, Any]]:
    """Validates canonical `camera_presets.json` and emits pre-converted Unity LH dict."""
    src = CameraPresetsSpecManifest.model_validate_json(
        spec_json_path.read_text(encoding="utf-8")
    )
    is_three_rh = src.coordinateSystem == "three_right_handed_y_up"

    lh_dict = src.model_dump()
    lh_dict["coordinateSystem"] = "unity_left_handed_y_up"
    lh_dict["unityHandednessRule"] = (
        "Pre-converted ONCE by tools/gis_to_unity/compile_region.py "
        "(pos_xyz/target_xyz z_u = -z_three); unityWorkshopLocalViews are already in "
        "Unity workshop local coordinates."
    )

    cfg = lh_dict.get("controllerConfig", {})
    if "overviewDefaultPivot" in cfg:
        cfg["overviewDefaultPivot"] = list(
            _flip_xyz_to_unity(cfg["overviewDefaultPivot"], is_three_rh)
        )

    if override_core_presets_lh is not None:
        lh_dict["presets"] = [p.model_dump() for p in override_core_presets_lh]
    else:
        for p in lh_dict.get("presets", []):
            p["pos_xyz"] = list(_flip_xyz_to_unity(p["pos_xyz"], is_three_rh))
            p["target_xyz"] = list(_flip_xyz_to_unity(p["target_xyz"], is_three_rh))

    for group_key in ("extraPresets", "closeupPresets", "stationPoses"):
        for item in lh_dict.get(group_key, []):
            item["pos_xyz"] = list(_flip_xyz_to_unity(item["pos_xyz"], is_three_rh))
            item["target_xyz"] = list(_flip_xyz_to_unity(item["target_xyz"], is_three_rh))

    for shot in lh_dict.get("cinematicReelShots", []):
        for xyz_key in ("posStart", "posEnd", "targetStart", "targetEnd"):
            if xyz_key in shot:
                shot[xyz_key] = list(_flip_xyz_to_unity(shot[xyz_key], is_three_rh))

    return src, lh_dict


def compile_coupled_mechanics_spec(
    spec_json_path: Path,
) -> Tuple[CoupledMechanicsManifest, Dict[str, Any]]:
    """Validates canonical `coupled_mechanics.json` and emits Unity LH resource dict."""
    src = CoupledMechanicsManifest.model_validate_json(
        spec_json_path.read_text(encoding="utf-8")
    )
    lh_dict = src.model_dump()
    lh_dict["coordinateSystem"] = "unity_left_handed_y_up"
    lh_dict["unityHandednessRule"] = (
        "Validated ONCE by tools/gis_to_unity/compile_region.py. Local workshop axes keep +Z as "
        "front boardwalk in both engines; worldPlacements keep Three RH (-633, 66.2, 226) and "
        "Unity LH (-492, 42.6, -380) separate."
    )
    return src, lh_dict


def compile_kinetic_corridors_manifest(
    spec_json_path: Path,
    roads_manifest: List[RoadSplineManifest],
    projector_rh_fn: Optional[Callable[[float, float], Vec2]] = None,
    reservoir_water_y: float = 92.0,
    tailrace_water_y: float = 42.0,
) -> List[KineticCorridorManifest]:
    """Loads `kinetic_corridors.json` (RH) and bakes Left-Handed Unity `z_u = -z_three`
    corridors for `world_vectors.json`."""
    src = KineticCorridorsSpecManifest.model_validate_json(
        spec_json_path.read_text(encoding="utf-8")
    )
    is_three_rh = src.coordinateSystem == "three_right_handed_y_up"
    roads_by_id = {rd.id: rd for rd in roads_manifest}

    compiled: List[KineticCorridorManifest] = []
    for entry in src.corridors:
        knots_u: List[SplineKnot3D] = []
        if entry.sourceRoadId and entry.sourceRoadId in roads_by_id:
            road_knots = roads_by_id[entry.sourceRoadId].knots
            start_idx = int(len(road_knots) * max(0.0, entry.knotSliceStartFraction))
            knots_u = list(road_knots[start_idx:])
        elif entry.knots:
            knots_u = [
                SplineKnot3D(
                    x=round(float(k.x), 2),
                    y=round(float(k.y), 2),
                    z=round(-float(k.z), 2) if is_three_rh else round(float(k.z), 2),
                    on_deck=k.on_deck,
                    station_m=round(float(k.station_m), 2),
                )
                for k in entry.knots
            ]
        elif entry.realMeterKnotsXZ and projector_rh_fn is not None:
            water_y = (
                reservoir_water_y
                if entry.waterDatum == "reservoir_water_y"
                else tailrace_water_y
            )
            for idx, (rx, rz) in enumerate(entry.realMeterKnotsXZ):
                px, pz_rh = projector_rh_fn(float(rx), float(rz))
                knots_u.append(
                    SplineKnot3D(
                        x=round(px, 2),
                        y=water_y,
                        z=round(-pz_rh, 2),
                        station_m=float(idx * entry.stationStepM),
                    )
                )

        compiled.append(
            KineticCorridorManifest(
                id=entry.id,
                name=entry.name,
                focal_zone=entry.focal_zone,
                closed=entry.closed,
                fillet_radius_m=entry.fillet_radius_m,
                lane_offset_m=entry.lane_offset_m,
                default_speed_mps=entry.default_speed_mps,
                knots=knots_u,
            )
        )
    return compiled


def _ensure_text_asset_meta(asset_path: Path) -> None:
    meta_path = Path(f"{asset_path}.meta")
    if meta_path.exists():
        return
    guid = hashlib.md5(f"FreeGuy/{asset_path.name}".encode("utf-8")).hexdigest()
    meta_path.write_text(
        "fileFormatVersion: 2\n"
        f"guid: {guid}\n"
        "TextScriptImporter:\n"
        "  externalObjects: {}\n"
        "  userData:\n"
        "  assetBundleName:\n"
        "  assetBundleVariant:\n",
        encoding="utf-8",
    )


def _write_json_if_changed(target_path: Path, payload_text: str) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    if target_path.exists() and target_path.read_text(encoding="utf-8") == payload_text:
        return
    target_path.write_text(payload_text, encoding="utf-8")


# ============================================================================
# Core Region Compiler
# ============================================================================


def compile_region_bundle(
    spec_path: Path,
    out_dir: Optional[Path] = None,
    fetch_live: bool = False,
    unity_resources_dir: Optional[Path] = None,
    public_regions_dir: Optional[Path] = None,
) -> WorldVectorsManifest:
    repo_root = Path(__file__).resolve().parents[3]
    spec_data = yaml.safe_load(spec_path.read_text(encoding="utf-8"))
    spec = RegionSpecYaml.model_validate(spec_data)

    bundle_dir = out_dir or (spec_path.parent / "bundle")
    bundle_dir.mkdir(parents=True, exist_ok=True)

    blueprint_path = (
        repo_root / spec.cached_blueprint_json
        if spec.cached_blueprint_json
        else spec_path.parent / "eo_blueprint.json"
    )
    if fetch_live:
        collect_script = (
            repo_root / "packages" / "world-tools" / "na_hang_ghibli" / "collect_map_data.py"
        )
        if collect_script.exists():
            subprocess.run([sys.executable, str(collect_script)], check=True)
    if not blueprint_path.exists():
        raise FileNotFoundError(
            f"EO blueprint JSON not found at {blueprint_path}; run with --fetch-live or configure cached_blueprint_json."
        )

    blueprint = json.loads(blueprint_path.read_text(encoding="utf-8"))

    # Left-handed Unity projector (+X East, +Z North)
    projector_u = GeoProjector(
        center_lat=spec.center_lat,
        center_lon=spec.center_lon,
        world_width_m=spec.world_width_m,
        world_depth_m=spec.world_depth_m,
        mode=spec.projection_mode,
        warp_x=WarpAxisConfig(
            rc=spec.warp_x.rc,
            s_inner=spec.warp_x.s_inner,
            s_outer=spec.warp_x.s_outer,
            knee_m=spec.warp_x.knee_m,
            offset_m=spec.warp_x.offset_m,
        ),
        warp_z=WarpAxisConfig(
            rc=spec.warp_z.rc,
            s_inner=spec.warp_z.s_inner,
            s_outer=spec.warp_z.s_outer,
            knee_m=spec.warp_z.knee_m,
            offset_m=spec.warp_z.offset_m,
        ),
    )

    # Mirror Three.js RH warp (`z_rh = -z_u`, `rz_south = -rz_north`) for exact 1:1 parity
    warp_x_rh = projector_u.warp_x
    warp_z_rh = WarpAxisConfig(
        rc=-spec.warp_z.rc,
        s_inner=spec.warp_z.s_inner,
        s_outer=spec.warp_z.s_outer,
        knee_m=spec.warp_z.knee_m,
        offset_m=-spec.warp_z.offset_m,
    )

    def proj_rh(rx: float, rz_south: float) -> Vec2:
        if spec.projection_mode == "metric_1to1":
            return (rx, rz_south)
        return (warp_x_rh.warp(rx), warp_z_rh.warp(rz_south))

    def unproj_rh(x: float, z_rh: float) -> Vec2:
        if spec.projection_mode == "metric_1to1":
            return (x, z_rh)
        return (warp_x_rh.unwarp(x), warp_z_rh.unwarp(z_rh))

    world_w = spec.world_width_m
    world_d = spec.world_depth_m
    half_w = world_w * 0.5
    half_d = world_d * 0.5
    real_w = float(blueprint["meta"]["real_width_m"])
    real_d = float(blueprint["meta"]["real_depth_m"])
    skirt_w = float(blueprint["meta"]["skirt_width_m"])
    skirt_d = float(blueprint["meta"]["skirt_depth_m"])

    dam_crest_y = spec.hydraulics.dam_crest_y
    reservoir_water_y = spec.hydraulics.reservoir_water_y
    spillway_weir_y = spec.hydraulics.spillway_weir_y
    tailrace_water_y = spec.hydraulics.tailrace_water_y

    dem_core = np.asarray(blueprint["copernicus_dem"]["core_elev_m"], dtype=np.float32)
    dem_skirt = np.asarray(blueprint["copernicus_dem"]["skirt_elev_m"], dtype=np.float32)
    ndvi_grid = np.asarray(blueprint["sentinel2"]["ndvi_grid"], dtype=np.float32)
    water_mask_grid = np.asarray(
        blueprint["sentinel2"]["water_mask_grid"], dtype=np.float32
    )
    cover_grid = np.asarray(blueprint["esa_worldcover"]["class_grid"], dtype=np.int32)
    s2_h, s2_w = ndvi_grid.shape

    def dem_meters_to_stylized_y(elev_m: float) -> float:
        k_below = (reservoir_water_y - tailrace_water_y) / (104.0 - 42.0)
        if elev_m <= 104.0:
            return tailrace_water_y + (elev_m - 42.0) * k_below
        dh = elev_m - 104.0
        return reservoir_water_y + dh * (
            k_below + 0.075 * (1.0 - math.exp(-dh / 85.0))
        )

    def sample_real_dem_m(rx: float, rz_south: float) -> float:
        u_core = (rx + real_w * 0.5) / real_w
        v_south_core = (real_d * 0.5 - rz_south) / real_d
        u_skirt = (rx + skirt_w * 0.5) / skirt_w
        v_south_skirt = (skirt_d * 0.5 - rz_south) / skirt_d
        skirt_elev = sample_grid_bicubic_south_first(dem_skirt, u_skirt, v_south_skirt)
        edge_frac = max(abs(rx) / (real_w * 0.5), abs(rz_south) / (real_d * 0.5))
        if edge_frac >= 0.98:
            return skirt_elev
        core_elev = sample_grid_bicubic_south_first(dem_core, u_core, v_south_core)
        if edge_frac <= 0.82:
            return core_elev
        t = quintic_smooth01((edge_frac - 0.82) / 0.16)
        return lerp(core_elev, skirt_elev, t)

    def sample_natural_base_y_rh(x: float, z_rh: float) -> float:
        rx, rz_s = unproj_rh(x, z_rh)
        return dem_meters_to_stylized_y(sample_real_dem_m(rx, rz_s))

    # --- Dam, Spillway, Dividing Mole & OSM Corridors (in RH, then mirrored cleanly to LH Unity) ---
    dam_waterproof_real_rh: List[Vec2] = [
        (-460.0, -520.0),
        (-250.0, -340.0),
        (-166.39, -271.76),
        (-127.17, -205.93),
        (-89.62, -170.27),
        (-61.45, -149.97),
        (14.76, -118.71),
        (92.36, -123.09),
        (140.67, -100.88),
        (178.23, -45.48),
        (257.75, 63.97),
        (345.01, 188.48),
        (424.54, 309.45),
        (484.28, 401.17),
        (610.0, 545.0),
        (780.0, 720.0),
    ]
    dam_waterproof_barrier_rh = [proj_rh(rx, rz) for rx, rz in dam_waterproof_real_rh]
    dam_waterproof_barrier_cum = polyline_cum_lengths(dam_waterproof_barrier_rh)

    dam_crest_real_rh: List[Vec2] = [
        (-183.51, -282.73),
        (-166.39, -271.76),
        (-127.17, -205.93),
        (-89.62, -170.27),
        (-61.45, -149.97),
        (14.76, -118.71),
        (92.36, -123.09),
        (140.67, -100.88),
        (178.23, -45.48),
        (257.75, 63.97),
        (345.01, 188.48),
        (424.54, 309.45),
        (484.28, 401.17),
    ]
    dam_crest_rh = [proj_rh(rx, rz) for rx, rz in dam_crest_real_rh]
    dam_crest_cum = polyline_cum_lengths(dam_crest_rh)
    dam_crest_total_len = dam_crest_cum[-1]

    dam_waterproof_poly_rh: List[Vec2] = []
    for idx, (px, pz) in enumerate(dam_crest_rh):
        i0 = max(0, idx - 1)
        i1 = min(len(dam_crest_rh) - 1, idx + 1)
        dx = dam_crest_rh[i1][0] - dam_crest_rh[i0][0]
        dz = dam_crest_rh[i1][1] - dam_crest_rh[i0][1]
        ln = math.hypot(dx, dz) or 1.0
        dam_waterproof_poly_rh.append((px + (dz / ln) * 5.5, pz - (dx / ln) * 5.5))

    sp_a = closest_point_on_polyline_rh(*proj_rh(-154.0, -250.0), dam_crest_rh, dam_crest_cum)
    sp_b = closest_point_on_polyline_rh(*proj_rh(-84.0, -166.0), dam_crest_rh, dam_crest_cum)
    spill_station_min = min(sp_a[1], sp_b[1])
    spill_station_max = max(sp_a[1], sp_b[1])

    weir_center_rh = proj_rh(-118.5, -198.0)
    chute_end_rh = proj_rh(-205.0, -58.0)
    plunge_pool_rh = proj_rh(-258.0, 56.0)
    tailrace_merge_rh = proj_rh(-235.0, 315.0)
    chute_dx = chute_end_rh[0] - weir_center_rh[0]
    chute_dz_rh = chute_end_rh[1] - weir_center_rh[1]
    chute_length_m = math.hypot(chute_dx, chute_dz_rh)
    flow_dir_rh: Vec2 = (chute_dx / chute_length_m, chute_dz_rh / chute_length_m)
    weir_axis_dir_rh: Vec2 = (-flow_dir_rh[1], flow_dir_rh[0])

    def sample_chute_y(t_norm: float) -> float:
        t = clamp(t_norm, 0.0, 1.0)
        return spillway_weir_y - (spillway_weir_y - tailrace_water_y) * (
            0.72 * t + 0.28 * t * t
        )

    dividing_mole_real_rh: List[Vec2] = [
        (-150.0, -70.0),
        (-104.0, -52.0),
        (-100.0, -26.0),
        (-108.0, 22.0),
        (-136.0, 136.0),
        (-178.0, 248.0),
        (-214.0, 268.0),
        (-286.0, 265.0),
        (-336.0, 282.0),
        (-256.0, 132.0),
        (-170.0, -36.0),
    ]
    dividing_mole_rh = [proj_rh(rx, rz) for rx, rz in dividing_mole_real_rh]
    mole_center_rh: List[Vec2] = [
        proj_rh(-128.0, -56.0),
        proj_rh(-142.0, -16.0),
        proj_rh(-178.0, 92.0),
        proj_rh(-252.0, 236.0),
        proj_rh(-296.0, 268.0),
    ]
    mole_cum = polyline_cum_lengths(mole_center_rh)

    osm_river_polys_rh: List[List[Vec2]] = []
    for wa in blueprint["openstreetmap"]["water_areas"]:
        for ring in wa["rings"]:
            if ring.get("role") != "inner" and len(ring["points"]) >= 4:
                osm_river_polys_rh.append(
                    [proj_rh(float(p[0]), float(p[1])) for p in ring["points"]]
                )

    osm_roads_by_id: Dict[int, List[Vec2]] = {
        int(r["id"]): [(float(p[0]), float(p[1])) for p in r["points"]]
        for r in blueprint["openstreetmap"]["roads"]
    }

    def chain_real_ways_rh(specs_list: Sequence[Tuple[int, bool]]) -> List[Vec2]:
        out: List[Vec2] = []
        for wid, rev in specs_list:
            raw = osm_roads_by_id.get(wid, [])
            if not raw:
                continue
            pts = list(reversed(raw)) if rev else raw
            for rx, rz in pts:
                w = proj_rh(rx, rz)
                if not out or math.hypot(w[0] - out[-1][0], w[1] - out[-1][1]) > 2.0:
                    out.append(w)
        return out

    ql279_pts_rh = [
        p
        for p in chain_real_ways_rh(
            [
                (942506400, False),
                (1183371528, False),
                (936399261, False),
                (1030713273, False),
                (932657205, True),
                (932657207, True),
                (932657206, True),
                (764079093, True),
            ]
        )
        if (-half_w - 40.0 <= p[0] <= half_w + 40.0 and p[1] <= half_d + 40.0)
    ]

    dam_crest_road_pts_rh: List[Vec2] = [
        proj_rh(585.53, 316.58),
        *chain_real_ways_rh(
            [
                (938727073, True),
                (938726542, True),
                (938726543, True),
                (938726544, True),
            ]
        ),
    ]

    raw_ph_way = chain_real_ways_rh([(764079089, False)])
    powerhouse_road_pts_rh: List[Vec2] = [
        *raw_ph_way[: max(2, len(raw_ph_way) - 4)],
        proj_rh(28.0, -64.0),
        proj_rh(-22.0, -76.0),
    ]
    tran_nhat_duat_pts_rh = chain_real_ways_rh([(932657214, True)])
    pier_access_pts_rh: List[Vec2] = [
        proj_rh(-472.24, -436.23),
        *chain_real_ways_rh([(938722714, False)]),
        proj_rh(62.0, -648.0),
    ]

    ql279_cum_pre = polyline_cum_lengths(ql279_pts_rh)
    dam_crest_road_cum_pre = polyline_cum_lengths(dam_crest_road_pts_rh)
    powerhouse_road_cum_pre = polyline_cum_lengths(powerhouse_road_pts_rh)
    tran_nhat_duat_cum_pre = polyline_cum_lengths(tran_nhat_duat_pts_rh)
    pier_access_cum_pre = polyline_cum_lengths(pier_access_pts_rh)

    gam_portal_east_rh = proj_rh(-960.27, 697.98)
    gam_portal_west_rh = proj_rh(-1024.39, 543.86)
    gam_hit_a = closest_point_on_polyline_rh(
        gam_portal_east_rh[0], gam_portal_east_rh[1], ql279_pts_rh, ql279_cum_pre
    )
    gam_hit_b = closest_point_on_polyline_rh(
        gam_portal_west_rh[0], gam_portal_west_rh[1], ql279_pts_rh, ql279_cum_pre
    )
    gam_bridge_s0 = max(0.0, min(gam_hit_a[1], gam_hit_b[1]) - 4.0)
    gam_bridge_s1 = min(ql279_cum_pre[-1], max(gam_hit_a[1], gam_hit_b[1]) + 4.0)

    cfrd_rockfill_spine_rh: List[Vec2] = [
        dam_crest_rh[5],
        dam_crest_rh[6],
        dam_crest_rh[7],
        dam_crest_rh[-1],
    ]
    cfrd_rockfill_cum = polyline_cum_lengths(cfrd_rockfill_spine_rh)
    cfrd_rockfill_len = cfrd_rockfill_cum[-1] or 1.0

    def cfrd_rockfill_station_and_down_rh(
        x: float, z_rh: float
    ) -> Tuple[float, float, float]:
        """Returns `(cf_dist, cf_axial_station, cf_down)` with unclamped axial station."""
        cf_dist, cf_st, _, _, cf_tx, cf_tz, cf_left = closest_point_on_polyline_rh(
            x, z_rh, cfrd_rockfill_spine_rh, cfrd_rockfill_cum
        )
        if cf_st <= 0.001:
            cf_axial = (
                (x - cfrd_rockfill_spine_rh[0][0]) * cf_tx
                + (z_rh - cfrd_rockfill_spine_rh[0][1]) * cf_tz
            )
        elif cf_st >= cfrd_rockfill_len - 0.001:
            cf_axial = cfrd_rockfill_len + (
                (x - cfrd_rockfill_spine_rh[-1][0]) * cf_tx
                + (z_rh - cfrd_rockfill_spine_rh[-1][1]) * cf_tz
            )
        else:
            cf_axial = cf_st
        return (cf_dist, cf_axial, -cf_left)

    def compute_dam_3d_crest_cap_weight_rh(x: float, z_rh: float) -> float:
        d_dist, d_st, _, _, _, _, d_left = closest_point_on_polyline_rh(
            x, z_rh, dam_crest_rh, dam_crest_cum
        )
        if d_st <= 0.0:
            d_end = math.hypot(x - dam_crest_rh[0][0], z_rh - dam_crest_rh[0][1])
        elif d_st >= dam_crest_total_len:
            d_end = math.hypot(x - dam_crest_rh[-1][0], z_rh - dam_crest_rh[-1][1])
        else:
            d_end = 0.0
        if (
            spill_station_min - 2.0 <= d_st <= spill_station_max + 2.0
            and abs(d_left) <= 16.0
        ):
            return 0.0
        w_poly = quintic_falloff(max(0.0, d_dist - 10.5), 11.5) * quintic_falloff(
            max(0.0, d_end - 6.5), 15.5
        )
        rx_w = x - weir_center_rh[0]
        rz_w = z_rh - weir_center_rh[1]
        s_ch = rx_w * flow_dir_rh[0] + rz_w * flow_dir_rh[1]
        se_lat = -(rx_w * weir_axis_dir_rh[0] + rz_w * weir_axis_dir_rh[1])
        w_nw_wing = (
            0.0
            if abs(se_lat) <= 38.0
            else quintic_falloff(max(0.0, abs(s_ch) - 8.0), 10.0)
            * quintic_falloff(max(0.0, -90.0 - se_lat), 14.0)
            * quintic_falloff(max(0.0, se_lat - 120.0), 14.0)
        )
        cf_dist, cf_st, _, _, _, _, _ = closest_point_on_polyline_rh(
            x, z_rh, cfrd_rockfill_spine_rh, cfrd_rockfill_cum
        )
        if cf_st <= 0.0:
            cf_end = math.hypot(
                x - cfrd_rockfill_spine_rh[0][0], z_rh - cfrd_rockfill_spine_rh[0][1]
            )
        elif cf_st >= cfrd_rockfill_len:
            cf_end = math.hypot(
                x - cfrd_rockfill_spine_rh[-1][0], z_rh - cfrd_rockfill_spine_rh[-1][1]
            )
        else:
            cf_end = 0.0
        w_se_chord = quintic_falloff(max(0.0, cf_dist - 9.0), 10.5) * quintic_falloff(
            max(0.0, cf_end - 5.0), 14.0
        )
        return max(w_poly, w_nw_wing, w_se_chord)

    def is_near_terrestrial_road_rh(x: float, z_rh: float) -> bool:
        h_ql = closest_point_on_polyline_rh(x, z_rh, ql279_pts_rh, ql279_cum_pre)
        if h_ql[0] <= 13.5 and (
            h_ql[1] < gam_bridge_s0 + 3.0 or h_ql[1] > gam_bridge_s1 - 3.0
        ):
            return True
        if (
            closest_point_on_polyline_rh(
                x, z_rh, powerhouse_road_pts_rh, powerhouse_road_cum_pre
            )[0]
            <= 12.6
        ):
            return True
        if (
            closest_point_on_polyline_rh(
                x, z_rh, tran_nhat_duat_pts_rh, tran_nhat_duat_cum_pre
            )[0]
            <= 12.4
        ):
            return True
        if (
            closest_point_on_polyline_rh(
                x, z_rh, pier_access_pts_rh, pier_access_cum_pre
            )[0]
            <= 12.2
        ):
            return True
        h_dc = closest_point_on_polyline_rh(
            x, z_rh, dam_crest_road_pts_rh, dam_crest_road_cum_pre
        )
        if h_dc[0] <= 13.0:
            _, d_st, _, _, _, _, _ = closest_point_on_polyline_rh(
                x, z_rh, dam_crest_rh, dam_crest_cum
            )
            if d_st <= 0.0:
                d_end = math.hypot(x - dam_crest_rh[0][0], z_rh - dam_crest_rh[0][1])
            elif d_st >= dam_crest_total_len:
                d_end = math.hypot(x - dam_crest_rh[-1][0], z_rh - dam_crest_rh[-1][1])
            else:
                d_end = 0.0
            if d_end > 6.0:
                return True
        return False

    # --- 257x257 Hydrology Masks & Signed Distance Fields ---
    step_x = world_w / (LUT_N - 1)
    step_z = world_d / (LUT_N - 1)
    res_mask = np.zeros((LUT_N, LUT_N), dtype=np.uint8)
    tail_mask = np.zeros((LUT_N, LUT_N), dtype=np.uint8)

    ne_islet_rh = proj_rh(848.0, -830.0)
    east_island_rh = proj_rh(925.0, -20.0)

    for j in range(LUT_N):
        z_rh = -half_d + j * step_z
        for i in range(LUT_N):
            x = -half_w + i * step_x
            _, b_st, _, _, _, _, up_signed = closest_point_on_polyline_rh(
                x, z_rh, dam_waterproof_barrier_rh, dam_waterproof_barrier_cum
            )
            rx, rz_s = unproj_rh(x, z_rh)
            u_s2 = (rx + real_w * 0.5) / real_w
            v_south_s2 = (real_d * 0.5 - rz_s) / real_d
            sat_water = (
                sample_grid_bilinear_south_first(water_mask_grid, u_s2, v_south_s2)
                if (0.0 <= u_s2 <= 1.0 and 0.0 <= v_south_s2 <= 1.0)
                else 0.0
            )
            if up_signed >= 4.0:
                real_elev = sample_real_dem_m(rx, rz_s)
                in_ne_islet = (
                    math.hypot((x - ne_islet_rh[0]) * 1.15, z_rh - ne_islet_rh[1])
                    < 34.0
                )
                is_res = (not in_ne_islet) and (
                    sat_water > 0.45 or (u_s2 > 0.99 and real_elev < 105.5)
                )
                at_dam_up = (
                    4.0 <= up_signed <= 32.0
                    and 260.0 <= b_st <= dam_waterproof_barrier_cum[-3]
                    and real_elev < 112.0
                )
                if is_res or at_dam_up:
                    res_mask[j, i] = 1
            elif up_signed < -6.0:
                real_elev = sample_real_dem_m(rx, rz_s)
                wc_class = (
                    int(
                        cover_grid[
                            max(0, min(s2_h - 1, int(round(v_south_s2 * (s2_h - 1))))),
                            max(0, min(s2_w - 1, int(round(u_s2 * (s2_w - 1))))),
                        ]
                    )
                    if (0.0 <= u_s2 <= 1.0 and 0.0 <= v_south_s2 <= 1.0)
                    else 0
                )
                in_osm_river = any(
                    point_in_polygon_2d(x, z_rh, poly) for poly in osm_river_polys_rh
                )
                in_mole = point_in_polygon_2d(x, z_rh, dividing_mole_rh)
                in_ph = (-90.0 <= rx <= 44.0) and (-130.0 <= rz_s <= -44.0)
                rel_cx = x - weir_center_rh[0]
                rel_cz = z_rh - weir_center_rh[1]
                s_ch = rel_cx * flow_dir_rh[0] + rel_cz * flow_dir_rh[1]
                se_lat = -(rel_cx * weir_axis_dir_rh[0] + rel_cz * weir_axis_dir_rh[1])
                in_valley_corridor = (x <= -8.0) or (
                    se_lat <= 135.0 and s_ch <= chute_length_m + 240.0
                )
                in_eo_water = (
                    in_valley_corridor
                    and (sat_water > 0.45 or wc_class == 80)
                    and real_elev <= 46.5
                    and -385.0 <= rx <= 115.0
                    and -85.0 <= rz_s <= 285.0
                )
                nw_plunge_edge = lerp(
                    -34.0, -46.0, quintic_smooth01((s_ch - 94.0) / 38.0)
                )
                in_plunge_basin = (
                    94.0 <= s_ch <= chute_length_m + 215.0
                    and nw_plunge_edge <= se_lat <= 28.5
                )
                if (not in_mole) and (not in_ph) and (
                    in_osm_river or in_eo_water or in_plunge_basin
                ):
                    tail_mask[j, i] = 1

    for j in range(LUT_N):
        z_rh = -half_d + j * step_z
        for i in range(LUT_N):
            if res_mask[j, i] == 0 and tail_mask[j, i] == 0:
                continue
            x = -half_w + i * step_x
            if is_near_terrestrial_road_rh(x, z_rh):
                res_mask[j, i] = 0
                tail_mask[j, i] = 0
            elif -558.5 <= x <= -533.0 and 392.0 <= z_rh <= 420.0:
                tail_mask[j, i] = 0

    # Two-pass majority smoothing + morphological hole-fill in open reservoir
    for _ in range(2):
        next_res = res_mask.copy()
        for j in range(1, LUT_N - 1):
            z_rh = -half_d + j * step_z
            for i in range(1, LUT_N - 1):
                if res_mask[j, i] == 1:
                    continue
                x = -half_w + i * step_x
                if (
                    is_near_terrestrial_road_rh(x, z_rh)
                    or math.hypot((x - ne_islet_rh[0]) * 1.15, z_rh - ne_islet_rh[1])
                    < 42.0
                    or math.hypot(
                        (x - east_island_rh[0]) * 0.85,
                        (z_rh - east_island_rh[1]) * 0.52,
                    )
                    < 150.0
                ):
                    continue
                b_hit = closest_point_on_polyline_rh(
                    x, z_rh, dam_waterproof_barrier_rh, dam_waterproof_barrier_cum
                )
                if b_hit[6] < 6.0:
                    continue
                wet_nb = int(np.sum(res_mask[j - 1 : j + 2, i - 1 : i + 2]))
                if wet_nb >= 5:
                    next_res[j, i] = 1
        res_mask = next_res

    visited = np.zeros((LUT_N, LUT_N), dtype=np.uint8)
    for j in range(LUT_N):
        for i in range(LUT_N):
            if res_mask[j, i] == 1 or visited[j, i]:
                continue
            comp: List[Tuple[int, int]] = []
            q: deque[Tuple[int, int]] = deque([(j, i)])
            visited[j, i] = 1
            touches_border = False
            touches_protected = False
            while q:
                cj, ci = q.popleft()
                comp.append((cj, ci))
                if ci == 0 or ci == LUT_N - 1 or cj == 0 or cj == LUT_N - 1:
                    touches_border = True
                cx = -half_w + ci * step_x
                cz = -half_d + cj * step_z
                if (
                    is_near_terrestrial_road_rh(cx, cz)
                    or math.hypot((cx - ne_islet_rh[0]) * 1.15, cz - ne_islet_rh[1])
                    < 42.0
                    or math.hypot(
                        (cx - east_island_rh[0]) * 0.85,
                        (cz - east_island_rh[1]) * 0.52,
                    )
                    < 150.0
                ):
                    touches_protected = True
                for dj in (-1, 0, 1):
                    nj = cj + dj
                    if nj < 0 or nj >= LUT_N:
                        continue
                    for di in (-1, 0, 1):
                        if di == 0 and dj == 0:
                            continue
                        ni = ci + di
                        if 0 <= ni < LUT_N and res_mask[nj, ni] == 0 and not visited[nj, ni]:
                            visited[nj, ni] = 1
                            q.append((nj, ni))
            if (not touches_border) and (not touches_protected) and len(comp) <= 250:
                for cj, ci in comp:
                    res_mask[cj, ci] = 1

    res_sdf_rh = compute_signed_distance_grid(res_mask, step_x, step_z)
    tail_sdf_rh = compute_signed_distance_grid(tail_mask, step_x, step_z)

    # --- Hillside Terraces (RH) ---
    def mk_terrace_rh(
        tid: str,
        label: str,
        rx: float,
        rz_s: float,
        yaw_rh: float,
        hw: float,
        hd: float,
        bw: float,
        ty: float,
        is_world: bool = False,
    ) -> Dict[str, Any]:
        cx, cz = (rx, rz_s) if is_world else proj_rh(rx, rz_s)
        return {
            "id": tid,
            "label": label,
            "cx": cx,
            "cz_rh": cz,
            "yaw_rh": yaw_rh,
            "hw": hw,
            "hd": hd,
            "bw": bw,
            "ty": ty,
        }

    terraces_rh: List[Dict[str, Any]] = [
        mk_terrace_rh("powerhouse_forecourt", "Powerhouse Forecourt & Draft-Tube Deck", -42.0, -74.0, -0.3, 34.0, 16.0, 22.0, 48.0),
        mk_terrace_rh("substation_220kv", "Trạm 220kV TĐ Tuyên Quang Switchyard", -211.0, 566.0, 0.24, 56.0, 26.0, 50.0, 72.5),
        mk_terrace_rh("se_dam_viewpoint", "SE Dam Panoramic Viewpoint", 575.0, 304.0, -0.55, 26.0, 20.0, 45.0, 97.2),
        mk_terrace_rh("la_ca_quan_bench", "La Cà Quán & Men Lá Riverside Terrace", -548.5, 404.5, -0.32, 21.0, 16.0, 38.0, 47.2, True),
        mk_terrace_rh("na_hang_camping_bench", "Na hang Camping Bridgehead Meadow", -918.0, 732.0, -0.62, 28.0, 20.0, 46.0, 47.5),
        mk_terrace_rh("riverside_festival_meadow_bench", "Riverside Cây Nêu & Forest Bee Meadow", -593.0, 474.5, -0.58, 20.0, 14.0, 40.0, 47.5, True),
        mk_terrace_rh("tay_south_3_bridgehead_bench", "SW Bridgehead Homestead Terrace", -641.3, 514.2, -0.68, 18.0, 15.0, 38.0, 49.45, True),
        mk_terrace_rh("hao_nam_cove_bench", "Thuyền Du Lịch Hào Nam Cove Landing", -452.0, -258.0, 0.45, 20.0, 15.0, 42.0, 94.6),
        mk_terrace_rh("tay_west_south_bench", "Tày Craft Village & Foothill Compound", -601.0, 251.5, 0.0, 41.0, 43.0, 44.0, 66.2, True),
        mk_terrace_rh("tay_west_mid_bench", "Tày Foothill Bench (Trần Nhật Duật Mid)", -745.0, 18.0, 0.35, 34.0, 20.0, 48.0, 82.0),
        mk_terrace_rh("tay_west_north_bench", "Tày Foothill Bench (Hào Nam Ridge)", -585.0, -355.0, 0.25, 30.0, 18.0, 46.0, 106.5),
        mk_terrace_rh("tay_south_valley_bench", "Tày Valley Foothill Bench (South QL279)", -535.0, 625.0, -0.22, 40.0, 22.0, 48.0, 58.5),
        mk_terrace_rh("diem_cau_ca_bench", "Điểm Câu Cá Tự Nhiên Shoreline Bench", 715.0, 615.0, -0.35, 22.0, 16.0, 44.0, 95.2),
        mk_terrace_rh("hv_pylon_1_pad", "220kV Lattice Pylon #1 Footing Bench", 5.2, 67.6, 0.0, 9.5, 9.5, 38.0, 50.0, True),
        mk_terrace_rh("hv_pylon_2_pad", "220kV Lattice Pylon #2 Footing Bench", -22.8, 199.9, 0.0, 9.5, 9.5, 38.0, 45.8, True),
        mk_terrace_rh("hv_pylon_3_pad", "220kV Lattice Pylon #3 Footing Bench", -92.7, 313.9, 0.0, 9.5, 9.5, 38.0, 49.6, True),
        mk_terrace_rh("bridge_portal_east", "Cầu Sông Gâm East Approach Embankment", gam_portal_east_rh[0], gam_portal_east_rh[1], -0.39, 12.0, 12.0, 46.0, 50.2, True),
        mk_terrace_rh("bridge_portal_west", "Cầu Sông Gâm West Approach Embankment", gam_portal_west_rh[0], gam_portal_west_rh[1], -0.39, 12.0, 12.0, 46.0, 50.2, True),
    ]

    def compute_pre_road_height_rh(x: float, z_rh: float) -> float:
        h = sample_natural_base_y_rh(x, z_rh)
        res_d = sample_lut_rh(res_sdf_rh, world_w, world_d, x, z_rh)
        tail_d = sample_lut_rh(tail_sdf_rh, world_w, world_d, x, z_rh)

        d_ne = math.hypot((x - ne_islet_rh[0]) * 1.15, z_rh - ne_islet_rh[1])
        if d_ne < 44.0:
            h = max(h, reservoir_water_y + 6.8 * quintic_falloff(d_ne, 44.0))
        d_east = math.hypot(
            (x - east_island_rh[0]) * 0.85, (z_rh - east_island_rh[1]) * 0.52
        )
        if d_east < 145.0 and res_d < 0.0:
            h = max(h, reservoir_water_y + 2.4 + 13.5 * quintic_falloff(d_east, 145.0))

        if res_d > -12.5:
            target_bath = reservoir_water_y - clamp(
                2.85 + 0.2 * max(0.0, res_d), 2.85, 18.5
            )
            h = lerp(h, min(h, target_bath), quintic_smooth01((res_d + 12.5) / 13.0))
        if z_rh < -291.2:
            d_moor = math.hypot(x - -267.8, z_rh - -304.0)
            if d_moor < 19.0:
                w_moor = quintic_falloff(d_moor, 19.0) * quintic_smooth01(
                    (-291.2 - z_rh) / 2.6
                )
                h = lerp(h, min(h, reservoir_water_y - 2.8), w_moor)

        rel_x = x - weir_center_rh[0]
        rel_z = z_rh - weir_center_rh[1]
        s_chute = rel_x * flow_dir_rh[0] + rel_z * flow_dir_rh[1]
        se_lat = -(rel_x * weir_axis_dir_rh[0] + rel_z * weir_axis_dir_rh[1])
        l_chute = abs(se_lat)

        # Smooth Downstream Plunge Pool, Powerhouse Tailrace & Sông Gâm Bathymetry
        if tail_d > -12.0:
            d_plunge = math.hypot(x - plunge_pool_rh[0], z_rh - plunge_pool_rh[1])
            nw_plunge_edge_c = lerp(
                -34.0, -46.0, quintic_smooth01((s_chute - 94.0) / 38.0)
            )
            in_plunge_corridor = (
                quintic_smooth01((s_chute - 90.0) / 10.0)
                * quintic_falloff(max(0.0, s_chute - (chute_length_m + 175.0)), 40.0)
                * quintic_smooth01((se_lat - nw_plunge_edge_c) / 6.0)
                * quintic_falloff(max(0.0, se_lat - 25.0), 6.0)
            )
            extra_plunge = max(
                3.2 * quintic_falloff(d_plunge, 95.0),
                3.4 * in_plunge_corridor,
            )
            target_river = tailrace_water_y - clamp(
                2.1 + 0.14 * max(0.0, tail_d) + extra_plunge, 2.1, 9.2
            )
            w_tail = max(
                quintic_smooth01((tail_d + 12.0) / 18.0),
                in_plunge_corridor * quintic_smooth01((tail_d + 4.0) / 5.0),
            )
            h = lerp(h, min(h, target_river), w_tail)

        # Concrete-Armored Dividing Mole between Plunge Pool and Tailrace
        m_dist, m_st, _, _, _, _, _ = closest_point_on_polyline_rh(
            x, z_rh, mole_center_rh, mole_cum
        )
        mole_len = mole_cum[-1] or 1.0
        mole_t = clamp(m_st / mole_len, 0.0, 1.0)
        mole_half_top = lerp(22.0, 10.0, mole_t)
        if m_st <= 0.0:
            m_tip = math.hypot(x - mole_center_rh[0][0], z_rh - mole_center_rh[0][1])
        elif m_st >= mole_len:
            m_tip = math.hypot(x - mole_center_rh[-1][0], z_rh - mole_center_rh[-1][1])
        else:
            m_tip = 0.0
        mole_water_guard = quintic_falloff(max(0.0, tail_d + 1.5), 3.5)
        mole_top_y = tailrace_water_y + 5.5
        if mole_water_guard > 0.001 and m_tip < 18.0 and m_dist < mole_half_top + 18.0:
            d_out = max(0.0, m_dist - mole_half_top)
            mole_y = max(tailrace_water_y + 0.8, mole_top_y - d_out * 0.42)
            w_mole = (
                quintic_falloff(d_out, 18.0)
                * quintic_falloff(m_tip, 18.0)
                * mole_water_guard
            )
            h = lerp(h, mole_y, w_mole)
        if (
            mole_water_guard > 0.001
            and h > mole_top_y
            and point_in_polygon_2d(x, z_rh, dividing_mole_rh)
        ):
            h = lerp(h, mole_top_y, mole_water_guard)

        # Monumental NW-SE CFRD Embankment & Gravity Headworks
        d_dist, d_st, _, _, _, _, d_left = closest_point_on_polyline_rh(
            x, z_rh, dam_crest_rh, dam_crest_cum
        )
        if d_st <= 0.0:
            end_dist = math.hypot(x - dam_crest_rh[0][0], z_rh - dam_crest_rh[0][1])
        elif d_st >= dam_crest_total_len:
            end_dist = math.hypot(x - dam_crest_rh[-1][0], z_rh - dam_crest_rh[-1][1])
        else:
            end_dist = 0.0
        if end_dist < 36.0 and d_dist < 145.0:
            crest_hw = 8.5
            in_weir = spill_station_min + 3.0 <= d_st <= spill_station_max - 3.0
            local_crest_y = spillway_weir_y if in_weir else dam_crest_y - 0.25
            dam_w = quintic_falloff(end_dist, 36.0)
            dam_y = local_crest_y
            if d_left > crest_hw:
                dam_y = local_crest_y - (d_left - crest_hw) / 1.4
            elif d_left < -crest_hw:
                if d_st < spill_station_min + 2.0 or tail_d > -6.0:
                    dam_w = 0.0
                else:
                    nw_down_fade = quintic_smooth01(
                        (d_st - (spill_station_min + 2.0)) / 8.0
                    ) * quintic_falloff(max(0.0, tail_d + 12.0), 6.0)
                    dam_w *= nw_down_fade
                    slope_inv = 1.45 if d_st > spill_station_max + 95.0 else 0.62
                    dam_y = local_crest_y - (-d_left - crest_hw) / slope_inv
            elif tail_d > -6.0:
                dam_w = 0.0
            if dam_w > 0.001 and dam_y > h:
                h = lerp(h, dam_y, dam_w)
            if in_weir and abs(d_left) <= crest_hw + 6.0:
                edge_fade = quintic_smooth01(
                    min(
                        d_st - (spill_station_min + 3.0),
                        spill_station_max - 3.0 - d_st,
                    )
                    / 5.0
                )
                h = lerp(h, spillway_weir_y, edge_fade)

        # Active Downstream CFRD Rockfill Subgrade (strictly axially bounded so SE mountains & QL279 are untouched)
        cf_dist, cf_axial, cf_down = cfrd_rockfill_station_and_down_rh(x, z_rh)
        if (
            -14.0 <= cf_axial <= cfrd_rockfill_len - 16.0
            and cf_dist <= 84.0
            and 5.2 <= cf_down <= 82.0
            and tail_d < -6.0
        ):
            cfrd_sub_y = max(
                67.45, dam_crest_y - 1.95 - max(0.0, cf_down - 5.5) / 1.45
            )
            w_rf = (
                quintic_smooth01((cf_axial + 14.0) / 16.0)
                * quintic_falloff(max(0.0, cf_axial - (cfrd_rockfill_len - 34.0)), 18.0)
                * quintic_smooth01((cf_down - 5.2) / 2.4)
                * (1.0 if cf_down <= 56.0 else quintic_falloff(cf_down - 56.0, 26.0))
                * quintic_falloff(max(0.0, tail_d + 14.0), 8.0)
            )
            h = lerp(h, cfrd_sub_y, w_rf)

        # Monotonic Ski-Jump Spillway Chute Carving
        if -6.0 <= s_chute <= chute_length_m + 28.0:
            t_c = clamp(s_chute / chute_length_m, 0.0, 1.0)
            hw_c = lerp(24.8, 35.6, quintic_smooth01((s_chute - 3.0) / 15.0))
            wb_c = lerp(4.2, 14.0, quintic_smooth01((s_chute - 5.0) / 16.0))
            if l_chute < hw_c + wb_c:
                apron_sub = 14.0 * quintic_smooth01((s_chute - 82.0) / 18.0)
                floor_y = max(
                    tailrace_water_y - 7.5,
                    (spillway_weir_y if s_chute < 0.0 else sample_chute_y(t_c))
                    - 1.2
                    - apron_sub,
                )
                target_y = floor_y + max(0.0, l_chute - hw_c) * 0.55
                w_lat = quintic_falloff(max(0.0, l_chute - hw_c), wb_c)
                w_long = quintic_smooth01((s_chute + 6.0) / 6.0) * quintic_falloff(
                    max(0.0, s_chute - (chute_length_m + 10.0)), 18.0
                )
                h = lerp(h, min(h, target_y), w_lat * w_long)

        down_guard = quintic_smooth01((-d_left - 9.0) / 6.0)

        # Compact plunge-pool head bank grading collar (preserves natural Copernicus DEM on NW forested hillside)
        nw_plunge_edge_b = lerp(
            -34.0, -46.0, quintic_smooth01((s_chute - 94.0) / 38.0)
        )
        if (
            down_guard > 0.001
            and tail_d < -1.0
            and nw_plunge_edge_b - 20.0 <= se_lat <= nw_plunge_edge_b + 2.0
            and 74.0 <= s_chute <= chute_length_m + 35.0
        ):
            dc_dist_nw = closest_point_on_polyline_rh(
                x, z_rh, dam_crest_road_pts_rh, dam_crest_road_cum_pre
            )[0]
            road_clear_guard = quintic_smooth01((dc_dist_nw - 16.0) / 10.0)
            tail_guard_nw = quintic_falloff(max(0.0, tail_d + 4.0), 3.0)
            d_bank_nw = max(0.0, nw_plunge_edge_b - se_lat)
            bank_base_y = lerp(
                58.5, 44.8, quintic_smooth01((s_chute - 74.0) / 56.0)
            )
            nw_bank_cap = bank_base_y + d_bank_nw * 1.05
            w_nw_bank = (
                down_guard
                * road_clear_guard
                * tail_guard_nw
                * quintic_smooth01((nw_plunge_edge_b + 2.0 - se_lat) / 5.0)
                * quintic_falloff(max(0.0, d_bank_nw - 4.0), 16.0)
                * quintic_smooth01((s_chute - 74.0) / 14.0)
                * quintic_falloff(max(0.0, s_chute - (chute_length_m + 10.0)), 25.0)
            )
            if w_nw_bank > 0.001 and h > nw_bank_cap:
                h = lerp(h, nw_bank_cap, w_nw_bank)

        # Unified Spillway-to-Powerhouse Civil Saddle Cap & Dividing Mole Root
        if (
            down_guard > 0.001
            and tail_d < -2.0
            and 26.0 <= se_lat <= 176.0
            and 8.0 <= s_chute <= chute_length_m + 65.0
        ):
            if s_chute <= 30.0:
                saddle_cap = lerp(
                    dam_crest_y - 0.4,
                    49.6,
                    quintic_smooth01((s_chute - 8.0) / 22.0),
                )
            elif s_chute <= 64.0:
                saddle_cap = lerp(
                    49.6, 48.0, quintic_smooth01((s_chute - 30.0) / 34.0)
                )
            else:
                saddle_cap = lerp(
                    48.0,
                    tailrace_water_y + 5.5,
                    quintic_smooth01((s_chute - 64.0) / 48.0),
                )
            max_se_lat = lerp(164.0, 136.0, quintic_smooth01((s_chute - 34.0) / 24.0))
            w_sad = (
                down_guard
                * quintic_falloff(max(0.0, tail_d + 6.0), 4.0)
                * quintic_smooth01((se_lat - 26.0) / 6.0)
                * (
                    1.0
                    if se_lat <= max_se_lat
                    else quintic_falloff(se_lat - max_se_lat, 14.0)
                )
                * quintic_smooth01((s_chute - 8.0) / 5.0)
                * (
                    1.0
                    if s_chute <= chute_length_m + 40.0
                    else quintic_falloff(s_chute - (chute_length_m + 40.0), 25.0)
                )
            )
            if w_sad > 0.001 and h > saddle_cap:
                h = lerp(h, saddle_cap, w_sad)
            if (
                68.0 <= s_chute <= chute_length_m + 35.0
                and 35.0 <= se_lat <= 82.0
                and tail_d <= -5.0
                and h < tailrace_water_y + 5.5
            ):
                w_root_fill = (
                    quintic_smooth01((s_chute - 68.0) / 14.0)
                    * quintic_falloff(
                        max(0.0, s_chute - (chute_length_m + 18.0)), 17.0
                    )
                    * quintic_smooth01((se_lat - 35.0) / 5.0)
                    * quintic_falloff(max(0.0, se_lat - 72.0), 10.0)
                    * quintic_smooth01((-5.0 - tail_d) / 4.0)
                )
                h = lerp(h, tailrace_water_y + 5.5, w_root_fill)

        water_guard = quintic_falloff(max(res_d, tail_d) + 6.0, 14.0)
        dam_guard = 0.0 if d_dist < 28.0 else quintic_smooth01((d_dist - 28.0) / 18.0)
        for ter in terraces_rh:
            tid = ter["id"]
            if tid == "powerhouse_forecourt":
                guard = quintic_falloff(tail_d + 2.0, 8.0)
            elif tid in ("bridge_portal_east", "bridge_portal_west", "la_ca_quan_bench"):
                guard = quintic_falloff(max(0.0, tail_d + 1.0), 4.5) * dam_guard
            else:
                guard = water_guard * dam_guard
            if guard <= 0.001:
                continue
            d_rect = oriented_rounded_rect_dist_rh(
                x,
                z_rh,
                ter["cx"],
                ter["cz_rh"],
                ter["yaw_rh"],
                ter["hw"],
                ter["hd"],
                10.0,
            )
            if d_rect < ter["bw"]:
                h = lerp(h, ter["ty"], quintic_falloff(d_rect, ter["bw"]) * guard)

        w_cap = compute_dam_3d_crest_cap_weight_rh(x, z_rh)
        if w_cap > 0.001:
            if h > dam_crest_y - 0.25:
                h = lerp(h, dam_crest_y - 0.25, w_cap)
            elif (
                end_dist < 12.0
                and abs(d_left) <= 6.2
                and (d_st <= spill_station_min - 2.0 or d_st >= spill_station_max + 2.0)
                and h < dam_crest_y - 0.25
            ):
                h = lerp(h, dam_crest_y - 0.25, w_cap)
        return h

    # --- Build 5 Road Corridors ---
    def min_terrestrial_road_y_rh(x: float, z_rh: float) -> float:
        b_hit = closest_point_on_polyline_rh(
            x, z_rh, dam_waterproof_barrier_rh, dam_waterproof_barrier_cum
        )
        return reservoir_water_y + 1.5 if b_hit[6] >= -2.0 else tailrace_water_y + 1.75

    def build_corridor_rh(
        cid: str,
        name: str,
        road_class: str,
        width_m: float,
        flat_hw: float,
        shoulder_m: float,
        pts_rh: List[Vec2],
        deck_markers: List[Tuple[str, Vec2, Vec2, Optional[float]]],
    ) -> Dict[str, Any]:
        cum = polyline_cum_lengths(pts_rh)
        total_len = cum[-1] or 1.0
        n_samples = max(2, int(math.ceil(total_len / 2.5)) + 1)
        deck_spans: List[Dict[str, Any]] = []
        for did, a_real, b_real, fixed_y in deck_markers:
            ha = closest_point_on_polyline_rh(*proj_rh(*a_real), pts_rh, cum)
            hb = closest_point_on_polyline_rh(*proj_rh(*b_real), pts_rh, cum)
            s0 = max(0.0, min(ha[1], hb[1]) - 4.0)
            s1 = min(total_len, max(ha[1], hb[1]) + 4.0)
            y0 = fixed_y if fixed_y is not None else compute_pre_road_height_rh(ha[2], ha[3])
            y1 = fixed_y if fixed_y is not None else compute_pre_road_height_rh(hb[2], hb[3])
            deck_spans.append(
                {
                    "id": did,
                    "from_station_m": s0,
                    "to_station_m": s1,
                    "start_deck_y": max(y0, tailrace_water_y + 7.2),
                    "end_deck_y": max(y1, tailrace_water_y + 7.2),
                }
            )

        xs = np.zeros(n_samples, dtype=np.float64)
        zs = np.zeros(n_samples, dtype=np.float64)
        dxs = np.zeros(n_samples, dtype=np.float64)
        dzs = np.zeros(n_samples, dtype=np.float64)
        sts = np.zeros(n_samples, dtype=np.float64)
        ys = np.zeros(n_samples, dtype=np.float64)
        on_deck = np.zeros(n_samples, dtype=np.uint8)
        on_3d_dam = np.zeros(n_samples, dtype=np.uint8)

        seg_idx = 0
        for k in range(n_samples):
            s = (k / (n_samples - 1)) * total_len
            sts[k] = s
            while seg_idx < len(cum) - 2 and cum[seg_idx + 1] < s:
                seg_idx += 1
            seg_len = max(1e-6, cum[seg_idx + 1] - cum[seg_idx])
            t = clamp((s - cum[seg_idx]) / seg_len, 0.0, 1.0)
            x = lerp(pts_rh[seg_idx][0], pts_rh[seg_idx + 1][0], t)
            z = lerp(pts_rh[seg_idx][1], pts_rh[seg_idx + 1][1], t)
            xs[k] = x
            zs[k] = z
            dxs[k] = (pts_rh[seg_idx + 1][0] - pts_rh[seg_idx][0]) / seg_len
            dzs[k] = (pts_rh[seg_idx + 1][1] - pts_rh[seg_idx][1]) / seg_len
            if cid == "dam_crest_road" and compute_dam_3d_crest_cap_weight_rh(x, z) >= 0.65:
                on_3d_dam[k] = 1
                ys[k] = dam_crest_y
            else:
                ys[k] = max(compute_pre_road_height_rh(x, z), min_terrestrial_road_y_rh(x, z))
            for sp in deck_spans:
                if sp["from_station_m"] <= s <= sp["to_station_m"]:
                    on_deck[k] = 1
                    u = (s - sp["from_station_m"]) / max(
                        1e-6, sp["to_station_m"] - sp["from_station_m"]
                    )
                    ys[k] = lerp(sp["start_deck_y"], sp["end_deck_y"], u)

        for _ in range(40):
            tmp = ys.copy()
            if not on_deck[0] and not on_3d_dam[0]:
                ys[0] = max(
                    min_terrestrial_road_y_rh(float(xs[0]), float(zs[0])),
                    0.65 * tmp[0] + 0.35 * tmp[1],
                )
            if not on_deck[-1] and not on_3d_dam[-1]:
                ys[-1] = max(
                    min_terrestrial_road_y_rh(float(xs[-1]), float(zs[-1])),
                    0.65 * tmp[-1] + 0.35 * tmp[-2],
                )
            for k in range(1, n_samples - 1):
                if on_deck[k]:
                    continue
                if on_3d_dam[k]:
                    ys[k] = dam_crest_y
                    continue
                smoothed = 0.25 * tmp[k - 1] + 0.5 * tmp[k] + 0.25 * tmp[k + 1]
                ys[k] = max(
                    min_terrestrial_road_y_rh(float(xs[k]), float(zs[k])), smoothed
                )

        pad = flat_hw + shoulder_m + 4.0
        return {
            "id": cid,
            "name": name,
            "road_class": road_class,
            "width_m": width_m,
            "flat_half_w": flat_hw,
            "shoulder_blend_m": shoulder_m,
            "total_length_m": total_len,
            "xs": xs,
            "zs_rh": zs,
            "dxs": dxs,
            "dzs_rh": dzs,
            "sts": sts,
            "ys": ys,
            "on_deck": on_deck,
            "deck_spans": deck_spans,
            "bbox_rh": (
                float(np.min(xs)) - pad,
                float(np.min(zs)) - pad,
                float(np.max(xs)) + pad,
                float(np.max(zs)) + pad,
            ),
        }

    roads_rh = [
        build_corridor_rh(
            "ql279_main",
            "Quốc lộ 279 (Đ. 279 / DL 279)",
            "highway",
            9.0,
            8.5,
            34.0,
            ql279_pts_rh,
            [("gam_river_bridge_span", (-960.27, 697.98), (-1024.39, 543.86), 50.2)],
        ),
        build_corridor_rh(
            "dam_crest_road",
            "Đường Đỉnh Đập & Cầu Tràn Thủy Điện",
            "crest",
            8.5,
            8.0,
            28.0,
            dam_crest_road_pts_rh,
            [("spillway_crest_bridge_span", (-156.0, -252.0), (-78.0, -160.0), dam_crest_y)],
        ),
        build_corridor_rh(
            "powerhouse_road",
            "Đường Vận Hành Nhà Máy & Trạm 220kV (DL 279)",
            "access",
            7.5,
            7.6,
            30.0,
            powerhouse_road_pts_rh,
            [],
        ),
        build_corridor_rh(
            "tran_nhat_duat",
            "Đường Trần Nhật Duật",
            "secondary",
            7.0,
            7.4,
            32.0,
            tran_nhat_duat_pts_rh,
            [],
        ),
        build_corridor_rh(
            "pier_access_road",
            "Đường Bến Du Thuyền Hào Nam & Làng Chài",
            "access",
            6.0,
            7.2,
            28.0,
            pier_access_pts_rh,
            [],
        ),
    ]
    dam_crest_road_rh = roads_rh[1]

    def nearest_road_sample_rh(
        x: float, z_rh: float, rd: Dict[str, Any]
    ) -> Optional[Tuple[float, float, float, float, float, float, float, bool]]:
        bx0, bz0, bx1, bz1 = rd["bbox_rh"]
        if x < bx0 or z_rh < bz0 or x > bx1 or z_rh > bz1:
            return None
        xs = rd["xs"]
        zs = rd["zs_rh"]
        d2_coarse = (xs[::4] - x) ** 2 + (zs[::4] - z_rh) ** 2
        best_idx = int(np.argmin(d2_coarse)) * 4
        lo = max(0, best_idx - 4)
        hi = min(len(xs), best_idx + 5)
        d2_fine = (xs[lo:hi] - x) ** 2 + (zs[lo:hi] - z_rh) ** 2
        best_idx = lo + int(np.argmin(d2_fine))

        i0 = max(0, best_idx - 1)
        i1 = min(len(xs) - 1, best_idx + 1)
        ax, az = float(xs[i0]), float(zs[i0])
        bx, bz = float(xs[i1]), float(zs[i1])
        vx, vz = bx - ax, bz - az
        l2 = vx * vx + vz * vz
        if l2 < 1e-8:
            return (
                math.hypot(x - ax, z_rh - az),
                ax,
                az,
                float(rd["ys"][best_idx]),
                float(rd["sts"][best_idx]),
                float(rd["dxs"][best_idx]),
                float(rd["dzs_rh"][best_idx]),
                bool(rd["on_deck"][best_idx]),
            )
        t = clamp(((x - ax) * vx + (z_rh - az) * vz) / l2, 0.0, 1.0)
        cx = ax + vx * t
        cz = az + vz * t
        dist = math.hypot(x - cx, z_rh - cz)
        y = lerp(float(rd["ys"][i0]), float(rd["ys"][i1]), t)
        st_m = lerp(float(rd["sts"][i0]), float(rd["sts"][i1]), t)
        is_dk = bool(rd["on_deck"][i0] or rd["on_deck"][i1])
        return (
            dist,
            cx,
            cz,
            y,
            st_m,
            float(rd["dxs"][best_idx]),
            float(rd["dzs_rh"][best_idx]),
            is_dk,
        )

    def evaluate_graded_core_height_rh(x: float, z_rh: float) -> float:
        h = compute_pre_road_height_rh(x, z_rh)
        res_d = sample_lut_rh(res_sdf_rh, world_w, world_d, x, z_rh)
        tail_d = sample_lut_rh(tail_sdf_rh, world_w, world_d, x, z_rh)
        road_water_mask = quintic_falloff(max(0.0, max(res_d, tail_d) + 0.8), 1.8)

        min_flat_dist = float("inf")
        if road_water_mask > 0.001:
            sum_w = 0.0
            sum_wy = 0.0
            max_w = 0.0
            flat_sum_w = 0.0
            flat_sum_y = 0.0
            for rd in roads_rh:
                hit = nearest_road_sample_rh(x, z_rh, rd)
                if hit is None:
                    continue
                dist, cx, cz, ry, _, _, _, is_dk = hit
                deck_w = 1.0
                if is_dk:
                    if rd["id"] == "dam_crest_road" or tail_d > -1.0 or res_d > -1.0:
                        continue
                    deck_w = quintic_smooth01((-1.0 - max(res_d, tail_d)) / 3.0)
                    if deck_w <= 0.001:
                        continue
                # Ensure dam_crest_road NW switchback never grades a road shelf into the plunge pool
                if rd["id"] == "dam_crest_road":
                    if tail_d > -10.0:
                        continue
                    deck_w *= quintic_falloff(max(0.0, tail_d + 16.0), 6.0)
                    if deck_w <= 0.001:
                        continue
                _, cf_st_r, _, _, _, _, cf_left_r = closest_point_on_polyline_rh(
                    x, z_rh, cfrd_rockfill_spine_rh, cfrd_rockfill_cum
                )
                on_se_rf = cf_st_r >= 76.0 and (-cf_left_r) > 0.0
                on_3d_dam = (
                    rd["id"] == "dam_crest_road"
                    and compute_dam_3d_crest_cap_weight_rh(cx, cz) >= 0.45
                )
                eff_flat = (5.6 if on_se_rf else 9.2) if on_3d_dam else rd["flat_half_w"]
                eff_sh = (2.4 if on_se_rf else 8.5) if on_3d_dam else rd["shoulder_blend_m"]
                target_ry = (
                    dam_crest_y - 0.24
                    if on_3d_dam
                    else (ry if is_dk else max(ry, min_terrestrial_road_y_rh(cx, cz)))
                )
                if dist >= eff_flat + eff_sh:
                    continue
                if dist <= eff_flat:
                    min_flat_dist = min(min_flat_dist, dist)
                    if deck_w > 0.99:
                        fw = 1.0 / (0.25 + dist * dist)
                        flat_sum_w += fw
                        flat_sum_y += fw * target_ry
                w = 1.0 if dist <= eff_flat else quintic_falloff(dist - eff_flat, eff_sh)
                wg = w * road_water_mask * deck_w
                if wg > 0.001:
                    boost = wg * wg * wg
                    sum_w += boost
                    sum_wy += boost * target_ry
                    if wg > max_w:
                        max_w = wg
            if flat_sum_w > 0.0 and road_water_mask > 0.99:
                h = flat_sum_y / flat_sum_w
            elif max_w > 0.001 and sum_w > 0.0:
                h = lerp(h, sum_wy / sum_w, max_w)

        if min_flat_dist > 8.2:
            _, cf_st, _, _, _, _, cf_left = closest_point_on_polyline_rh(
                x, z_rh, cfrd_rockfill_spine_rh, cfrd_rockfill_cum
            )
            cf_down = -cf_left
            if (
                76.0 <= cf_st <= cfrd_rockfill_len - 22.0
                and 6.4 <= cf_down <= 54.0
            ):
                max_rip = max(68.35, dam_crest_y - 0.42 - (cf_down - 6.2) / 1.45)
                if h > max_rip:
                    w_g = quintic_smooth01((cf_down - 6.4) / 2.0) * quintic_falloff(
                        max(0.0, cf_down - 48.0), 6.0
                    )
                    h = lerp(h, max_rip, w_g)

        dc_hit = nearest_road_sample_rh(x, z_rh, dam_crest_road_rh)
        if dc_hit is not None:
            dc_dist, _, _, dc_y, dc_st, _, _, dc_dk = dc_hit
            dc_len = dam_crest_road_rh["total_length_m"]
            if 58.0 <= dc_st <= dc_len - 82.0 and dc_dist <= 13.5:
                if h > dam_crest_y - 0.16:
                    w_dc_cap = (
                        quintic_falloff(max(0.0, dc_dist - 9.0), 4.5)
                        * quintic_smooth01((dc_st - 58.0) / 8.0)
                        * quintic_smooth01((dc_len - 82.0 - dc_st) / 10.0)
                    )
                    h = lerp(h, dam_crest_y - 0.16, w_dc_cap)
                _, cf_st_dc, _, _, _, _, cf_left_dc = closest_point_on_polyline_rh(
                    x, z_rh, cfrd_rockfill_spine_rh, cfrd_rockfill_cum
                )
                on_se_slope = cf_st_dc >= 76.0 and (-cf_left_dc) > 5.8
                if (
                    (not on_se_slope)
                    and (not dc_dk)
                    and 58.0 <= dc_st <= dc_len - 84.0
                    and abs(dc_y - dam_crest_y) < 1.15
                    and dc_dist <= 11.5
                    and h < dam_crest_y - 0.24
                ):
                    w_dc_sup = (
                        quintic_falloff(max(0.0, dc_dist - 7.8), 3.7)
                        * quintic_smooth01((dc_st - 58.0) / 5.0)
                        * quintic_smooth01((dc_len - 84.0 - dc_st) / 6.0)
                    )
                    h = lerp(h, dam_crest_y - 0.24, w_dc_sup)

        w_cap = compute_dam_3d_crest_cap_weight_rh(x, z_rh)
        if w_cap > 0.001 and h > dam_crest_y - 0.24:
            h = lerp(h, dam_crest_y - 0.24, w_cap)
        return h

    # --- Bake 513x513 Core Heightmap in Left-Handed Unity Order (row 0 = South z_u=-560, row 512 = North z_u=+560) ---
    core_heights_u = np.zeros((CORE_RAW_N, CORE_RAW_N), dtype=np.float32)
    for r_u in range(CORE_RAW_N):
        z_u = -half_d + (r_u / (CORE_RAW_N - 1)) * world_d
        z_rh = -z_u
        for c_u in range(CORE_RAW_N):
            x_u = -half_w + (c_u / (CORE_RAW_N - 1)) * world_w
            core_heights_u[r_u, c_u] = evaluate_graded_core_height_rh(x_u, z_rh)

    # --- Bake 257x257 Skirt Heightmap in Left-Handed Unity Order ---
    raw_skirt_world_w = world_w * spec.skirt_scale
    raw_skirt_world_d = world_d * spec.skirt_scale
    if spec.projection_mode == "tanh_diorama":
        # Clamp skirt world footprint strictly inside the warped real dem_skirt extent
        # so 100% of terrain_skirt.raw vertices unproject inside [0, 1] with 0% border clamping.
        max_safe_half_w = min(
            abs(proj_rh(-skirt_w * 0.5, 0.0)[0]),
            abs(proj_rh(skirt_w * 0.5, 0.0)[0]),
        )
        max_safe_half_d = min(
            abs(proj_rh(0.0, -skirt_d * 0.5)[1]),
            abs(proj_rh(0.0, skirt_d * 0.5)[1]),
        )
        skirt_world_w = round(
            min(raw_skirt_world_w, math.floor((max_safe_half_w * 2.0) / 16.0) * 16.0),
            2,
        )
        skirt_world_d = round(
            min(raw_skirt_world_d, math.floor((max_safe_half_d * 2.0) / 16.0) * 16.0),
            2,
        )
    else:
        skirt_world_w = raw_skirt_world_w
        skirt_world_d = raw_skirt_world_d
    skirt_half_w = skirt_world_w * 0.5
    skirt_half_d = skirt_world_d * 0.5
    skirt_heights_u = np.zeros((SKIRT_RAW_N, SKIRT_RAW_N), dtype=np.float32)

    def sample_core_height_u(x_u: float, z_u: float) -> float:
        u = clamp(((x_u + half_w) / world_w) * (CORE_RAW_N - 1), 0.0, CORE_RAW_N - 1.0001)
        v = clamp(((z_u + half_d) / world_d) * (CORE_RAW_N - 1), 0.0, CORE_RAW_N - 1.0001)
        i = int(math.floor(u))
        j = int(math.floor(v))
        fu = u - i
        fv = v - j
        h00 = float(core_heights_u[j, i])
        h01 = float(core_heights_u[j, i + 1])
        h10 = float(core_heights_u[j + 1, i])
        h11 = float(core_heights_u[j + 1, i + 1])
        return lerp(lerp(h00, h01, fu), lerp(h10, h11, fu), fv)

    for r_u in range(SKIRT_RAW_N):
        z_u = -skirt_half_d + (r_u / (SKIRT_RAW_N - 1)) * skirt_world_d
        z_rh = -z_u
        for c_u in range(SKIRT_RAW_N):
            x_u = -skirt_half_w + (c_u / (SKIRT_RAW_N - 1)) * skirt_world_w
            over_x = max(0.0, abs(x_u) - half_w)
            over_z = max(0.0, abs(z_u) - half_d)
            over = math.hypot(over_x, over_z)
            if over <= 0.0:
                skirt_heights_u[r_u, c_u] = sample_core_height_u(x_u, z_u)
                continue
            rx, rz_s = unproj_rh(x_u, z_rh)
            u_sk = (rx + skirt_w * 0.5) / skirt_w
            v_south_sk = (skirt_d * 0.5 - rz_s) / skirt_d
            sk_y = dem_meters_to_stylized_y(
                sample_grid_bicubic_south_first(dem_skirt, u_sk, v_south_sk)
            )
            if z_rh < -half_d and -260.0 < x_u < 760.0 and sk_y < reservoir_water_y + 4.0:
                sk_y = min(sk_y, reservoir_water_y - 6.0)
            elif x_u < -half_w and z_rh > 220.0 and sk_y < tailrace_water_y + 6.0:
                sk_y = min(sk_y, tailrace_water_y - 4.0)
            if over >= 90.0:
                skirt_heights_u[r_u, c_u] = sk_y
            else:
                edge_y = sample_core_height_u(
                    clamp(x_u, -half_w, half_w), clamp(z_u, -half_d, half_d)
                )
                skirt_heights_u[r_u, c_u] = lerp(
                    edge_y, sk_y, quintic_smooth01(over / 90.0)
                )

    # Encode 16-bit .raw files
    elev_min_m = float(np.floor(np.min(core_heights_u) - 2.0))
    elev_max_m = float(np.ceil(np.max(core_heights_u) + 4.0))
    elev_span_m = max(1.0, elev_max_m - elev_min_m)
    core_u16 = np.clip(
        np.round(((core_heights_u - elev_min_m) / elev_span_m) * 65535.0),
        0,
        65535,
    ).astype("<u2")
    (bundle_dir / "terrain_core.raw").write_bytes(core_u16.tobytes())

    skirt_elev_min_m = float(np.floor(np.min(skirt_heights_u) - 2.0))
    skirt_elev_max_m = float(np.ceil(np.max(skirt_heights_u) + 4.0))
    skirt_span_m = max(1.0, skirt_elev_max_m - skirt_elev_min_m)
    skirt_u16 = np.clip(
        np.round(((skirt_heights_u - skirt_elev_min_m) / skirt_span_m) * 65535.0),
        0,
        65535,
    ).astype("<u2")
    (bundle_dir / "terrain_skirt.raw").write_bytes(skirt_u16.tobytes())

    # --- Helper Samplers in Unity Space ---
    river_center_real_rh: List[Vec2] = [
        (-55.0, -45.0),
        (-85.0, 145.0),
        (-225.0, 335.0),
        (-485.0, 405.0),
        (-725.0, 495.0),
        (-992.0, 621.0),
        (-1280.0, 810.0),
    ]
    river_center_rh = [proj_rh(rx, rz) for rx, rz in river_center_real_rh]
    river_center_cum = polyline_cum_lengths(river_center_rh)

    def get_terrain_slope_u(x_u: float, z_u: float) -> float:
        eps = 2.0
        dhdx = (sample_core_height_u(x_u + eps, z_u) - sample_core_height_u(x_u - eps, z_u)) / (2.0 * eps)
        dhdz = (sample_core_height_u(x_u, z_u + eps) - sample_core_height_u(x_u, z_u - eps)) / (2.0 * eps)
        return math.hypot(dhdx, dhdz)

    def get_walkable_height_u(x_u: float, z_u: float) -> float:
        terr_h = sample_core_height_u(x_u, z_u)
        z_rh = -z_u
        for rd in roads_rh:
            hit = nearest_road_sample_rh(x_u, z_rh, rd)
            if hit is None or hit[0] > rd["flat_half_w"] + 0.5:
                continue
            if hit[7]:
                return hit[3]
            if rd["id"] == "dam_crest_road":
                w_dam = compute_dam_3d_crest_cap_weight_rh(hit[1], hit[2])
                if w_dam > 0.05:
                    return lerp(terr_h, dam_crest_y, quintic_smooth01((w_dam - 0.05) / 0.45))
        return terr_h

    def query_road_nearest_u(x_u: float, z_u: float) -> Tuple[float, Vec2, float]:
        z_rh = -z_u
        best_dist = float("inf")
        best_xz = (x_u, z_u)
        best_y = sample_core_height_u(x_u, z_u)
        for rd in roads_rh:
            hit = nearest_road_sample_rh(x_u, z_rh, rd)
            if hit is not None and hit[0] < best_dist:
                best_dist = hit[0]
                best_xz = (hit[1], -hit[2])
                best_y = hit[3]
        return (best_dist, best_xz, best_y)

    # --- Build 21 Canonical Landmarks in Left-Handed Unity Space ---
    def mk_landmark_u(
        lid: str,
        real_name: str,
        category: str,
        rx: float,
        rz_s: float,
        yaw_rh: float,
        footprint: Tuple[float, float],
        notes: str,
        fixed_y: Optional[float] = None,
    ) -> LandmarkAnchorManifest:
        x_rh, z_rh = proj_rh(rx, rz_s)
        x_u, z_u = three_rh_to_unity_lh_xz(x_rh, z_rh)
        yaw_u = three_rh_yaw_to_unity_lh_yaw(yaw_rh)
        y_u = fixed_y if fixed_y is not None else get_walkable_height_u(x_u, z_u)
        _, acc_xz_u, _ = query_road_nearest_u(x_u, z_u)
        meta_info = LANDMARK_METADATA[lid]
        return LandmarkAnchorManifest(
            id=lid,
            legacy_aliases=spec.landmark_legacy_aliases.get(lid, []),
            real_world_name=real_name,
            category=category,
            role=meta_info["role"],
            prefab_key=meta_info["prefab_key"],
            seating_mode=meta_info["seating_mode"],
            x=round(x_u, 2),
            y=round(y_u, 2),
            z=round(z_u, 2),
            yaw_rad=round(yaw_u, 4),
            footprint_m=footprint,
            skirt_depth_m=4.5,
            real_xz=(round(rx, 1), round(-rz_s, 1)),
            access_xz=(round(acc_xz_u[0], 2), round(acc_xz_u[1], 2)),
            affordances=meta_info["affordances"],
            notes=notes,
        )

    landmarks_list: List[LandmarkAnchorManifest] = [
        mk_landmark_u("cfrd_dam", "Đập Thủy điện Tuyên Quang (CFRD Embankment)", "hydro_engineering", 295.0, 118.0, -0.96, (480.0, 150.0), "Monumental NW-SE concrete-faced rockfill dam crest & riprap slope", dam_crest_y),
        mk_landmark_u("spillway_chute", "Tràn Xả Lũ Thủy Điện Tuyên Quang (Radial-Gate Ski-Jump Spillway)", "hydro_engineering", -118.5, -198.0, -0.7, (68.0, 135.0), "4-bay red Tainter radial gates + deep sluices discharging SW into plunge pool", spillway_weir_y),
        mk_landmark_u("dividing_mole", "Đê Phân Lưu Bê Tông (Concrete-Armored Dividing Mole)", "hydro_engineering", -165.0, 125.0, -0.42, (32.0, 245.0), "Trapezoidal concrete-armored training wall separating plunge pool & tailrace", tailrace_water_y + 5.5),
        mk_landmark_u("powerhouse", "Nhà Máy Thủy Điện Tuyên Quang (342 MW Turbine Hall)", "hydro_engineering", -32.6, -80.1, -0.3, (96.0, 44.0), "Terracotta-roofed 3-unit Francis turbine hall at downstream dam toe", 48.0),
        mk_landmark_u("substation_220kv", "Trạm Biến Áp 220kV TĐ Tuyên Quang", "infrastructure", -211.0, 566.0, 0.24, (110.0, 52.0), "Graded southern hillside switchyard terrace with steel HV gantries"),
        mk_landmark_u("gam_river_bridge", "Cầu Sông Gâm (QL279 Bridge)", "infrastructure", -992.3, 620.9, -0.39, (14.0, 112.0), "Multi-span concrete girder highway bridge carrying QL279 across Sông Gâm", 50.2),
        mk_landmark_u("la_ca_quan_cafe", "La Cà Quán (Riverside Garden Café)", "social_hub", -792.0, 575.0, -0.52, (34.0, 24.0), "Warm lantern-lit timber/thatch riverside café overlooking Sông Gâm"),
        mk_landmark_u("na_hang_camping", "Na Hang Camping (SE Bridgehead Meadow Camp)", "social_hub", -918.0, 732.0, -0.62, (44.0, 32.0), "Grassy riverside glamping & gathering lawn adjacent to SE Sông Gâm bridgehead"),
        mk_landmark_u("hao_nam_pier", "Bến Thuyền Du Lịch Hào Nam (NW Reservoir Cove Pier)", "waterfront", -316.0, -410.0, 0.72, (38.0, 28.0), "Sheltered NW reservoir cove boat landing for DU LỊCH NA HANG tour boats", reservoir_water_y),
        mk_landmark_u("lang_chai_floating_village", "Ẩm Thực Làng Chài Tuấn Hoài (Floating Raft Village)", "waterfront", 48.0, -704.0, 0.18, (58.0, 46.0), "Floating timber/blue-pontoon restaurant & raft houses in northern reservoir cove", reservoir_water_y),
        mk_landmark_u("be_ca_fish_cages", "Bè Cá Hồ Thủy Điện Na Hang (Floating Aquaculture Cages)", "waterfront", 52.0, -808.0, 0.12, (64.0, 52.0), "Grid of bamboo walkways & blue-drum fish cages anchored in northern cove", reservoir_water_y),
        mk_landmark_u("tay_homestead_west_1", "Bản Tày Ven Đồi Tây 1 (Lower Trần Nhật Duật Stilt Compound)", "vernacular_homestead", -930.0, 345.0, 0.52, (26.0, 22.0), "Timber Tày Nhà sàn compound with brocade loom overlooking lower Sông Gâm"),
        mk_landmark_u("tay_homestead_west_2", "Bản Tày Ven Đồi Tây 2 (Mid-South Trần Nhật Duật Stilt Compound)", "vernacular_homestead", -895.0, 275.0, 0.46, (26.0, 22.0), "Shared contour foothill homestead with men lá distillery along Trần Nhật Duật"),
        mk_landmark_u("tay_homestead_west_3", "Bản Tày Ven Đồi Tây 3 (Mid-North Foothill Stilt Compound)", "vernacular_homestead", -745.0, 18.0, 0.35, (28.0, 22.0), "Hillside Tày stilt home & drying courtyard nestled into mid-west broadleaf slope"),
        mk_landmark_u("tay_homestead_west_4", "Bản Tày Ven Đồi Tây 4 (Hào Nam Ridge Saddle Homestead)", "vernacular_homestead", -585.0, -355.0, 0.25, (26.0, 20.0), "Upper NW foothill Tày stilt house overlooking Hào Nam reservoir cove"),
        mk_landmark_u("tay_homestead_south_1", "Nếp Nhà Chân Đồi Nam 1 (South QL279 Valley Homestead)", "vernacular_homestead", -515.0, 622.0, -0.22, (26.0, 22.0), "Southern valley Tày homestead & Cọn nước waterwheel along QL279"),
        mk_landmark_u("tay_homestead_south_2", "Nếp Nhà Chân Đồi Nam 2 (West South-Bank Homestead)", "vernacular_homestead", -565.0, 635.0, -0.25, (24.0, 20.0), "Neighboring vernacular house sharing the southern QL279 foothill bench"),
        mk_landmark_u("tay_homestead_south_3", "Nếp Nhà Chân Đồi Nam 3 (SW Bridgehead Town Cluster)", "vernacular_homestead", -965.0, 785.0, -0.68, (28.0, 22.0), "Riverside town bakery & stilt shop-house south of Na Hang Camping"),
        mk_landmark_u("se_dam_viewpoint", "Điểm Ngắm Cảnh Đập Thủy Điện (SE QL279 Overlook)", "social_hub", 575.0, 304.0, -0.55, (32.0, 24.0), "Panoramic SE abutment pavilion & stone balustrade overlooking CFRD dam"),
        mk_landmark_u("forested_eastern_island", "Đảo Rừng Hồ Thủy Điện (Eastern Forested Reservoir Island)", "natural_feature", 925.0, -20.0, 0.0, (175.0, 310.0), "Lush broadleaf-forested reservoir island with buff-limestone drawdown shoreline"),
        mk_landmark_u("diem_cau_ca_fishing_spot", "Điểm Câu Cá Tự Nhiên (SE Cove Fishing Spot)", "waterfront", 715.0, 615.0, -0.35, (26.0, 20.0), "Quiet reed-lined southern cove angling spot off SE QL279"),
    ]
    landmarks_by_id = {lm.id: lm for lm in landmarks_list}

    # --- Bake 512x512 Splatmaps, Biome Tint, Bathymetry/Flow & Scatter Density PNGs ---
    # Image convention: row 0 = North (+half_d, v=1 in Unity), row H-1 = South (-half_d, v=0 in Unity)
    splat_0 = np.zeros((TEX_RES, TEX_RES, 4), dtype=np.uint8)
    splat_1 = np.zeros((TEX_RES, TEX_RES, 4), dtype=np.uint8)
    biome_png = np.zeros((TEX_RES, TEX_RES, 4), dtype=np.uint8)
    bath_flow_png = np.zeros((TEX_RES, TEX_RES, 4), dtype=np.uint8)
    scatter_png = np.zeros((TEX_RES, TEX_RES, 4), dtype=np.uint8)

    # Kazuo Oga gouache base RGBs
    c_sage = np.array([127.0, 166.0, 80.0])
    c_moss = np.array([79.0, 121.0, 66.0])
    c_karst = np.array([185.0, 174.0, 152.0])
    c_ochre = np.array([183.0, 159.0, 120.0])
    c_asphalt = np.array([74.0, 80.0, 88.0])
    c_riprap = np.array([141.0, 136.0, 126.0])
    c_silt = np.array([118.0, 128.0, 108.0])

    landmark_clear_circles: List[Tuple[float, float, float]] = []
    for lm in landmarks_list:
        if lm.id in ("cfrd_dam", "forested_eastern_island"):
            continue
        r_clear = 0.42 * min(lm.footprint_m[0], lm.footprint_m[1]) + 4.0
        landmark_clear_circles.append((lm.x, lm.z, r_clear))

    # Precompute smooth continuous ESA WorldCover class probability grids (separable [0.25, 0.5, 0.25] + bilinear)
    # to eliminate blocky 16m nearest-neighbor squares in splatmap_0, sentinel2_biome, and scatter_density.
    def _smooth_indicator_grid(mask: np.ndarray) -> np.ndarray:
        arr = mask.astype(np.float64)
        padded_x = np.pad(arr, ((0, 0), (1, 1)), mode="edge")
        blur_x = 0.25 * padded_x[:, :-2] + 0.5 * padded_x[:, 1:-1] + 0.25 * padded_x[:, 2:]
        padded_y = np.pad(blur_x, ((1, 1), (0, 0)), mode="edge")
        return 0.25 * padded_y[:-2, :] + 0.5 * padded_y[1:-1, :] + 0.25 * padded_y[2:, :]

    wc_tree_smooth = _smooth_indicator_grid(cover_grid == 10)
    wc_bare_smooth = _smooth_indicator_grid(cover_grid == 60)

    for img_r in range(TEX_RES):
        v_u = 1.0 - (img_r + 0.5) / TEX_RES
        z_u = -half_d + v_u * world_d
        z_rh = -z_u
        for img_c in range(TEX_RES):
            u_u = (img_c + 0.5) / TEX_RES
            x_u = -half_w + u_u * world_w

            h = sample_core_height_u(x_u, z_u)
            slope = get_terrain_slope_u(x_u, z_u)
            rx, rz_s = unproj_rh(x_u, z_rh)
            u_s2 = clamp((rx + real_w * 0.5) / real_w, 0.0, 1.0)
            v_south_s2 = clamp((real_d * 0.5 - rz_s) / real_d, 0.0, 1.0)
            ndvi = sample_grid_bilinear_south_first(ndvi_grid, u_s2, v_south_s2)
            wc_tree_frac = sample_grid_bilinear_south_first(wc_tree_smooth, u_s2, v_south_s2)
            wc_bare_frac = sample_grid_bilinear_south_first(wc_bare_smooth, u_s2, v_south_s2)

            res_d = sample_lut_rh(res_sdf_rh, world_w, world_d, x_u, z_rh)
            tail_d = sample_lut_rh(tail_sdf_rh, world_w, world_d, x_u, z_rh)
            b_hit = closest_point_on_polyline_rh(
                x_u, z_rh, dam_waterproof_barrier_rh, dam_waterproof_barrier_cum
            )
            is_res = b_hit[6] >= 0.0 and h < reservoir_water_y - 0.12
            is_tail = b_hit[6] < -2.0 and tail_d > -3.5 and h < tailrace_water_y - 0.12

            # Signed water depths for Bathymetry LUT: [-4m .. +26m] -> [0 .. 255] (0.0m shoreline == byte 34)
            res_depth_signed = (
                reservoir_water_y - h if b_hit[6] >= 0.0 else -4.0
            )
            tail_depth_signed = (
                tailrace_water_y - h if (b_hit[6] < -2.0 and tail_d > -8.0) else -4.0
            )
            b_r = int(round(clamp((res_depth_signed + 4.0) / 30.0, 0.0, 1.0) * 255.0))
            b_g = int(round(clamp((tail_depth_signed + 4.0) / 30.0, 0.0, 1.0) * 255.0))

            if is_res:
                fx_u, fz_u = -0.12, -0.16
            elif is_tail and rz_s < 285.0 and rx < -150.0:
                fx_u, fz_u = flow_dir_rh[0], -flow_dir_rh[1]
            else:
                r_hit = closest_point_on_polyline_rh(
                    x_u, z_rh, river_center_rh, river_center_cum
                )
                fx_u, fz_u = r_hit[4], -r_hit[5]
            b_b = int(round(clamp(fx_u * 0.5 + 0.5, 0.0, 1.0) * 255.0))
            b_a = int(round(clamp(fz_u * 0.5 + 0.5, 0.0, 1.0) * 255.0))
            bath_flow_png[img_r, img_c] = (b_r, b_g, b_b, b_a)

            # Road & CFRD riprap proximity (strictly bounded by unclamped axial station on SE rockfill embankment!)
            rd_dist, _, _ = query_road_nearest_u(x_u, z_u)
            _, cf_axial_u, cf_down_u = cfrd_rockfill_station_and_down_rh(x_u, z_rh)
            on_riprap = (
                24.0 <= cf_axial_u <= cfrd_rockfill_len - 12.0
                and 4.5 <= cf_down_u <= 74.0
                and tail_d < -6.0
            )

            # NW Spillway weathered rock-cut/quarry apron ("Ẩm Thực Việt" area), low plunge-pool
            # shoreline revetment collar, and restored dense natural NW forest slope behind it.
            rel_sx = x_u - weir_center_rh[0]
            rel_sz = z_rh - weir_center_rh[1]
            s_ch_px = rel_sx * flow_dir_rh[0] + rel_sz * flow_dir_rh[1]
            se_lat_px = -(rel_sx * weir_axis_dir_rh[0] + rel_sz * weir_axis_dir_rh[1])
            rockcut_outer_lat = lerp(
                -56.0, -64.0, quintic_smooth01((s_ch_px - 60.0) / 70.0)
            )
            w_nw_apron = (
                quintic_smooth01((-b_hit[6] - 6.0) / 8.0)
                * quintic_smooth01((s_ch_px - 4.0) / 10.0)
                * quintic_falloff(max(0.0, s_ch_px - 128.0), 28.0)
                * quintic_smooth01((-26.0 - se_lat_px) / 6.0)
                * quintic_falloff(max(0.0, rockcut_outer_lat - se_lat_px), 10.0)
                * (0.0 if (is_res or is_tail) else 1.0)
            )
            w_nw_revetment = (
                quintic_smooth01((s_ch_px - 96.0) / 14.0)
                * quintic_falloff(max(0.0, s_ch_px - (chute_length_m + 145.0)), 40.0)
                * quintic_smooth01((-28.0 - se_lat_px) / 8.0)
                * quintic_falloff(max(0.0, -tail_d - 2.0), 9.0)
                * quintic_falloff(max(0.0, h - (tailrace_water_y + 5.5)), 5.0)
                * (0.0 if (is_res or is_tail) else 1.0)
            )
            w_nw_rockcut = max(w_nw_apron, w_nw_revetment)
            w_nw_forest = (
                quintic_smooth01((-b_hit[6] - 12.0) / 10.0)
                * quintic_smooth01((s_ch_px - 12.0) / 16.0)
                * quintic_falloff(max(0.0, s_ch_px - 250.0), 40.0)
                * quintic_smooth01((rockcut_outer_lat - 2.0 - se_lat_px) / 10.0)
                * quintic_falloff(max(0.0, -185.0 - se_lat_px), 35.0)
                * quintic_smooth01((-tail_d - 6.0) / 8.0)
                * quintic_smooth01((h - (tailrace_water_y + 3.0)) / 4.0)
                * (1.0 - w_nw_rockcut)
                * (0.0 if (is_res or is_tail) else 1.0)
            )

            w_asphalt = quintic_falloff(max(0.0, rd_dist - 3.6), 1.6)
            w_shoulder = (1.0 - w_asphalt) * quintic_falloff(max(0.0, rd_dist - 5.8), 3.6)
            w_riprap = (1.0 - w_asphalt) * (0.92 if on_riprap else 0.0)
            w_silt = (
                0.88
                if (is_res or is_tail)
                else quintic_falloff(max(0.0, h - tailrace_water_y), 1.8)
                * (1.0 if tail_d > -10.0 else 0.0)
            )
            w_ochre = (
                quintic_falloff(h - reservoir_water_y, 2.8) * 0.80
                if (res_d > -26.0 and reservoir_water_y <= h <= reservoir_water_y + 2.8)
                else 0.0
            )
            riverbank_green = quintic_smooth01((tail_d + 38.0) / 14.0)
            veg_canopy = clamp(
                0.45 * wc_tree_frac
                + 0.75 * clamp((ndvi - 0.30) / 0.34, 0.0, 1.0)
                + 0.80 * riverbank_green,
                0.0,
                1.0,
            )
            karst_slope_start = 0.68 + 0.60 * veg_canopy
            bare_karst_boost = (
                0.55
                * wc_bare_frac
                * quintic_falloff(max(0.0, ndvi - 0.10), 0.10)
                * quintic_falloff(max(0.0, tail_d + 36.0), 10.0)
            )
            w_karst = (
                clamp(
                    quintic_smooth01((slope - karst_slope_start) / 0.45)
                    + bare_karst_boost,
                    0.0,
                    1.0,
                )
                * (1.0 - 0.78 * veg_canopy)
                * (1.0 - max(w_asphalt, w_riprap))
            )
            if w_nw_rockcut > 0.001:
                # Weathered-grey rock-cut apron right beside NW spillway chute + low shoreline collar
                rev_karst_cap = 0.52 if h <= tailrace_water_y + 2.5 else 0.28
                rev_sh_cap = 0.12 if h <= tailrace_water_y + 2.5 else 0.06
                target_nw_karst = max(0.62 * w_nw_apron, rev_karst_cap * w_nw_revetment)
                target_nw_sh = max(0.16 * w_nw_apron, rev_sh_cap * w_nw_revetment)
                non_road = 1.0 - max(w_asphalt, w_riprap)
                w_karst = max(w_karst, target_nw_karst * non_road)
                w_shoulder = max(w_shoulder, target_nw_sh * non_road)
            rem = max(
                0.0,
                1.0 - (w_asphalt + w_shoulder + w_riprap + w_silt + w_ochre + w_karst),
            )
            forest_frac = clamp(
                lerp(0.18, 0.72, wc_tree_frac)
                + 0.38 * clamp((ndvi - 0.32) / 0.42, 0.0, 1.0),
                0.0,
                0.92,
            )
            if w_nw_forest > 0.001:
                forest_frac = max(forest_frac, lerp(forest_frac, 0.86, w_nw_forest))
            w_forest = rem * forest_frac
            w_meadow = max(0.02, rem * (1.0 - forest_frac))

            weights = np.array(
                [
                    w_meadow,
                    w_forest,
                    w_karst,
                    w_ochre,
                    w_asphalt,
                    w_shoulder,
                    w_riprap,
                    w_silt,
                ],
                dtype=np.float64,
            )
            w_sum = float(np.sum(weights)) or 1.0
            weights /= w_sum
            q_w = np.floor(weights * 255.0).astype(np.int32)
            diff = 255 - int(np.sum(q_w))
            q_w[int(np.argmax(weights))] += diff

            splat_0[img_r, img_c] = q_w[:4].astype(np.uint8)
            splat_1[img_r, img_c] = q_w[4:].astype(np.uint8)

            rgb = (
                weights[0] * c_sage
                + weights[1] * c_moss
                + weights[2] * c_karst
                + weights[3] * c_ochre
                + weights[4] * c_asphalt
                + weights[5] * c_ochre
                + weights[6] * c_riprap
                + weights[7] * c_silt
            )
            ndvi_u8 = int(round(clamp((ndvi + 0.2) / 1.1, 0.0, 1.0) * 255.0))
            biome_png[img_r, img_c] = (
                int(round(rgb[0])),
                int(round(rgb[1])),
                int(round(rgb[2])),
                ndvi_u8,
            )

            # Foliage & rock scatter density (strictly 0 on water, roads, dam rockfill, landmark pads, spillway chute)
            in_lm = any(
                (x_u - lx) ** 2 + (z_u - lz) ** 2 <= lr * lr
                for lx, lz, lr in landmark_clear_circles
            )
            in_nw_chute = (
                -6.0 <= s_ch_px <= chute_length_m + 14.0 and abs(se_lat_px) <= 36.0
            )
            if (
                is_res
                or is_tail
                or rd_dist < 8.5
                or on_riprap
                or in_lm
                or in_nw_chute
                or b_hit[0] < 16.0
            ):
                scatter_png[img_r, img_c] = (0, 0, 0, 0)
            else:
                nw_tree_clear = clamp(w_nw_rockcut * 1.45, 0.0, 1.0)
                tree_allow = 1.0 - nw_tree_clear
                sc_tree = int(
                    round(clamp(weights[1] * 1.15 * tree_allow, 0.0, 1.0) * 255.0)
                )
                sc_bamboo = int(
                    round(
                        clamp(
                            weights[1]
                            * 0.65
                            * tree_allow
                            * quintic_falloff(max(0.0, h - 88.0), 36.0),
                            0.0,
                            1.0,
                        )
                        * 255.0
                    )
                )
                sc_grass = int(
                    round(
                        clamp(
                            weights[0] * 1.1 * (1.0 - 0.65 * nw_tree_clear), 0.0, 1.0
                        )
                        * 255.0
                    )
                )
                sc_rock = int(round(clamp(weights[2] * 0.9, 0.0, 1.0) * 255.0))
                scatter_png[img_r, img_c] = (sc_tree, sc_bamboo, sc_grass, sc_rock)

    Image.fromarray(splat_0, mode="RGBA").save(bundle_dir / "splatmap_0.png")
    Image.fromarray(splat_1, mode="RGBA").save(bundle_dir / "splatmap_1.png")
    Image.fromarray(biome_png, mode="RGBA").save(bundle_dir / "sentinel2_biome.png")
    Image.fromarray(bath_flow_png, mode="RGBA").save(bundle_dir / "bathymetry_flow.png")
    Image.fromarray(scatter_png, mode="RGBA").save(bundle_dir / "scatter_density.png")

    # --- Assemble Validated WorldVectorsManifest in Left-Handed Unity Space ---
    roads_manifest: List[RoadSplineManifest] = []
    for rd in roads_rh:
        step_k = max(1, len(rd["xs"]) // 90)
        idxs = list(range(0, len(rd["xs"]), step_k))
        if idxs[-1] != len(rd["xs"]) - 1:
            idxs.append(len(rd["xs"]) - 1)
        knots = [
            SplineKnot3D(
                x=round(float(rd["xs"][k]), 2),
                y=round(float(rd["ys"][k]), 2),
                z=round(float(-rd["zs_rh"][k]), 2),
                on_deck=bool(rd["on_deck"][k]),
                station_m=round(float(rd["sts"][k]), 2),
            )
            for k in idxs
        ]
        roads_manifest.append(
            RoadSplineManifest(
                id=rd["id"],
                name=rd["name"],
                road_class=rd["road_class"],
                width_m=rd["width_m"],
                flat_half_w=rd["flat_half_w"],
                shoulder_blend_m=rd["shoulder_blend_m"],
                total_length_m=round(rd["total_length_m"], 2),
                knots=knots,
                deck_spans=[RoadDeckSpanManifest(**sp) for sp in rd["deck_spans"]],
            )
        )

    spill_stations: List[SpillwayStationManifest] = []
    for k in range(17):
        t = k / 16.0
        st_m = t * chute_length_m
        sx_rh = weir_center_rh[0] + flow_dir_rh[0] * st_m
        sz_rh = weir_center_rh[1] + flow_dir_rh[1] * st_m
        sy = sample_chute_y(t)
        w_m = lerp(max(46.0, spill_station_max - spill_station_min), 52.0, t)
        spill_stations.append(
            SpillwayStationManifest(
                station_m=round(st_m, 2),
                x=round(sx_rh, 2),
                y=round(sy, 2),
                z=round(-sz_rh, 2),
                width_m=round(w_m, 2),
                aeration=round(clamp(0.12 + 0.85 * t, 0.0, 1.0), 3),
            )
        )

    spillway_manifest = SpillwayProfileManifest(
        weir_center_xz=(round(weir_center_rh[0], 2), round(-weir_center_rh[1], 2)),
        chute_end_xz=(round(chute_end_rh[0], 2), round(-chute_end_rh[1], 2)),
        plunge_pool_center_xz=(round(plunge_pool_rh[0], 2), round(-plunge_pool_rh[1], 2)),
        tailrace_merge_xz=(round(tailrace_merge_rh[0], 2), round(-tailrace_merge_rh[1], 2)),
        flow_dir_xz=(round(flow_dir_rh[0], 4), round(-flow_dir_rh[1], 4)),
        weir_axis_dir_xz=(round(weir_axis_dir_rh[0], 4), round(-weir_axis_dir_rh[1], 4)),
        chute_length_m=round(chute_length_m, 2),
        weir_width_m=round(max(46.0, spill_station_max - spill_station_min), 2),
        chute_end_width_m=52.0,
        stations=spill_stations,
    )

    rivers_manifest: List[RiverSplineManifest] = [
        RiverSplineManifest(
            id="na_hang_reservoir_main",
            name="Hồ Thủy Điện Tuyên Quang (Upstream Reservoir Channel)",
            water_kind="reservoir",
            surface_y=reservoir_water_y,
            mean_width_m=420.0,
            knots=[
                SplineKnot3D(
                    x=round(px, 2),
                    y=reservoir_water_y,
                    z=round(-pz, 2),
                    station_m=float(idx * 220),
                )
                for idx, (px, pz) in enumerate(
                    [
                        proj_rh(180.0, -880.0),
                        proj_rh(120.0, -560.0),
                        proj_rh(85.0, -260.0),
                        proj_rh(45.0, -145.0),
                    ]
                )
            ],
        ),
        RiverSplineManifest(
            id="song_gam_tailrace_channel",
            name="Hạ Lưu Sông Gâm (Tailrace & Valley River)",
            water_kind="tailrace_river",
            surface_y=tailrace_water_y,
            mean_width_m=92.0,
            knots=[
                SplineKnot3D(
                    x=round(px, 2),
                    y=tailrace_water_y,
                    z=round(-pz, 2),
                    station_m=round(river_center_cum[idx], 2),
                )
                for idx, (px, pz) in enumerate(river_center_rh)
            ],
        ),
    ]

    terraces_manifest = [
        HillsideTerraceManifest(
            id=t["id"],
            label=t["label"],
            center_x=round(t["cx"], 2),
            center_z=round(-t["cz_rh"], 2),
            yaw_rad=round(three_rh_yaw_to_unity_lh_yaw(t["yaw_rh"]), 4),
            half_width_m=t["hw"],
            half_depth_m=t["hd"],
            blend_width_m=t["bw"],
            target_y=t["ty"],
        )
        for t in terraces_rh
    ]

    # OSM Building Footprints inside Core Bounds
    osm_buildings_manifest: List[BuildingFootprintManifest] = []
    for idx_b, b in enumerate(blueprint["openstreetmap"]["buildings"]):
        pts_u = [
            three_rh_to_unity_lh_xz(*proj_rh(float(p[0]), float(p[1])))
            for p in b["points"]
        ]
        if len(pts_u) < 3:
            continue
        cx_u = sum(p[0] for p in pts_u[:-1]) / max(1, len(pts_u) - 1)
        cz_u = sum(p[1] for p in pts_u[:-1]) / max(1, len(pts_u) - 1)
        if abs(cx_u) > half_w - 12.0 or abs(cz_u) > half_d - 12.0:
            continue
        dx_b = pts_u[1][0] - pts_u[0][0]
        dz_b = pts_u[1][1] - pts_u[0][1]
        yaw_b = wrap_pi(math.atan2(dx_b, dz_b))
        w_b = clamp(math.hypot(dx_b, dz_b), 8.0, 32.0)
        d_b = clamp(
            math.hypot(pts_u[2][0] - pts_u[1][0], pts_u[2][1] - pts_u[1][1])
            if len(pts_u) > 2
            else 10.0,
            7.0,
            26.0,
        )
        osm_buildings_manifest.append(
            BuildingFootprintManifest(
                osm_id=int(b["id"]),
                name=b.get("name"),
                building_tag=b.get("tags", {}).get("building", "yes"),
                center_x=round(cx_u, 2),
                center_y=round(get_walkable_height_u(cx_u, cz_u), 2),
                center_z=round(cz_u, 2),
                yaw_rad=round(yaw_b, 4),
                width_m=round(w_b, 2),
                depth_m=round(d_b, 2),
                prefab_variant=(
                    "tay_stilt_house_tile" if idx_b % 2 == 0 else "tay_stilt_house_thatch"
                ),
                polygon_xz=[(round(px, 2), round(pz, 2)) for px, pz in pts_u],
            )
        )

    # --- 4 Concentrated Kinetic Corridors (>= 85% Focal Motion) ---
    kinetic_corridors_rel = (
        spec.kinetic_corridors_spec_json or DEFAULT_KINETIC_CORRIDORS_REL_PATH
    )
    kinetic_corridors_path = repo_root / kinetic_corridors_rel
    if spec.kinetic_corridors_spec_json is not None or kinetic_corridors_path.exists():
        kinetic_corridors_manifest = compile_kinetic_corridors_manifest(
            kinetic_corridors_path,
            roads_manifest=roads_manifest,
            projector_rh_fn=proj_rh,
            reservoir_water_y=reservoir_water_y,
            tailrace_water_y=tailrace_water_y,
        )
    else:
        kinetic_corridors_manifest = [
            KineticCorridorManifest(
                id="corridor_dam_crest_scooters",
                name="Dam Crest & Spillway Scooter Loop",
                focal_zone="dam_spillway_grid",
                closed=True,
                fillet_radius_m=5.0,
                lane_offset_m=1.6,
                default_speed_mps=7.2,
                knots=roads_manifest[1].knots,
            ),
            KineticCorridorManifest(
                id="corridor_hao_nam_reservoir_cruisers",
                name="Hào Nam Cove -> Floating Village Tour Boat Loop",
                focal_zone="bridge_pier_waterfront",
                closed=True,
                fillet_radius_m=18.0,
                lane_offset_m=0.0,
                default_speed_mps=4.6,
                knots=[
                    SplineKnot3D(
                        x=round(px, 2),
                        y=reservoir_water_y,
                        z=round(-pz, 2),
                        station_m=float(i * 120),
                    )
                    for i, (px, pz) in enumerate(
                        [
                            proj_rh(-295.0, -370.0),
                            proj_rh(-110.0, -520.0),
                            proj_rh(65.0, -610.0),
                            proj_rh(145.0, -760.0),
                            proj_rh(210.0, -420.0),
                            proj_rh(15.0, -245.0),
                        ]
                    )
                ],
            ),
            KineticCorridorManifest(
                id="corridor_town_bridge_cafe_promenade",
                name="QL279 Bridge, La Cà Quán & Na Hang Camping Loop",
                focal_zone="town_cafe_promenade",
                closed=True,
                fillet_radius_m=6.0,
                lane_offset_m=1.8,
                default_speed_mps=6.8,
                knots=roads_manifest[0].knots[len(roads_manifest[0].knots) // 3 :],
            ),
            KineticCorridorManifest(
                id="corridor_song_gam_sampan_loop",
                name="Sông Gâm Downstream Wooden Sampan Loop",
                focal_zone="camping_meadow_overlook",
                closed=True,
                fillet_radius_m=14.0,
                lane_offset_m=0.0,
                default_speed_mps=2.8,
                knots=[
                    SplineKnot3D(
                        x=round(px, 2),
                        y=tailrace_water_y,
                        z=round(-pz, 2),
                        station_m=float(i * 95),
                    )
                    for i, (px, pz) in enumerate(
                        [
                            proj_rh(-465.0, 415.0),
                            proj_rh(-720.0, 500.0),
                            proj_rh(-985.0, 618.0),
                            proj_rh(-1115.0, 710.0),
                            proj_rh(-940.0, 600.0),
                            proj_rh(-685.0, 478.0),
                        ]
                    )
                ],
            ),
        ]

    # --- 10 Authentic Na Hang Ecological Fauna Zones in Unity Space ---
    def ring_waypoints_u(cx: float, cz: float, rx_m: float, rz_m: float) -> List[Vec2]:
        return [
            (round(cx + rx_m, 2), round(cz, 2)),
            (round(cx + 0.3 * rx_m, 2), round(cz + rz_m, 2)),
            (round(cx - rx_m, 2), round(cz + 0.25 * rz_m, 2)),
            (round(cx - 0.35 * rx_m, 2), round(cz - rz_m, 2)),
        ]

    lm_hs_s1 = landmarks_by_id["tay_homestead_south_1"]
    lm_view = landmarks_by_id["se_dam_viewpoint"]
    lm_camp = landmarks_by_id["na_hang_camping"]
    lm_hs_w4 = landmarks_by_id["tay_homestead_west_4"]
    lm_isl = landmarks_by_id["forested_eastern_island"]
    lm_cafe = landmarks_by_id["la_ca_quan_cafe"]
    lm_pier = landmarks_by_id["hao_nam_pier"]
    lm_beca = landmarks_by_id["be_ca_fish_cages"]

    ecological_zones_manifest: List[EcologicalZoneManifest] = [
        EcologicalZoneManifest(
            zone_id="fauna_water_buffalo_terrace",
            species_name="Highland Water Buffalo",
            vietnamese_name="Đàn Trâu Bản Tày",
            collective_noun="herd",
            habitat_type="Sông Gâm terraced valley pasture",
            prefab_key="Fauna_WaterBuffalo",
            count=6,
            center_x=round(lm_hs_s1.x + 28.0, 2),
            center_y=round(sample_core_height_u(lm_hs_s1.x + 28.0, lm_hs_s1.z + 18.0), 2),
            center_z=round(lm_hs_s1.z + 18.0, 2),
            patrol_radius_m=24.0,
            speed_m_per_s=2.4,
            poignancy=6.5,
            route_waypoints_xz=ring_waypoints_u(lm_hs_s1.x + 28.0, lm_hs_s1.z + 18.0, 18.0, 14.0),
        ),
        EcologicalZoneManifest(
            zone_id="fauna_spotted_deer_pacta",
            species_name="Na Hang Spotted Forest Deer",
            vietnamese_name="Đàn Hươu Sao Rừng Na Hang",
            collective_noun="herd",
            habitat_type="SE Overlook woodland glade sanctuary",
            prefab_key="Fauna_SpottedDeer",
            count=7,
            center_x=round(lm_view.x + 34.0, 2),
            center_y=round(sample_core_height_u(lm_view.x + 34.0, lm_view.z - 28.0), 2),
            center_z=round(lm_view.z - 28.0, 2),
            patrol_radius_m=28.0,
            speed_m_per_s=4.2,
            poignancy=7.1,
            route_waypoints_xz=ring_waypoints_u(lm_view.x + 34.0, lm_view.z - 28.0, 22.0, 16.0),
        ),
        EcologicalZoneManifest(
            zone_id="fauna_highland_horse_meadow",
            species_name="Tuyên Quang Highland & White Horses",
            vietnamese_name="Đàn Ngựa Vùng Cao & Ngựa Bạch",
            collective_noun="herd",
            habitat_type="Na Hang Camping riverside open meadow",
            prefab_key="Fauna_HighlandHorse",
            count=6,
            center_x=round(lm_camp.x + 26.0, 2),
            center_y=round(sample_core_height_u(lm_camp.x + 26.0, lm_camp.z + 16.0), 2),
            center_z=round(lm_camp.z + 16.0, 2),
            patrol_radius_m=26.0,
            speed_m_per_s=5.0,
            poignancy=6.9,
            route_waypoints_xz=ring_waypoints_u(lm_camp.x + 26.0, lm_camp.z + 16.0, 20.0, 14.0),
        ),
        EcologicalZoneManifest(
            zone_id="fauna_mountain_goat_karst",
            species_name="Na Hang Limestone Mountain Goat",
            vietnamese_name="Đàn Dê Núi Đá Vôi Na Hang",
            collective_noun="herd",
            habitat_type="Hào Nam & NW karst limestone crags",
            prefab_key="Fauna_MountainGoat",
            count=7,
            center_x=round(lm_hs_w4.x - 36.0, 2),
            center_y=round(sample_core_height_u(lm_hs_w4.x - 36.0, lm_hs_w4.z + 32.0), 2),
            center_z=round(lm_hs_w4.z + 32.0, 2),
            patrol_radius_m=24.0,
            speed_m_per_s=3.6,
            poignancy=6.8,
            route_waypoints_xz=ring_waypoints_u(lm_hs_w4.x - 36.0, lm_hs_w4.z + 32.0, 18.0, 15.0),
        ),
        EcologicalZoneManifest(
            zone_id="fauna_tonkin_snub_nosed_monkey",
            species_name="Tonkin Snub-Nosed Monkey (Rhinopithecus avunculus)",
            vietnamese_name="Đàn Voọc Mũi Hếch Na Hang",
            collective_noun="troop",
            habitat_type="Eastern Forested Island canopy cliffs",
            prefab_key="Fauna_TonkinMonkey",
            count=9,
            center_x=round(lm_isl.x, 2),
            center_y=round(sample_core_height_u(lm_isl.x, lm_isl.z) + 4.5, 2),
            center_z=round(lm_isl.z, 2),
            patrol_radius_m=32.0,
            speed_m_per_s=4.4,
            poignancy=8.4,
            route_waypoints_xz=ring_waypoints_u(lm_isl.x, lm_isl.z, 26.0, 24.0),
        ),
        EcologicalZoneManifest(
            zone_id="fauna_wading_white_egrets",
            species_name="White Lake Egret",
            vietnamese_name="Đàn Cò Trắng Bờ Sông Gâm",
            collective_noun="colony",
            habitat_type="Sông Gâm & La Cà Quán shallow shoreline",
            prefab_key="Fauna_WhiteEgret",
            count=10,
            center_x=round(lm_cafe.x + 18.0, 2),
            center_y=tailrace_water_y,
            center_z=round(lm_cafe.z + 24.0, 2),
            patrol_radius_m=20.0,
            speed_m_per_s=2.2,
            poignancy=6.3,
            route_waypoints_xz=ring_waypoints_u(lm_cafe.x + 18.0, lm_cafe.z + 24.0, 14.0, 10.0),
        ),
        EcologicalZoneManifest(
            zone_id="fauna_flying_bird_flocks",
            species_name="Soaring Egrets & Forest Songbirds",
            vietnamese_name="Đàn Chim & Cò Trắng Bay Lượn",
            collective_noun="flock",
            habitat_type="Aerial thermal currents over Hồ Thủy Điện Na Hang",
            prefab_key="Fauna_SoaringBird",
            count=23,
            center_x=40.0,
            center_y=round(reservoir_water_y + 38.0, 2),
            center_z=180.0,
            patrol_radius_m=85.0,
            speed_m_per_s=8.5,
            poignancy=6.6,
            route_waypoints_xz=ring_waypoints_u(40.0, 180.0, 95.0, 75.0),
        ),
        EcologicalZoneManifest(
            zone_id="fauna_perching_shuttle_birds",
            species_name="Kingfishers & Highland Songbirds",
            vietnamese_name="Đàn Chim Rừng & Bói Cá Đậu Mái Hiên",
            collective_noun="flock",
            habitat_type="Café pergola, stilt verandas & Cọn nước beams",
            prefab_key="Fauna_Kingfisher",
            count=14,
            center_x=round(lm_cafe.x, 2),
            center_y=round(lm_cafe.y + 3.2, 2),
            center_z=round(lm_cafe.z, 2),
            patrol_radius_m=18.0,
            speed_m_per_s=5.4,
            poignancy=6.2,
            route_waypoints_xz=ring_waypoints_u(lm_cafe.x, lm_cafe.z, 15.0, 12.0),
        ),
        EcologicalZoneManifest(
            zone_id="fauna_swimming_duck_flocks",
            species_name="Na Hang Wild Mallard & Teal Waterfowl",
            vietnamese_name="Đàn Vịt Trời Bơi Đội Hình Chữ V",
            collective_noun="flock",
            habitat_type="Bến Thuyền Hào Nam calm reservoir cove",
            prefab_key="Fauna_StreamDuck",
            count=19,
            center_x=round(lm_pier.x + 28.0, 2),
            center_y=reservoir_water_y,
            center_z=round(lm_pier.z + 24.0, 2),
            patrol_radius_m=24.0,
            speed_m_per_s=3.0,
            poignancy=6.4,
            route_waypoints_xz=ring_waypoints_u(lm_pier.x + 28.0, lm_pier.z + 24.0, 18.0, 14.0),
        ),
        EcologicalZoneManifest(
            zone_id="fauna_song_gam_golden_carp",
            species_name="Cá Lăng, Cá Chiên & Cá Bỗng Sông Gâm",
            vietnamese_name="Đàn Cá Lăng & Cá Bỗng Sông Gâm",
            collective_noun="school",
            habitat_type="Clear emerald waters of Bè Cá & Làng Chài cove",
            prefab_key="Fauna_RiverCarp",
            count=48,
            center_x=round(lm_beca.x, 2),
            center_y=round(reservoir_water_y - 0.35, 2),
            center_z=round(lm_beca.z - 18.0, 2),
            patrol_radius_m=22.0,
            speed_m_per_s=3.8,
            poignancy=6.7,
            route_waypoints_xz=ring_waypoints_u(lm_beca.x, lm_beca.z - 18.0, 16.0, 14.0),
        ),
    ]

    # --- 6 Canonical Camera Presets (Mirrored from World3DCanvas.tsx into Left-Handed Unity XYZ) ---
    def safe_cam_u(x_rh: float, min_lift: float, abs_y: float, z_rh: float) -> Tuple[float, float, float]:
        cx = clamp(x_rh, -half_w + 24.0, half_w - 24.0)
        cz_u = clamp(-z_rh, -half_d + 24.0, half_d - 24.0)
        gy = max(get_walkable_height_u(cx, cz_u), tailrace_water_y)
        return (round(cx, 2), round(max(abs_y, gy + min_lift), 2), round(cz_u, 2))

    ph_lm = landmarks_by_id["powerhouse"]
    br_lm = landmarks_by_id["gam_river_bridge"]
    lc_lm = landmarks_by_id["lang_chai_floating_village"]
    hs2_lm = landmarks_by_id["tay_homestead_west_2"]

    camera_presets_manifest: List[CameraPresetManifest] = [
        CameraPresetManifest(
            id="overview",
            key_label="1",
            short_label="Overview",
            pos_xyz=safe_cam_u(-295.0, 58.0, 202.0, 342.0),
            target_xyz=(44.0, 68.0, 32.0),
        ),
        CameraPresetManifest(
            id="dam_spillway",
            key_label="2",
            short_label="Spillway",
            pos_xyz=safe_cam_u(plunge_pool_rh[0] - 86.0, 36.0, tailrace_water_y + 66.0, plunge_pool_rh[1] + 92.0),
            target_xyz=(round(weir_center_rh[0] + 22.0, 2), round(tailrace_water_y + 26.0, 2), round(-(weir_center_rh[1] + 36.0), 2)),
        ),
        CameraPresetManifest(
            id="powerhouse_grid",
            key_label="3",
            short_label="Powerhouse & 220kV",
            pos_xyz=safe_cam_u(ph_lm.x - 164.0, 28.0, tailrace_water_y + 58.0, -ph_lm.z + 176.0),
            target_xyz=(round(ph_lm.x + 14.0, 2), round(tailrace_water_y + 18.0, 2), round(ph_lm.z - 46.0, 2)),
        ),
        CameraPresetManifest(
            id="riverside_bridge_cafe",
            key_label="4",
            short_label="Bridge & Café",
            pos_xyz=safe_cam_u(lm_cafe.x + 54.0, 22.0, tailrace_water_y + 34.0, -lm_cafe.z - 66.0),
            target_xyz=(round(0.5 * (br_lm.x + lm_cafe.x), 2), round(tailrace_water_y + 8.0, 2), round(0.5 * (br_lm.z + lm_cafe.z), 2)),
        ),
        CameraPresetManifest(
            id="floating_village_cove",
            key_label="5",
            short_label="Floating Cove",
            pos_xyz=safe_cam_u(lc_lm.x + 88.0, 18.0, reservoir_water_y + 21.0, -lc_lm.z - 32.0),
            target_xyz=(round(0.5 * (lc_lm.x + lm_beca.x) - 2.0, 2), round(reservoir_water_y + 2.5, 2), round(0.5 * (lc_lm.z + lm_beca.z), 2)),
        ),
        CameraPresetManifest(
            id="tay_foothill_terraces",
            key_label="6",
            short_label="Tày Craft Village",
            pos_xyz=safe_cam_u(-552.0, 20.0, hs2_lm.y + 22.0, 304.0),
            target_xyz=(-598.0, round(hs2_lm.y + 3.5, 2), -254.0),
        ),
    ]

    # --- Connected 3D Road & Landmark NavGraph ---
    nav_nodes: List[NavNodeManifest] = []
    nav_edges: List[NavEdgeManifest] = []
    edge_seen: set[Tuple[str, str]] = set()

    def add_edge_manifest(a_id: str, b_id: str, node_map: Dict[str, NavNodeManifest]) -> None:
        if a_id == b_id:
            return
        key = (a_id, b_id) if a_id < b_id else (b_id, a_id)
        if key in edge_seen:
            return
        edge_seen.add(key)
        na = node_map[a_id]
        nb = node_map[b_id]
        cost = round(math.hypot(na.x - nb.x, na.y - nb.y, na.z - nb.z), 2)
        nav_edges.append(NavEdgeManifest(from_id=a_id, to_id=b_id, cost_m=cost))

    node_map: Dict[str, NavNodeManifest] = {}
    road_node_ids: List[str] = []
    nodes_by_road: Dict[str, List[str]] = {}

    for rd_m in roads_manifest:
        r_nids: List[str] = []
        prev_nid: Optional[str] = None
        for idx_k, kn in enumerate(rd_m.knots):
            nid = f"nav_{rd_m.id}_{idx_k}"
            nm = NavNodeManifest(node_id=nid, x=kn.x, y=kn.y, z=kn.z, road_id=rd_m.id)
            nav_nodes.append(nm)
            node_map[nid] = nm
            road_node_ids.append(nid)
            r_nids.append(nid)
            if prev_nid is not None:
                add_edge_manifest(prev_nid, nid, node_map)
            prev_nid = nid
        nodes_by_road[rd_m.id] = r_nids

    # Connect every road junction where two different corridors come within <= 48m (plus closest-pair fallback)
    road_ids = list(nodes_by_road.keys())
    for ia in range(len(road_ids)):
        for ib in range(ia + 1, len(road_ids)):
            best_pair: Optional[Tuple[float, str, str]] = None
            for na_id in nodes_by_road[road_ids[ia]]:
                na = node_map[na_id]
                for nb_id in nodes_by_road[road_ids[ib]]:
                    nb = node_map[nb_id]
                    d_xz = math.hypot(na.x - nb.x, na.z - nb.z)
                    if best_pair is None or d_xz < best_pair[0]:
                        best_pair = (d_xz, na_id, nb_id)
            if best_pair is not None and best_pair[0] <= 65.0:
                add_edge_manifest(best_pair[1], best_pair[2], node_map)

    # Add landmark nodes + access nodes linked to the 2 nearest road nodes
    for lm in landmarks_list:
        b_nid = f"nav_lm_{lm.id}"
        acc_nid = f"nav_acc_{lm.id}"
        acc_y = round(get_walkable_height_u(lm.access_xz[0], lm.access_xz[1]), 2)
        b_node = NavNodeManifest(
            node_id=b_nid, x=lm.x, y=lm.y, z=lm.z, landmark_id=lm.id
        )
        acc_node = NavNodeManifest(
            node_id=acc_nid,
            x=lm.access_xz[0],
            y=acc_y,
            z=lm.access_xz[1],
            road_id=f"driveway_{lm.id}",
        )
        nav_nodes.extend([b_node, acc_node])
        node_map[b_nid] = b_node
        node_map[acc_nid] = acc_node
        add_edge_manifest(b_nid, acc_nid, node_map)

        nearest_rns = sorted(
            road_node_ids,
            key=lambda rn: math.hypot(
                node_map[rn].x - acc_node.x, node_map[rn].z - acc_node.z
            ),
        )[:2]
        for rn in nearest_rns:
            add_edge_manifest(acc_nid, rn, node_map)

    meta_manifest = GeoMetaManifest(
        slug=spec.slug,
        title=spec.title,
        projection_mode=spec.projection_mode,
        center_lat=spec.center_lat,
        center_lon=spec.center_lon,
        real_width_m=real_w,
        real_depth_m=real_d,
        skirt_width_m=skirt_w,
        skirt_depth_m=skirt_d,
        world_width_m=world_w,
        world_depth_m=world_d,
        skirt_world_width_m=skirt_world_w,
        skirt_world_depth_m=skirt_world_d,
        m_per_deg_lat=projector_u.m_per_deg_lat,
        m_per_deg_lon=round(projector_u.m_per_deg_lon, 4),
        warp_x=spec.warp_x,
        warp_z=spec.warp_z,
        core_heightmap_res=CORE_RAW_N,
        skirt_heightmap_res=SKIRT_RAW_N,
        elev_min_m=elev_min_m,
        elev_max_m=elev_max_m,
        elev_span_m=elev_span_m,
        skirt_elev_min_m=skirt_elev_min_m,
        skirt_elev_max_m=skirt_elev_max_m,
    )

    breeze_komorebi_rel = (
        spec.breeze_and_komorebi_spec_json or DEFAULT_BREEZE_KOMOREBI_REL_PATH
    )
    breeze_komorebi_path = repo_root / breeze_komorebi_rel
    breeze_komorebi_manifest: Optional[BreezeAndKomorebiManifest] = None
    if spec.breeze_and_komorebi_spec_json is not None or breeze_komorebi_path.exists():
        breeze_komorebi_manifest = compile_breeze_and_komorebi_manifest(
            breeze_komorebi_path, sample_height_u=sample_core_height_u
        )

    camera_presets_rel = spec.camera_presets_spec_json or DEFAULT_CAMERA_PRESETS_REL_PATH
    camera_presets_path = repo_root / camera_presets_rel
    extra_camera_presets_manifest: List[CameraPresetManifest] = []
    closeup_presets_manifest: List[CameraPresetManifest] = []
    camera_station_poses_manifest: List[CameraStationPoseManifest] = []
    camera_presets_lh_dict: Optional[Dict[str, Any]] = None
    if spec.camera_presets_spec_json is not None or camera_presets_path.exists():
        _, camera_presets_lh_dict = compile_camera_presets_spec(
            camera_presets_path, override_core_presets_lh=camera_presets_manifest
        )
        extra_camera_presets_manifest = [
            CameraPresetManifest(
                id=p["id"],
                key_label=p.get("key_label", ""),
                short_label=p.get("short_label", ""),
                pos_xyz=tuple(p["pos_xyz"]),
                target_xyz=tuple(p["target_xyz"]),
            )
            for p in camera_presets_lh_dict.get("extraPresets", [])
        ]
        closeup_presets_manifest = [
            CameraPresetManifest(
                id=p["id"],
                key_label=p.get("key_label", ""),
                short_label=p.get("short_label", ""),
                pos_xyz=tuple(p["pos_xyz"]),
                target_xyz=tuple(p["target_xyz"]),
            )
            for p in camera_presets_lh_dict.get("closeupPresets", [])
        ]
        camera_station_poses_manifest = [
            CameraStationPoseManifest(
                id=s["id"],
                aliases=list(s.get("aliases", [])),
                pos_xyz=tuple(s["pos_xyz"]),
                target_xyz=tuple(s["target_xyz"]),
            )
            for s in camera_presets_lh_dict.get("stationPoses", [])
        ]

    coupled_mechanics_rel = (
        spec.coupled_mechanics_spec_json or DEFAULT_COUPLED_MECHANICS_REL_PATH
    )
    coupled_mechanics_path = repo_root / coupled_mechanics_rel
    coupled_mechanics_manifest: Optional[CoupledMechanicsManifest] = None
    coupled_mechanics_lh_dict: Optional[Dict[str, Any]] = None
    if spec.coupled_mechanics_spec_json is not None or coupled_mechanics_path.exists():
        _, coupled_mechanics_lh_dict = compile_coupled_mechanics_spec(
            coupled_mechanics_path
        )
        coupled_mechanics_manifest = CoupledMechanicsManifest.model_validate(
            coupled_mechanics_lh_dict
        )

    manifest = WorldVectorsManifest(
        generated_at=datetime.now(timezone.utc).isoformat(),
        meta=meta_manifest,
        hydraulics=spec.hydraulics,
        dam_crest_polyline_xz=[
            (round(px, 2), round(-pz, 2)) for px, pz in dam_crest_rh
        ],
        dam_waterproof_polyline_xz=[
            (round(px, 2), round(-pz, 2)) for px, pz in dam_waterproof_poly_rh
        ],
        dividing_mole_polygon_xz=[
            (round(px, 2), round(-pz, 2)) for px, pz in dividing_mole_rh
        ],
        spillway=spillway_manifest,
        terraces=terraces_manifest,
        roads=roads_manifest,
        rivers=rivers_manifest,
        landmarks=landmarks_list,
        osm_buildings=osm_buildings_manifest,
        kinetic_corridors=kinetic_corridors_manifest,
        ecological_zones=ecological_zones_manifest,
        camera_presets=camera_presets_manifest,
        extra_camera_presets=extra_camera_presets_manifest,
        closeup_presets=closeup_presets_manifest,
        camera_station_poses=camera_station_poses_manifest,
        nav_graph=NavGraphManifest(nodes=nav_nodes, edges=nav_edges),
        breeze_and_komorebi=breeze_komorebi_manifest,
        coupled_mechanics=coupled_mechanics_manifest,
    )

    (bundle_dir / "world_vectors.json").write_text(
        manifest.model_dump_json(indent=2), encoding="utf-8"
    )

    detail_placements_path = repo_root / (
        spec.detail_placements_spec_json or DEFAULT_DETAIL_PLACEMENTS_REL_PATH
    )
    fields_spec_path = repo_root / (
        spec.fields_spec_json or DEFAULT_FIELDS_SPEC_REL_PATH
    )
    vivid_ponds_path = repo_root / (
        spec.vivid_ponds_spec_json or DEFAULT_VIVID_PONDS_REL_PATH
    )
    villagers_corner_path = repo_root / DEFAULT_VILLAGERS_CORNER_REL_PATH
    vfx_spec_path = repo_root / (spec.vfx_spec_json or DEFAULT_VFX_SPEC_REL_PATH)

    target_unity_res_dir = (
        unity_resources_dir
        if unity_resources_dir is not None
        else (
            (repo_root / "clients" / "unity" / "Assets" / "_FreeGuy" / "Resources")
            if out_dir is None
            else None
        )
    )
    if target_unity_res_dir is not None:
        target_unity_res_dir.mkdir(parents=True, exist_ok=True)
        if detail_placements_path.exists():
            dp_out = target_unity_res_dir / "ghibli_detail_placements.json"
            _write_json_if_changed(
                dp_out,
                json.dumps(
                    compile_detail_placements_for_unity(detail_placements_path),
                    indent=2,
                    ensure_ascii=False,
                )
                + "\n",
            )
            _ensure_text_asset_meta(dp_out)
        if fields_spec_path.exists():
            fs_out = target_unity_res_dir / "nahang_fields_spec.json"
            _write_json_if_changed(
                fs_out,
                json.dumps(
                    compile_nahang_fields_spec_for_unity(fields_spec_path),
                    indent=2,
                    ensure_ascii=False,
                )
                + "\n",
            )
            _ensure_text_asset_meta(fs_out)
        if vivid_ponds_path.exists():
            vp_out = target_unity_res_dir / "ghibli_vivid_ponds.json"
            _write_json_if_changed(
                vp_out,
                json.dumps(
                    compile_vivid_ponds_for_unity(vivid_ponds_path),
                    indent=2,
                    ensure_ascii=False,
                )
                + "\n",
            )
            _ensure_text_asset_meta(vp_out)
        if camera_presets_lh_dict is not None:
            cp_out = target_unity_res_dir / "camera_presets.json"
            _write_json_if_changed(
                cp_out,
                json.dumps(camera_presets_lh_dict, indent=2, ensure_ascii=False) + "\n",
            )
            _ensure_text_asset_meta(cp_out)
        if coupled_mechanics_lh_dict is not None:
            cm_out = target_unity_res_dir / "coupled_mechanics.json"
            _write_json_if_changed(
                cm_out,
                json.dumps(coupled_mechanics_lh_dict, indent=2, ensure_ascii=False) + "\n",
            )
            _ensure_text_asset_meta(cm_out)
        if villagers_corner_path.exists():
            vc_out = target_unity_res_dir / "ghibli_villagers_every_corner.json"
            _write_json_if_changed(
                vc_out,
                json.dumps(
                    compile_villagers_every_corner_for_unity(villagers_corner_path),
                    indent=2,
                    ensure_ascii=False,
                )
                + "\n",
            )
            _ensure_text_asset_meta(vc_out)
        if vfx_spec_path.exists():
            vfx_out = target_unity_res_dir / "ghibli_vfx_spec.json"
            _write_json_if_changed(
                vfx_out,
                json.dumps(
                    compile_vfx_spec_for_unity(vfx_spec_path),
                    indent=2,
                    ensure_ascii=False,
                )
                + "\n",
            )
            _ensure_text_asset_meta(vfx_out)

    # Single-source policy: do not copy duplicate JSONs into apps/web/public/regions/.
    # Only emit to public_regions_dir when a caller/test explicitly supplies one.
    target_public_dir = public_regions_dir
    if target_public_dir is not None:
        target_public_dir.mkdir(parents=True, exist_ok=True)
        for src_path in (
            blueprint_path,
            breeze_komorebi_path,
            detail_placements_path,
            fields_spec_path,
            vivid_ponds_path,
            villagers_corner_path,
            camera_presets_path,
            coupled_mechanics_path,
            kinetic_corridors_path,
            vfx_spec_path,
        ):
            if src_path.exists():
                dst_path = target_public_dir / src_path.name
                _write_json_if_changed(dst_path, src_path.read_text(encoding="utf-8"))

    _render_diagnostic_sheet(
        bundle_dir=bundle_dir,
        core_heights_u=core_heights_u,
        biome_png=biome_png,
        bath_flow_png=bath_flow_png,
        scatter_png=scatter_png,
        manifest=manifest,
    )
    return manifest


def _render_diagnostic_sheet(
    bundle_dir: Path,
    core_heights_u: np.ndarray,
    biome_png: np.ndarray,
    bath_flow_png: np.ndarray,
    scatter_png: np.ndarray,
    manifest: WorldVectorsManifest,
) -> None:
    """Renders a 1120x920 North-Up 4-panel visual diagnostic of the compiled Unity bundle."""
    panel_w, panel_h = 512, 400
    canvas = Image.new("RGB", (panel_w * 2 + 48, panel_h * 2 + 84), (28, 34, 42))
    draw = ImageDraw.Draw(canvas)

    # Panel 1: North-Up Hillshade + Gouache Biome + Road/Dam/Landmark Vectors
    h_flip = np.flipud(core_heights_u)  # row 0 = North (+Z)
    dz, dx = np.gradient(h_flip, 2.2)
    shade = np.clip(0.68 + (-dx * 0.62 + dz * 0.48) / np.sqrt(dx * dx + dz * dz + 1.0), 0.28, 1.22)
    shade_img = Image.fromarray(np.clip(shade * 200.0, 0, 255).astype(np.uint8), mode="L").resize(
        (panel_w, panel_h), Image.Resampling.BILINEAR
    )
    biome_rgb = Image.fromarray(biome_png[:, :, :3], mode="RGB").resize(
        (panel_w, panel_h), Image.Resampling.BILINEAR
    )
    hill_arr = np.clip(
        np.asarray(biome_rgb, dtype=np.float32)
        * (np.asarray(shade_img, dtype=np.float32)[:, :, None] / 195.0),
        0,
        255,
    ).astype(np.uint8)

    # Tint reservoir & tailrace water cleanly on hillshade preview
    bf_resized = np.asarray(
        Image.fromarray(bath_flow_png, mode="RGBA").resize(
            (panel_w, panel_h), Image.Resampling.BILINEAR
        )
    )
    water_vis = (bf_resized[:, :, 0] > 35) | (bf_resized[:, :, 1] > 35)
    hill_arr[water_vis] = np.array([38, 134, 132], dtype=np.uint8)
    p1 = Image.fromarray(hill_arr, mode="RGB")
    d1 = ImageDraw.Draw(p1)

    half_w = manifest.meta.world_width_m * 0.5
    half_d = manifest.meta.world_depth_m * 0.5

    def to_px(x_u: float, z_u: float) -> Tuple[int, int]:
        px = int(round(((x_u + half_w) / manifest.meta.world_width_m) * (panel_w - 1)))
        py = int(round(((half_d - z_u) / manifest.meta.world_depth_m) * (panel_h - 1)))
        return (px, py)

    for rd in manifest.roads:
        pts = [to_px(k.x, k.z) for k in rd.knots]
        if len(pts) >= 2:
            d1.line(pts, fill=(246, 224, 148), width=2)
    dam_pts = [to_px(x, z) for x, z in manifest.dam_crest_polyline_xz]
    if len(dam_pts) >= 2:
        d1.line(dam_pts, fill=(235, 92, 68), width=3)
    for lm in manifest.landmarks:
        lx, ly = to_px(lm.x, lm.z)
        d1.ellipse((lx - 3, ly - 3, lx + 3, ly + 3), fill=(255, 250, 240), outline=(46, 67, 101))

    # Panel 2: Bathymetry & Shoreline Flow LUT
    p2 = Image.fromarray(bath_flow_png[:, :, :3], mode="RGB").resize(
        (panel_w, panel_h), Image.Resampling.BILINEAR
    )
    # Panel 3: Gouache Ground Tint + NDVI
    p3 = biome_rgb
    # Panel 4: Foliage & Karst Scatter Density
    p4 = Image.fromarray(scatter_png[:, :, :3], mode="RGB").resize(
        (panel_w, panel_h), Image.Resampling.BILINEAR
    )

    canvas.paste(p1, (16, 36))
    canvas.paste(p2, (32 + panel_w, 36))
    canvas.paste(p3, (16, 64 + panel_h))
    canvas.paste(p4, (32 + panel_w, 64 + panel_h))

    draw.text(
        (16, 12),
        f"Unity Left-Handed (+X East, +Z North) Hillshade + Roads + 21 Landmarks [{manifest.meta.slug}]",
        fill=(238, 232, 216),
    )
    draw.text(
        (32 + panel_w, 12),
        "Bathymetry & Flow LUT (R=Reservoir 92m, G=River 42m, B=FlowX)",
        fill=(238, 232, 216),
    )
    draw.text(
        (16, 44 + panel_h),
        "Gouache Biome Albedo (Splatmap 0+1 Composite)",
        fill=(238, 232, 216),
    )
    draw.text(
        (32 + panel_w, 44 + panel_h),
        "GPU Instancing Scatter Masks (R=Broadleaf, G=Bamboo, B=MeadowGrass)",
        fill=(238, 232, 216),
    )
    canvas.save(bundle_dir / "bundle_diagnostic.png")


def main() -> None:
    parser = argparse.ArgumentParser(description="Compile GIS region spec into Unity 6 URP bundle.")
    parser.add_argument(
        "--spec",
        type=Path,
        required=True,
        help="Path to declarative region_spec.yaml (e.g. regions/na_hang/region_spec.yaml)",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=None,
        help="Optional output directory override (defaults to <spec_dir>/bundle/)",
    )
    parser.add_argument(
        "--fetch-live",
        action="store_true",
        help="Refresh EO data from AWS Copernicus COG / STAC / Overpass before compiling",
    )
    args = parser.parse_args()
    manifest = compile_region_bundle(args.spec, out_dir=args.out_dir, fetch_live=args.fetch_live)
    print(
        f"[gis_to_unity] Compiled '{manifest.meta.slug}' -> "
        f"{len(manifest.landmarks)} landmarks, {len(manifest.roads)} road splines, "
        f"{len(manifest.ecological_zones)} fauna zones, "
        f"elev=[{manifest.meta.elev_min_m:.1f}m..{manifest.meta.elev_max_m:.1f}m]"
    )


if __name__ == "__main__":
    main()

# >>> fast-anything: tools.gis_to_unity.compile_region.compute_signed_distance_grid >>>
# Uses the verified Rust port. FAST_ANYTHING_DISABLE=1 runs the Python above instead.
def _fast_anything_load():
    import os
    import sys

    if os.environ.get("FAST_ANYTHING_DISABLE"):
        return None
    repo_root = Path(__file__).resolve().parents[3]
    candidates = [
        os.environ.get("FREEGUY_NATIVE_LIB_DIR", ""),
        str(repo_root / "crates" / "lib"),
        str(repo_root / ".fast" / "lib"),
    ]
    for lib in candidates:
        if lib and os.path.isdir(lib) and lib not in sys.path:
            sys.path.append(lib)
    try:
        from fa_tools_gis_to_unity_compile_region_compute_signed_distance_grid import (
            compute_signed_distance_grid,
        )
    except ImportError:
        return None
    return compute_signed_distance_grid


compute_signed_distance_grid = _fast_anything_load() or compute_signed_distance_grid
del _fast_anything_load
# <<< fast-anything: tools.gis_to_unity.compile_region.compute_signed_distance_grid <<<
