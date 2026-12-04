"""Open-dataset regression tests for Tuyên Quang Dam forebay, plunge pool, dividing mole & NW hillside.

Verifies compiled Unity 6 GIS bundle (`terrain_core.raw`, `bathymetry_flow.png`, `splatmap_0.png`,
`splatmap_1.png`, `scatter_density.png`, `world_vectors.json`) and Unity C# synthesizer contracts against
Copernicus GLO-30 DEM + Sentinel-2 NDWI/NDVI + ESA WorldCover + OSM (`nahang_blueprint.json`):

  1. Wide-open 42.0m spillway plunge basin (`elev <= 39.5m` and positive `bathymetry_flow` river depth
     across `15m..140m` downstream of `chute_end_xz` — zero `67m–89m` cliff wall blocking discharge).
  2. Zero `65m` & `62m` "camel-hump" cones between the Spillway SE wall, Dividing Mole root, and
     Powerhouse West flank (`elev <= 52.0m` across `z_u in [-10..+55], x in [-155..-55]`, while keeping
     the Powerhouse tailrace channel cleanly carved `<= 39.0m`).
  3. Natural Copernicus DEM forested green mountain flank NW of the plunge pool
     (`Meadow + Forest > 0.60`, `Riprap < 0.20`, and active broadleaf tree scatter across terrestrial
     samples in `x in [-380..-250], z_u in [-40..+120]`).
  4. Unity C# `NaHangLandmarkSynthesizer.cs` & `HydroAndCivilDetailSynthesizer.cs` contracts for the
     compact NW gravity abutment wing (`y >= 68.5m`), concrete plunge training walls, and seamless
     Dividing Mole revetment spine.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Tuple

import numpy as np
from PIL import Image
import pytest

import yaml

from tools.gis_to_unity.compile_region import compile_region_bundle
from tools.gis_to_unity.region_schema import RegionSpecYaml, WorldVectorsManifest

REPO_ROOT = Path(__file__).resolve().parents[4]
NA_HANG_SPEC = REPO_ROOT / "packages" / "regions" / "na_hang" / "region_spec.yaml"
NA_HANG_BUNDLE = REPO_ROOT / "packages" / "regions" / "na_hang" / "bundle"
LANDMARK_SYNTH_CS = (
    REPO_ROOT
    / "clients"
    / "unity"
    / "Assets"
    / "_FreeGuy"
    / "Runtime"
    / "World"
    / "NaHangLandmarkSynthesizer.cs"
)
HYDRO_DETAIL_CS = (
    REPO_ROOT
    / "clients"
    / "unity"
    / "Assets"
    / "_FreeGuy"
    / "Runtime"
    / "World"
    / "HydroAndCivilDetailSynthesizer.cs"
)


@pytest.fixture(scope="module")
def compiled_bundle() -> Tuple[
    WorldVectorsManifest, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray
]:
    if not (NA_HANG_BUNDLE / "terrain_core.raw").exists() or not (
        NA_HANG_BUNDLE / "world_vectors.json"
    ).exists():
        compile_region_bundle(NA_HANG_SPEC, out_dir=NA_HANG_BUNDLE)

    manifest = WorldVectorsManifest.model_validate_json(
        (NA_HANG_BUNDLE / "world_vectors.json").read_text(encoding="utf-8")
    )
    core_u16 = np.frombuffer(
        (NA_HANG_BUNDLE / "terrain_core.raw").read_bytes(), dtype="<u2"
    ).reshape((513, 513))
    heights_m = (
        manifest.meta.elev_min_m
        + (core_u16.astype(np.float64) / 65535.0) * manifest.meta.elev_span_m
    )
    splat_0 = (
        np.asarray(Image.open(NA_HANG_BUNDLE / "splatmap_0.png"), dtype=np.float64)
        / 255.0
    )
    splat_1 = (
        np.asarray(Image.open(NA_HANG_BUNDLE / "splatmap_1.png"), dtype=np.float64)
        / 255.0
    )
    bath_flow = (
        np.asarray(Image.open(NA_HANG_BUNDLE / "bathymetry_flow.png"), dtype=np.float64)
        / 255.0
    )
    scatter = np.asarray(
        Image.open(NA_HANG_BUNDLE / "scatter_density.png"), dtype=np.int32
    )
    return (manifest, heights_m, splat_0, splat_1, bath_flow, scatter)


def _sample_height_bilinear(
    heights_m: np.ndarray, world_w: float, world_d: float, x_u: float, z_u: float
) -> float:
    u = ((x_u + world_w * 0.5) / world_w) * 512.0
    v = ((z_u + world_d * 0.5) / world_d) * 512.0
    i = max(0, min(511, int(math.floor(u))))
    j = max(0, min(511, int(math.floor(v))))
    fu = max(0.0, min(1.0, u - i))
    fv = max(0.0, min(1.0, v - j))
    h0 = heights_m[j, i] * (1.0 - fu) + heights_m[j, i + 1] * fu
    h1 = heights_m[j + 1, i] * (1.0 - fu) + heights_m[j + 1, i + 1] * fu
    return float(h0 * (1.0 - fv) + h1 * fv)


def _tex_rc(world_w: float, world_d: float, x_u: float, z_u: float) -> Tuple[int, int]:
    col = max(0, min(511, int(((x_u + world_w * 0.5) / world_w) * 512.0)))
    row = max(0, min(511, int((1.0 - (z_u + world_d * 0.5) / world_d) * 512.0)))
    return (row, col)


def test_spillway_plunge_basin_wide_open_no_cliff_wall(compiled_bundle) -> None:
    manifest, heights_m, _, _, bath_flow, _ = compiled_bundle
    world_w = manifest.meta.world_width_m
    world_d = manifest.meta.world_depth_m

    cx, cz = manifest.spillway.chute_end_xz
    fx, fz = manifest.spillway.flow_dir_xz
    wx, wz = manifest.spillway.weir_axis_dir_xz

    checked = 0
    for d_down in range(15, 141, 5):
        for lat in range(-22, 23, 4):
            px = cx + fx * d_down - wx * lat
            pz = cz + fz * d_down - wz * lat
            elev = _sample_height_bilinear(heights_m, world_w, world_d, px, pz)
            assert elev <= 39.5, (
                f"Spillway plunge pool blocked at d={d_down}m, lat={lat}m "
                f"({px:.1f}, {pz:.1f}): elev={elev:.2f}m > 39.5m"
            )

            r, c = _tex_rc(world_w, world_d, px, pz)
            signed_river_depth = float(bath_flow[r, c, 1]) * 30.0 - 4.0
            assert signed_river_depth > 2.0, (
                f"Expected open 42m plunge water in bathymetry_flow.png at "
                f"({px:.1f}, {pz:.1f}), got signed depth {signed_river_depth:.2f}m"
            )
            checked += 1

    assert checked >= 250


def test_dividing_mole_and_powerhouse_saddle_zero_camel_humps(compiled_bundle) -> None:
    manifest, heights_m, _, _, _, _ = compiled_bundle
    world_w = manifest.meta.world_width_m
    world_d = manifest.meta.world_depth_m
    tailrace_y = manifest.hydraulics.tailrace_water_y

    checked_saddle = 0
    for z_u in range(-10, 56, 5):
        for x_u in range(-155, -54, 5):
            elev = _sample_height_bilinear(heights_m, world_w, world_d, float(x_u), float(z_u))
            assert elev <= 52.0, (
                f"Camel-hump cone remained at ({x_u}, {z_u}): elev={elev:.2f}m > 52.0m"
            )
            if elev > tailrace_y + 0.5:
                checked_saddle += 1

    assert checked_saddle >= 60

    # Verify Dividing Mole root forms a continuous dry civil crown (46.5m..49.5m)
    for x_mole, z_mole in [(-115.0, 40.0), (-115.0, 25.0), (-115.0, 10.0), (-115.0, -10.0)]:
        mole_h = _sample_height_bilinear(heights_m, world_w, world_d, x_mole, z_mole)
        assert 46.5 <= mole_h <= 49.5, (
            f"Dividing Mole crown out of expected [46.5..49.5]m range at "
            f"({x_mole}, {z_mole}): {mole_h:.2f}m"
        )

    # Verify Powerhouse tailrace channel stays cleanly carved below 42.0m water
    for x_tr, z_tr in [(-65.0, 10.0), (-60.0, 0.0), (-60.0, -10.0)]:
        tr_h = _sample_height_bilinear(heights_m, world_w, world_d, x_tr, z_tr)
        assert tr_h <= 39.0, (
            f"Powerhouse tailrace channel was over-filled at ({x_tr}, {z_tr}): {tr_h:.2f}m"
        )


def test_nw_copernicus_dem_hillside_forested_green_biome(compiled_bundle) -> None:
    manifest, heights_m, splat_0, splat_1, _, scatter = compiled_bundle
    world_w = manifest.meta.world_width_m
    world_d = manifest.meta.world_depth_m
    tailrace_y = manifest.hydraulics.tailrace_water_y

    dry_samples = 0
    tree_populated = 0
    for z_u in range(-40, 121, 10):
        for x_u in range(-380, -249, 10):
            elev = _sample_height_bilinear(heights_m, world_w, world_d, float(x_u), float(z_u))
            r, c = _tex_rc(world_w, world_d, float(x_u), float(z_u))
            riprap = float(splat_1[r, c, 2])
            assert riprap < 0.20, (
                f"Fake bare grey CFRD riprap leaked onto NW hillside at ({x_u}, {z_u}): "
                f"Riprap={riprap:.3f} >= 0.20"
            )

            # Exclude submerged plunge-pool water/shoreline silt margin (elev <= 44.5m)
            if elev <= tailrace_y + 2.5:
                continue

            meadow_plus_forest = float(splat_0[r, c, 0] + splat_0[r, c, 1])
            assert meadow_plus_forest > 0.60, (
                f"NW Copernicus DEM hillside lacks green forest/meadow cover at ({x_u}, {z_u}) "
                f"(elev={elev:.1f}m): Meadow+Forest={meadow_plus_forest:.3f} <= 0.60"
            )
            if int(scatter[r, c, 0]) > 25:
                tree_populated += 1
            dry_samples += 1

    assert dry_samples >= 150
    assert tree_populated >= int(dry_samples * 0.70)


def test_unity_csharp_nw_wing_mole_and_training_walls_contracts() -> None:
    cs_landmark = LANDMARK_SYNTH_CS.read_text(encoding="utf-8")
    cs_hydro = HYDRO_DETAIL_CS.read_text(encoding="utf-8")

    assert "AppendNwGravityAbutmentWing" in cs_landmark
    assert "wingBottomY = 68.5f" in cs_landmark
    assert "(c.x < -115f)" not in cs_landmark
    assert "AppendPlungePoolTrainingWalls" in cs_landmark
    assert "BuildDividingMoleMesh" in cs_landmark
    assert "DefaultPlungePlumeOrigin = new Vector3(-186.5f, 43.2f, 20.5f)" in cs_hydro

    region_spec = RegionSpecYaml.model_validate(
        yaml.safe_load(NA_HANG_SPEC.read_text(encoding="utf-8"))
    )
    assert region_spec.cached_blueprint_json == "packages/regions/na_hang/nahang_blueprint.json"
    assert (REPO_ROOT / region_spec.cached_blueprint_json).exists()
