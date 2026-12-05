"""Unit tests for `tools/gis_to_unity` (Projection, Schema & Na Hang Bundle)."""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image
import yaml

from tools.gis_to_unity.projection import (
    GeoProjector,
    WarpAxisConfig,
    three_rh_to_unity_lh_xz,
    three_rh_yaw_to_unity_lh_yaw,
)
from tools.gis_to_unity.region_schema import RegionSpecYaml, WorldVectorsManifest

REPO_ROOT = Path(__file__).resolve().parents[4]
NA_HANG_SPEC = REPO_ROOT / "packages" / "regions" / "na_hang" / "region_spec.yaml"
NA_HANG_BUNDLE = REPO_ROOT / "packages" / "regions" / "na_hang" / "bundle"


def _make_na_hang_projector() -> GeoProjector:
    spec = RegionSpecYaml.model_validate(
        yaml.safe_load(NA_HANG_SPEC.read_text(encoding="utf-8"))
    )
    return GeoProjector(
        center_lat=spec.center_lat,
        center_lon=spec.center_lon,
        world_width_m=spec.world_width_m,
        world_depth_m=spec.world_depth_m,
        mode=spec.projection_mode,
        warp_x=WarpAxisConfig(**spec.warp_x.model_dump()),
        warp_z=WarpAxisConfig(**spec.warp_z.model_dump()),
    )


def test_wgs84_unity_xz_and_reverie_tile_roundtrips() -> None:
    proj = _make_na_hang_projector()

    for rx, rz_north in [
        (0.0, 0.0),
        (-345.0, 348.0),
        (575.0, -304.0),
        (-992.3, -620.9),
        (925.0, 20.0),
    ]:
        lat, lon = proj.real_meters_to_wgs84(rx, rz_north)
        ux, uz = proj.wgs84_to_unity_xz(lat, lon)
        lat2, lon2 = proj.unity_xz_to_wgs84(ux, uz)
        rx2, rz2 = proj.wgs84_to_real_meters(lat2, lon2)
        assert abs(rx - rx2) < 1e-4
        assert abs(rz_north - rz2) < 1e-4

    # Verify North (+560m) maps to Reverie tile_y == 0 and South (-560m) maps to tile_y == 99
    assert proj.unity_xz_to_reverie_tile(-720.0, 560.0) == (0, 0)
    assert proj.unity_xz_to_reverie_tile(720.0, -560.0) == (139, 99)

    cx, cz = proj.reverie_tile_to_unity_xz(70, 50)
    tx, ty = proj.unity_xz_to_reverie_tile(cx, cz)
    assert (tx, ty) == (70, 50)


def test_three_rh_to_unity_lh_mirror_algebra() -> None:
    proj = _make_na_hang_projector()
    warp_z_rh = WarpAxisConfig(
        rc=-proj.warp_z.rc,
        s_inner=proj.warp_z.s_inner,
        s_outer=proj.warp_z.s_outer,
        knee_m=proj.warp_z.knee_m,
        offset_m=-proj.warp_z.offset_m,
    )
    for rz_north in [-800.0, -320.0, -35.0, 0.0, 35.0, 410.0, 900.0]:
        z_u = proj.warp_z.warp(rz_north)
        z_rh = warp_z_rh.warp(-rz_north)
        assert abs(z_u - (-z_rh)) < 1e-9

    assert three_rh_to_unity_lh_xz(125.5, -340.25) == (125.5, 340.25)
    # Three.js yaw 0 (+Z = South) -> Unity yaw pi (South)
    assert abs(abs(three_rh_yaw_to_unity_lh_yaw(0.0)) - math.pi) < 1e-9
    # Three.js yaw +pi/2 (+X = East) -> Unity yaw +pi/2 (+X = East)
    assert abs(three_rh_yaw_to_unity_lh_yaw(math.pi * 0.5) - math.pi * 0.5) < 1e-9
    # Three.js yaw pi (-Z = North) -> Unity yaw 0 (+Z = North)
    assert abs(three_rh_yaw_to_unity_lh_yaw(math.pi)) < 1e-9


def test_compiled_na_hang_bundle_integrity_and_hydraulics() -> None:
    core_raw = NA_HANG_BUNDLE / "terrain_core.raw"
    skirt_raw = NA_HANG_BUNDLE / "terrain_skirt.raw"
    vectors_json = NA_HANG_BUNDLE / "world_vectors.json"

    assert core_raw.exists() and core_raw.stat().st_size == 513 * 513 * 2
    assert skirt_raw.exists() and skirt_raw.stat().st_size == 257 * 257 * 2
    assert vectors_json.exists()

    manifest = WorldVectorsManifest.model_validate_json(
        vectors_json.read_text(encoding="utf-8")
    )
    assert manifest.meta.coordinate_system == "unity_left_handed_y_up"
    assert len(manifest.landmarks) == 21
    assert len(manifest.roads) == 5
    assert len(manifest.ecological_zones) == 10
    assert len(manifest.camera_presets) == 6
    assert len(manifest.kinetic_corridors) == 4

    # Strict hydraulic monotonicity: 96.5 > 92.0 > 89.5 > chute stations > 42.0
    hyd = manifest.hydraulics
    assert hyd.dam_crest_y > hyd.reservoir_water_y > hyd.spillway_weir_y > hyd.tailrace_water_y
    st_ys = [st.y for st in manifest.spillway.stations]
    assert abs(st_ys[0] - hyd.spillway_weir_y) < 1e-2
    assert abs(st_ys[-1] - hyd.tailrace_water_y) < 1e-2
    for idx in range(len(st_ys) - 1):
        assert st_ys[idx] > st_ys[idx + 1]

    # Splatmap 8-channel partition-of-unity check (sum == 255 everywhere)
    sp0 = np.asarray(Image.open(NA_HANG_BUNDLE / "splatmap_0.png"), dtype=np.int32)
    sp1 = np.asarray(Image.open(NA_HANG_BUNDLE / "splatmap_1.png"), dtype=np.int32)
    assert sp0.shape == (512, 512, 4)
    assert sp1.shape == (512, 512, 4)
    totals = np.sum(sp0, axis=2) + np.sum(sp1, axis=2)
    assert np.all(totals == 255)

    # Decode core heightmap & verify flat cross-slope along terrestrial QL279 roadbed
    core_u16 = np.frombuffer(core_raw.read_bytes(), dtype="<u2").reshape((513, 513))
    heights_m = (
        manifest.meta.elev_min_m
        + (core_u16.astype(np.float64) / 65535.0) * manifest.meta.elev_span_m
    )

    def sample_h(x_u: float, z_u: float) -> float:
        u = ((x_u + 720.0) / 1440.0) * 512.0
        v = ((z_u + 560.0) / 1120.0) * 512.0
        i = max(0, min(511, int(math.floor(u))))
        j = max(0, min(511, int(math.floor(v))))
        fu, fv = u - i, v - j
        h0 = heights_m[j, i] * (1.0 - fu) + heights_m[j, i + 1] * fu
        h1 = heights_m[j + 1, i] * (1.0 - fu) + heights_m[j + 1, i + 1] * fu
        return float(h0 * (1.0 - fv) + h1 * fv)

    ql = manifest.roads[0]
    checked = 0
    for k_idx in range(4, len(ql.knots) - 4, 3):
        kn = ql.knots[k_idx]
        kn_prev = ql.knots[k_idx - 1]
        kn_next = ql.knots[k_idx + 1]
        if kn.on_deck or kn_next.on_deck:
            continue
        dx = kn_next.x - kn.x
        dz = kn_next.z - kn.z
        ln = math.hypot(dx, dz)
        dx0 = kn.x - kn_prev.x
        dz0 = kn.z - kn_prev.z
        ln0 = math.hypot(dx0, dz0)
        if ln < 1e-3 or ln0 < 1e-3:
            continue
        # Skip sharp switchback vertices where decimated 30m chord cuts inside the curve
        cos_turn = (dx * dx0 + dz * dz0) / (ln * ln0)
        if cos_turn < 0.92:
            continue
        mx = 0.5 * (kn.x + kn_next.x)
        mz = 0.5 * (kn.z + kn_next.z)
        nx, nz = -dz / ln, dx / ln
        hl = sample_h(mx + nx * 2.5, mz + nz * 2.5)
        hr = sample_h(mx - nx * 2.5, mz - nz * 2.5)
        assert abs(hl - hr) < 0.35
        checked += 1
    assert checked >= 5


def test_skirt_zero_dem_clamping_waterfront_anchors_and_dry_quarry() -> None:
    import json

    blueprint = json.loads(
        (REPO_ROOT / "packages" / "regions" / "na_hang" / "nahang_blueprint.json").read_text(
            encoding="utf-8"
        )
    )
    manifest = WorldVectorsManifest.model_validate_json(
        (NA_HANG_BUNDLE / "world_vectors.json").read_text(encoding="utf-8")
    )
    proj = _make_na_hang_projector()

    core_u16 = np.frombuffer(
        (NA_HANG_BUNDLE / "terrain_core.raw").read_bytes(), dtype="<u2"
    ).reshape((513, 513))
    skirt_u16 = np.frombuffer(
        (NA_HANG_BUNDLE / "terrain_skirt.raw").read_bytes(), dtype="<u2"
    ).reshape((257, 257))
    assert int(np.sum((core_u16 == 0) | (core_u16 == 65535))) == 0
    assert int(np.sum((skirt_u16 == 0) | (skirt_u16 == 65535))) == 0

    # 100% of terrain_skirt.raw vertices must unproject inside real dem_skirt extent (0% flat clamping)
    sk_real_half_w = float(blueprint["meta"]["skirt_width_m"]) * 0.5
    sk_real_half_d = float(blueprint["meta"]["skirt_depth_m"]) * 0.5
    sw = manifest.meta.skirt_world_width_m
    sd = manifest.meta.skirt_world_depth_m
    assert abs(proj.warp_x.unwarp(-sw * 0.5)) <= sk_real_half_w
    assert abs(proj.warp_x.unwarp(sw * 0.5)) <= sk_real_half_w
    assert abs(proj.warp_z.unwarp(-sd * 0.5)) <= sk_real_half_d
    assert abs(proj.warp_z.unwarp(sd * 0.5)) <= sk_real_half_d

    # Waterfront reservoir anchors sit on real open water (h < 90m, bathy depth > 2.0m)
    heights_m = (
        manifest.meta.elev_min_m
        + (core_u16.astype(np.float64) / 65535.0) * manifest.meta.elev_span_m
    )
    bathy = np.asarray(Image.open(NA_HANG_BUNDLE / "bathymetry_flow.png"), dtype=np.float64) / 255.0
    lm_by_id = {lm.id: lm for lm in manifest.landmarks}
    for lid in ("hao_nam_pier", "lang_chai_floating_village", "be_ca_fish_cages"):
        lm = lm_by_id[lid]
        u = ((lm.x + 720.0) / 1440.0) * 512.0
        v = ((lm.z + 560.0) / 1120.0) * 512.0
        i, j = max(0, min(511, int(u))), max(0, min(511, int(v)))
        fu, fv = u - i, v - j
        terr_h = float(
            (heights_m[j, i] * (1.0 - fu) + heights_m[j, i + 1] * fu) * (1.0 - fv)
            + (heights_m[j + 1, i] * (1.0 - fu) + heights_m[j + 1, i + 1] * fu) * fv
        )
        assert terr_h < 90.0, f"{lid} buried on dry terrain: terr_h={terr_h:.2f}m"
        col = max(0, min(511, int(((lm.x + 720.0) / 1440.0) * 512.0)))
        row = max(0, min(511, int((1.0 - (lm.z + 560.0) / 1120.0) * 512.0)))
        res_depth = float(bathy[row, col, 0]) * 30.0 - 4.0
        assert res_depth > 2.0, f"{lid} not on open reservoir water: depth={res_depth:.2f}m"

    # Dry quarry depression behind CFRD dam must never flood as tailrace water
    for z_u in range(-180, -94, 4):
        for x_u in range(50, 111, 4):
            col = max(0, min(511, int(((x_u + 720.0) / 1440.0) * 512.0)))
            row = max(0, min(511, int((1.0 - (z_u + 560.0) / 1120.0) * 512.0)))
            tail_depth = float(bathy[row, col, 1]) * 30.0 - 4.0
            assert tail_depth <= 0.1, f"Phantom tailrace puddle at ({x_u}, {z_u}): depth={tail_depth:.2f}m"
