"""Cross-engine reuse tests for Studio Ghibli Breeze & Komorebi single-source spec.

Verifies:
  1. `frontend/src/world3d_nahang/data/ghibli_breeze_and_komorebi.json` schema, harmonic constants,
     and *The Wind Rises* (`meadow_grass_wind_rises_ref.jpg`) `meadowPalette`, `bladeProfile`,
     and `wildflowerDrifts` parameters.
  2. `tools/gis_to_unity/compile_region.py` embeds `breeze_and_komorebi` into `world_vectors.json`
     with exact right-to-left-handed coordinate flip (`z_unity == -z_three`) for `windField.defaultDirXZ`,
     every `meadowClearings` zone, and every `komorebiGroves` zone, plus full `meadowPalette`,
     `bladeProfile`, and `wildflowerDrifts` parity.
  3. Cross-engine traveling wind gust parity between Three.js RH and Unity 6 LH, WebGL2 pure GLSL
     `sin(` check on `GhibliBreezeKomorebiSpec.ts`, and C# `JsonUtility` field contract.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import yaml

from tools.gis_to_unity.compile_region import (
    compile_breeze_and_komorebi_manifest,
    compile_region_bundle,
)
from tools.gis_to_unity.region_schema import (
    BreezeAndKomorebiManifest,
    RegionSpecYaml,
    WorldVectorsManifest,
)

REPO_ROOT = Path(__file__).resolve().parents[3]
NA_HANG_SPEC = REPO_ROOT / "regions" / "na_hang" / "region_spec.yaml"
SHARED_BREEZE_KOMOREBI_JSON = (
    REPO_ROOT
    / "frontend"
    / "src"
    / "world3d_nahang"
    / "data"
    / "ghibli_breeze_and_komorebi.json"
)
TS_SHARED_SPEC_MODULE = (
    REPO_ROOT
    / "frontend"
    / "src"
    / "world3d_nahang"
    / "GhibliBreezeKomorebiSpec.ts"
)
CSHARP_MANIFEST_MODELS = (
    REPO_ROOT
    / "unity_client"
    / "Assets"
    / "_FreeGuy"
    / "Runtime"
    / "World"
    / "WorldManifestModels.cs"
)


def test_canonical_json_schema_and_wind_rises_parameters() -> None:
    assert SHARED_BREEZE_KOMOREBI_JSON.exists()

    region_spec = RegionSpecYaml.model_validate(
        yaml.safe_load(NA_HANG_SPEC.read_text(encoding="utf-8"))
    )
    assert (
        region_spec.breeze_and_komorebi_spec_json
        == "frontend/src/world3d_nahang/data/ghibli_breeze_and_komorebi.json"
    )

    spec = BreezeAndKomorebiManifest.model_validate_json(
        SHARED_BREEZE_KOMOREBI_JSON.read_text(encoding="utf-8")
    )
    assert spec.coordinateSystem == "three_right_handed_y_up"
    assert spec.referenceWorldWidthM == 1440.0
    assert spec.referenceWorldDepthM == 1120.0

    wf = spec.windField
    assert wf.warpSpatialFreq == 0.026
    assert wf.warpTimeFreq == 0.42
    assert wf.warpAmp == 1.35
    assert wf.primarySpatialFreq == 0.038
    assert wf.primaryTimeFreq == 1.65
    assert wf.secondarySpatialFreq == 0.089
    assert wf.secondaryTimeFreq == 2.75
    assert wf.secondaryCrossFreq == 0.034
    assert wf.microSpatialFreq == 0.22
    assert wf.microTimeFreq == 4.4
    assert wf.microCrossFreq == 0.17
    assert wf.defaultDirXZ == (0.82, 0.57)
    assert wf.clearWindStrength == 0.46
    assert wf.sunnyBreezeWindStrength == 0.68
    assert wf.gustCrestSheenHex == "#ace05e"
    assert wf.gustCrestSheenStrength == 0.34
    assert wf.steadyPrevailingLeanM == 0.28
    assert wf.grassQuadraticBendM == 0.46
    assert wf.grassForeshortenRatio == 0.24

    # Round 2 *The Wind Rises* meadow palette
    mp = spec.meadowPalette
    assert mp.rootViridianHex == "#356f30"
    assert mp.troughEmeraldHex == "#448537"
    assert mp.midMeadowHex == "#5ea43d"
    assert mp.lushMeadowHex == "#72b844"
    assert mp.gustCrestSheenHex == "#ace05e"
    assert mp.rimTipHex == "#c6eb75"

    # Round 2 *The Wind Rises* slender 15-blade grass profile
    bp = spec.bladeProfile
    assert bp.highMaxGrassTufts == 52000
    assert bp.bladesPerTuft == 15
    assert bp.bladeBaseWidthM == 0.030
    assert bp.bladeHeightMinM == 0.52
    assert bp.bladeHeightMaxM == 0.92
    assert bp.steadyPrevailingLeanM == 0.28
    assert bp.grassQuadraticBendM == 0.46
    assert bp.normalTransferUpBlend == 0.86

    # Round 2 *The Wind Rises* + Howl/Kiki/Totoro wind-combed FBM wildflower swaths
    wd = spec.wildflowerDrifts
    assert wd.driftFreqXZ == (0.055, 0.11)
    assert wd.crestWhiteHex == "#f8faf0"
    assert wd.salmonRoseHex == "#f29b8e"
    assert wd.salmonCosmosHex == "#f2889b"
    assert wd.coralPeachHex == "#eb867a"
    assert wd.buttercupHex == "#f5cc54"
    assert wd.scarletPoppyHex == "#e64536"
    assert wd.violetLupineHex == "#8974c9"
    assert wd.daylilyOrangeHex == "#f08a2b"
    assert wd.whiteTipHeightScale == 1.15
    assert wf.cloudShadowStrength == 0.28

    ms = spec.meadowScatter
    assert ms.highMaxGrassTufts == 52000
    assert ms.balancedScale == 0.65
    assert ms.fastScale == 0.32
    assert ms.wildflowerPigmentsHex == ["#f8faf0", "#f29b8e", "#eb867a", "#f5cc54"]
    assert len(ms.meadowClearings) >= 6
    for zone in ms.meadowClearings:
        assert 0.0 < zone.innerRadiusM < zone.outerRadiusM
        assert 0.4 <= zone.grassDensity <= 1.6

    km = spec.komorebi
    assert km.maxShaftsHigh == 136
    assert km.fastScale == 0.32
    assert km.pollenMoteCount == 260
    assert km.fresnelPower == 1.65
    assert km.leafShutterScrollSpeed == 0.48
    assert km.groundDappleScale == 0.14
    assert km.tyndallMistBoost == 0.42
    assert km.rainSuppressionScale == 1.25
    assert km.nearFadeStartM == 1.35
    assert km.nearFadeEndM == 5.5
    assert km.dayColorHex == "#fff6cf"
    assert km.dayTipHex == "#d8eb8a"
    assert km.goldenSunsetColorHex == "#ffd089"
    assert km.goldenSunsetTipHex == "#ffb35c"
    assert km.dawnColorHex == "#ffd8a8"

    expected_grove_ids = {
        "tay_watermill_gorge",
        "la_ca_quan_banyan",
        "na_tong_stilt_village",
        "cay_neu_meadow_margin",
        "tay_foothill_terraces",
        "chuong_trong_dao_sacred_grove",
        "hao_nam_cove_slope",
    }
    actual_grove_ids = {g.id for g in km.komorebiGroves}
    assert expected_grove_ids.issubset(actual_grove_ids)


def test_three_rh_to_unity_lh_traveling_gust_wave_parity() -> None:
    three_spec = BreezeAndKomorebiManifest.model_validate_json(
        SHARED_BREEZE_KOMOREBI_JSON.read_text(encoding="utf-8")
    )
    unity_spec = compile_breeze_and_komorebi_manifest(SHARED_BREEZE_KOMOREBI_JSON)

    wf = three_spec.windField
    dx_t, dz_t = wf.defaultDirXZ
    dx_u, dz_u = unity_spec.windField.defaultDirXZ
    assert dx_u == dx_t
    assert dz_u == -dz_t

    def eval_three_rh(x: float, z_rh: float, t: float, s: float) -> float:
        ln = math.hypot(dx_t, dz_t)
        nx, nz = dx_t / ln, dz_t / ln
        along = x * nx + z_rh * nz
        across = -x * nz + z_rh * nx
        warp = math.sin(across * wf.warpSpatialFreq + t * wf.warpTimeFreq) * wf.warpAmp
        p = math.sin(along * wf.primarySpatialFreq - t * wf.primaryTimeFreq + warp)
        sec = math.sin(
            along * wf.secondarySpatialFreq
            - t * wf.secondaryTimeFreq
            + across * wf.secondaryCrossFreq
        )
        mic = math.sin(
            along * wf.microSpatialFreq
            - t * wf.microTimeFreq
            + across * wf.microCrossFreq
        )
        env = max(0.0, min(1.0, 0.5 + 0.5 * (p * wf.primaryWeight + sec * wf.secondaryWeight)))
        swell = env * env * (3.0 - 2.0 * env)
        return (
            wf.baseGustFloor
            + wf.gustSwellGain * swell
            + wf.microFlutterGain * mic * swell
        ) * max(wf.minWindStrength, s)

    def eval_unity_lh(x: float, z_lh: float, t: float, s: float) -> float:
        ln = math.hypot(dx_u, dz_u)
        nx, nz = dx_u / ln, dz_u / ln
        along = x * nx + z_lh * nz
        across = x * nz - z_lh * nx
        warp = math.sin(across * wf.warpSpatialFreq + t * wf.warpTimeFreq) * wf.warpAmp
        p = math.sin(along * wf.primarySpatialFreq - t * wf.primaryTimeFreq + warp)
        sec = math.sin(
            along * wf.secondarySpatialFreq
            - t * wf.secondaryTimeFreq
            + across * wf.secondaryCrossFreq
        )
        mic = math.sin(
            along * wf.microSpatialFreq
            - t * wf.microTimeFreq
            + across * wf.microCrossFreq
        )
        env = max(0.0, min(1.0, 0.5 + 0.5 * (p * wf.primaryWeight + sec * wf.secondaryWeight)))
        swell = env * env * (3.0 - 2.0 * env)
        return (
            wf.baseGustFloor
            + wf.gustSwellGain * swell
            + wf.microFlutterGain * mic * swell
        ) * max(wf.minWindStrength, s)

    for x_three, z_three, t_sec in [
        (-596.0, 256.0, 0.0),
        (-546.0, 398.0, 1.35),
        (-646.0, 218.0, 3.70),
        (418.0, -252.0, 7.25),
    ]:
        g_three = eval_three_rh(x_three, z_three, t_sec, wf.sunnyBreezeWindStrength)
        g_unity = eval_unity_lh(x_three, -z_three, t_sec, wf.sunnyBreezeWindStrength)
        assert abs(g_three - g_unity) < 1e-12


def test_compile_region_embeds_breeze_and_komorebi_with_exact_z_flip(
    tmp_path: Path,
) -> None:
    three_spec = BreezeAndKomorebiManifest.model_validate_json(
        SHARED_BREEZE_KOMOREBI_JSON.read_text(encoding="utf-8")
    )

    compiled_manifest = compile_region_bundle(NA_HANG_SPEC, out_dir=tmp_path)
    out_vectors_path = tmp_path / "world_vectors.json"
    assert out_vectors_path.exists()

    raw_json = json.loads(out_vectors_path.read_text(encoding="utf-8"))
    assert "breeze_and_komorebi" in raw_json and raw_json["breeze_and_komorebi"] is not None

    reloaded = WorldVectorsManifest.model_validate_json(
        out_vectors_path.read_text(encoding="utf-8")
    )
    assert compiled_manifest.breeze_and_komorebi is not None
    assert reloaded.breeze_and_komorebi is not None

    bk = reloaded.breeze_and_komorebi
    assert bk.coordinateSystem == "unity_left_handed_y_up"
    assert bk.windField.defaultDirXZ[0] == three_spec.windField.defaultDirXZ[0]
    assert bk.windField.defaultDirXZ[1] == -three_spec.windField.defaultDirXZ[1]
    assert bk.windField.defaultDirX == three_spec.windField.defaultDirXZ[0]
    assert bk.windField.defaultDirZ == -three_spec.windField.defaultDirXZ[1]
    assert bk.meadowPalette.model_dump() == three_spec.meadowPalette.model_dump()
    assert bk.bladeProfile.model_dump() == three_spec.bladeProfile.model_dump()
    assert bk.wildflowerDrifts.driftFreqXZ == (0.055, 0.11)
    assert bk.wildflowerDrifts.driftFreqX == 0.055
    assert bk.wildflowerDrifts.driftFreqZ == 0.11
    assert bk.wildflowerDrifts.whiteTipHeightScale == 1.15

    # Exact right-to-left-handed coordinate flip (z_unity == -z_three) for every meadowClearings zone
    assert len(bk.meadowScatter.meadowClearings) == len(
        three_spec.meadowScatter.meadowClearings
    )
    for src_zone, u_zone in zip(
        three_spec.meadowScatter.meadowClearings,
        bk.meadowScatter.meadowClearings,
    ):
        assert u_zone.id == src_zone.id
        assert u_zone.center[0] == src_zone.center[0]
        assert u_zone.center[1] == -src_zone.center[1]
        assert u_zone.centerX == src_zone.center[0]
        assert u_zone.centerZ == -src_zone.center[1]
        assert u_zone.innerRadiusM == src_zone.innerRadiusM
        assert u_zone.outerRadiusM == src_zone.outerRadiusM
        assert u_zone.grassDensity == src_zone.grassDensity

    # Exact right-to-left-handed coordinate flip (z_unity == -z_three) for every komorebiGroves zone
    assert len(bk.komorebi.komorebiGroves) == len(three_spec.komorebi.komorebiGroves)
    for src_grove, u_grove in zip(
        three_spec.komorebi.komorebiGroves,
        bk.komorebi.komorebiGroves,
    ):
        assert u_grove.id == src_grove.id
        assert u_grove.landmarkName == src_grove.landmarkName
        assert u_grove.center[0] == src_grove.center[0]
        assert u_grove.center[1] == -src_grove.center[1]
        assert u_grove.centerX == src_grove.center[0]
        assert u_grove.centerZ == -src_grove.center[1]
        assert u_grove.groundY is not None and u_grove.groundY >= reloaded.hydraulics.tailrace_water_y
        assert u_grove.canopyAnchorY == round(
            u_grove.groundY + src_grove.crownHeightOffsetM, 2
        )


def test_unity_csharp_and_ts_glsl_contracts() -> None:
    cs_source = CSHARP_MANIFEST_MODELS.read_text(encoding="utf-8")
    for required_symbol in [
        "class BreezeAndKomorebiManifest",
        "class SharedWindFieldSpec",
        "class SharedMeadowPaletteSpec",
        "class SharedBladeProfileSpec",
        "class SharedWildflowerDriftsSpec",
        "class SharedMeadowScatterSpec",
        "class SharedKomorebiSpec",
        "class SharedKomorebiGroveZone",
        "class SharedMeadowClearingZone",
        "public BreezeAndKomorebiManifest breeze_and_komorebi",
        "public SharedMeadowPaletteSpec meadowPalette",
        "public SharedBladeProfileSpec bladeProfile",
        "public SharedWildflowerDriftsSpec wildflowerDrifts",
    ]:
        assert required_symbol in cs_source, f"Missing '{required_symbol}' in WorldManifestModels.cs"

    ts_source = TS_SHARED_SPEC_MODULE.read_text(encoding="utf-8")
    glsl_idx = ts_source.index("/* glsl */")
    assert "Math." not in ts_source[glsl_idx:]
