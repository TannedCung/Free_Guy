"""Single-source spec unification tests across regions/na_hang, Three.js, and Unity 6.

Verifies:
  1. `regions/na_hang/region_spec.yaml` declares zero references under `frontend/src/world3d_nahang/data/`
     and points all 7 canonical RH JSON specs cleanly under `regions/na_hang/`.
  2. Migrated JSON copies (`nahang_blueprint.json`, `ghibli_breeze_and_komorebi.json`,
     `ghibli_vivid_ponds.json`) are removed from `frontend/src/world3d_nahang/data/`, while
     `ghibli_detail_placements.json` remains temporarily for Wave 2 isolation.
  3. Three.js Vite/TS `@regions` alias and consumer imports resolve against `regions/na_hang/`.
  4. `compile_region.py` converts RH -> Unity LH ONCE (`z -> -z`, `yaw -> -yaw`,
     `dirXZ -> [x, -z]`, zero double flips), strips `unitySkipInMeshPass` shoal from Unity
     `ghibli_vivid_ponds.json`, preserves 6 core `camera_presets` in `world_vectors.json`,
     embeds `coupled_mechanics` and LH `kinetic_corridors`, and syncs canonical RH JSONs to
     `frontend/public/regions/na_hang/`.
  5. Unity C# directors (`GhibliVividPondKoiDirector.cs`, `FreeGuyCameraDirector.cs`) read
     pre-converted `Resources/` specs without hardcoded pond/station tables or double-flip bugs.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import re

import yaml

from tools.gis_to_unity.compile_region import (
    compile_camera_presets_spec,
    compile_coupled_mechanics_spec,
    compile_detail_placements_for_unity,
    compile_nahang_fields_spec_for_unity,
    compile_region_bundle,
    compile_vfx_spec_for_unity,
    compile_villagers_every_corner_for_unity,
    compile_vivid_ponds_for_unity,
)
from tools.gis_to_unity.region_schema import (
    CoupledMechanicsManifest,
    GhibliVfxSpecManifest,
    KineticCorridorsSpecManifest,
    RegionSpecYaml,
)

REPO_ROOT = Path(__file__).resolve().parents[4]
REGIONS_DIR = REPO_ROOT / "packages" / "regions" / "na_hang"
NA_HANG_SPEC = REGIONS_DIR / "region_spec.yaml"
UNITY_RES_DIR = REPO_ROOT / "clients" / "unity" / "Assets" / "_FreeGuy" / "Resources"
LEGACY_DATA_DIR = REPO_ROOT / "apps" / "web" / "src" / "world3d_nahang" / "data"


def test_region_spec_yaml_has_zero_frontend_data_paths_and_canonical_specs_exist() -> None:
    raw_yaml = NA_HANG_SPEC.read_text(encoding="utf-8")
    assert "frontend/src/world3d_nahang/data/" not in raw_yaml

    spec = RegionSpecYaml.model_validate(yaml.safe_load(raw_yaml))
    expected_paths = {
        "cached_blueprint_json": "packages/regions/na_hang/nahang_blueprint.json",
        "breeze_and_komorebi_spec_json": "packages/regions/na_hang/ghibli_breeze_and_komorebi.json",
        "detail_placements_spec_json": "packages/regions/na_hang/ghibli_detail_placements.json",
        "fields_spec_json": "packages/regions/na_hang/nahang_fields_spec.json",
        "vivid_ponds_spec_json": "packages/regions/na_hang/ghibli_vivid_ponds.json",
        "camera_presets_spec_json": "packages/regions/na_hang/camera_presets.json",
        "coupled_mechanics_spec_json": "packages/regions/na_hang/coupled_mechanics.json",
        "kinetic_corridors_spec_json": "packages/regions/na_hang/kinetic_corridors.json",
        "vfx_spec_json": "packages/regions/na_hang/ghibli_vfx_spec.json",
    }
    for field_name, rel_path in expected_paths.items():
        assert getattr(spec, field_name) == rel_path
        target = REPO_ROOT / rel_path
        assert target.exists(), f"Missing canonical spec: {target}"


def test_migrated_frontend_data_files_deleted_and_regions_alias_configured() -> None:
    assert not (LEGACY_DATA_DIR / "nahang_blueprint.json").exists()
    assert not (LEGACY_DATA_DIR / "ghibli_breeze_and_komorebi.json").exists()
    assert not (LEGACY_DATA_DIR / "ghibli_vivid_ponds.json").exists()

    vite_cfg = (REPO_ROOT / "apps" / "web" / "vite.config.ts").read_text(encoding="utf-8")
    assert "'@regions': path.resolve(__dirname, '../../packages/regions')" in vite_cfg
    assert "allow: ['../..']" in vite_cfg

    tsconfig_raw = (REPO_ROOT / "apps" / "web" / "tsconfig.app.json").read_text(encoding="utf-8")
    tsconfig_app = json.loads(
        re.sub(r"^\s*/\*[^*]*\*/\s*$", "", tsconfig_raw, flags=re.MULTILINE)
    )
    assert tsconfig_app["compilerOptions"]["resolveJsonModule"] is True
    assert tsconfig_app["compilerOptions"]["paths"]["@regions/*"] == ["../../packages/regions/*"]

    for rel_ts in (
        "apps/web/src/world3d_nahang/core/worldModel.ts",
        "apps/web/src/world3d_nahang/GhibliBreezeKomorebiSpec.ts",
        "apps/web/src/world3d_nahang/GhibliVividPondsAndKoi.ts",
        "apps/web/src/world3d_nahang/CoupledMechanics.ts",
        "apps/web/src/world3d_nahang/DamForebayOpenData.test.ts",
    ):
        text = (REPO_ROOT / rel_ts).read_text(encoding="utf-8")
        assert "@regions/na_hang/" in text, f"{rel_ts} must import from @regions/na_hang/"
        assert "'./data/" not in text
        assert "'../data/" not in text
        assert '"./data/' not in text
        assert '"../data/' not in text


def test_vivid_ponds_5_three_vs_4_unity_shoal_strip_and_lh_conversion(tmp_path: Path) -> None:
    rh_data = json.loads((REGIONS_DIR / "ghibli_vivid_ponds.json").read_text(encoding="utf-8"))
    assert rh_data["coordinateSystem"] == "three_right_handed_y_up"
    assert len(rh_data["ponds"]) == 5

    shoal = next(p for p in rh_data["ponds"] if p["id"] == "hao_nam_crystal_cove_shoal")
    assert shoal["unitySkipInMeshPass"] is True

    unity_data = json.loads((UNITY_RES_DIR / "ghibli_vivid_ponds.json").read_text(encoding="utf-8"))
    assert unity_data["coordinateSystem"] == "unity_left_handed_y_up"
    assert len(unity_data["ponds"]) == 4
    assert all(p["id"] != "hao_nam_crystal_cove_shoal" for p in unity_data["ponds"])

    rh_by_id = {p["id"]: p for p in rh_data["ponds"]}
    for u_pond in unity_data["ponds"]:
        r_pond = rh_by_id[u_pond["id"]]
        assert math.isclose(u_pond["centerXZ"][0], r_pond["centerXZ"][0], abs_tol=1e-4)
        assert math.isclose(u_pond["centerXZ"][1], -r_pond["centerXZ"][1], abs_tol=1e-4)
        assert math.isclose(u_pond["yawRad"], -r_pond["yawRad"], abs_tol=1e-5)
        assert math.isclose(u_pond["currentDirXZ"][0], r_pond["currentDirXZ"][0], abs_tol=1e-4)
        assert math.isclose(u_pond["currentDirXZ"][1], -r_pond["currentDirXZ"][1], abs_tol=1e-4)
        assert math.isclose(u_pond["celShadowAngleRad"], -r_pond["celShadowAngleRad"], abs_tol=1e-5)
        if r_pond["weir"]["enabled"]:
            assert math.isclose(
                u_pond["weir"]["upstreamAngleRad"],
                -r_pond["weir"]["upstreamAngleRad"],
                abs_tol=1e-5,
            )
        for r_log, u_log in zip(r_pond["driftwoodLogs"], u_pond["driftwoodLogs"]):
            assert math.isclose(u_log["localOffsetXZ"][0], r_log["localOffsetXZ"][0], abs_tol=1e-4)
            assert math.isclose(u_log["localOffsetXZ"][1], -r_log["localOffsetXZ"][1], abs_tol=1e-4)
            assert math.isclose(u_log["yawRad"], -r_log["yawRad"], abs_tol=1e-5)

    # Zero double-flip if compile_vivid_ponds_for_unity is fed already-converted LH JSON
    lh_copy = tmp_path / "lh_ponds.json"
    lh_copy.write_text(json.dumps(unity_data), encoding="utf-8")
    reconverted = compile_vivid_ponds_for_unity(lh_copy)
    assert reconverted["ponds"] == unity_data["ponds"]


def test_detail_placements_lh_conversion_and_no_double_flip(tmp_path: Path) -> None:
    rh = json.loads((REGIONS_DIR / "ghibli_detail_placements.json").read_text(encoding="utf-8"))
    lh = json.loads((UNITY_RES_DIR / "ghibli_detail_placements.json").read_text(encoding="utf-8"))

    assert rh["coordinateSystem"] == "three_right_handed_y_up"
    assert lh["coordinateSystem"] == "unity_left_handed_y_up"
    assert len(rh["heroPlacements"]) == len(lh["heroPlacements"])
    assert len(rh["botanicalZones"]) == len(lh["botanicalZones"])

    for r_h, u_h in zip(rh["heroPlacements"], lh["heroPlacements"]):
        assert math.isclose(u_h["x"], r_h["x"], abs_tol=1e-4)
        assert math.isclose(u_h["z"], -r_h["z"], abs_tol=1e-4)
        assert math.isclose(u_h["yawRad"], -r_h["yawRad"], abs_tol=1e-5)

    for r_b, u_b in zip(rh["botanicalZones"], lh["botanicalZones"]):
        assert math.isclose(u_b["centerX"], r_b["centerX"], abs_tol=1e-4)
        assert math.isclose(u_b["centerZ"], -r_b["centerZ"], abs_tol=1e-4)
        assert math.isclose(u_b["yawRad"], -r_b["yawRad"], abs_tol=1e-5)

    for r_box, u_box in zip(rh["exclusionBoxes"], lh["exclusionBoxes"]):
        assert math.isclose(u_box["z"], -r_box["z"], abs_tol=1e-4)
        assert math.isclose(u_box["yawRad"], -r_box["yawRad"], abs_tol=1e-5)

    lh_copy = tmp_path / "lh_details.json"
    lh_copy.write_text(json.dumps(lh), encoding="utf-8")
    reconverted = compile_detail_placements_for_unity(lh_copy)
    assert reconverted["heroPlacements"] == lh["heroPlacements"]


def test_nahang_fields_spec_lh_conversion_and_no_double_flip(tmp_path: Path) -> None:
    rh = json.loads((REGIONS_DIR / "nahang_fields_spec.json").read_text(encoding="utf-8"))
    lh = json.loads((UNITY_RES_DIR / "nahang_fields_spec.json").read_text(encoding="utf-8"))

    assert rh["coordinateSystem"] == "three_right_handed_y_up"
    assert lh["coordinateSystem"] == "unity_left_handed_y_up"
    assert len(rh["zones"]) == len(lh["zones"])
    assert len(rh["parcels"]) == len(lh["parcels"])

    for r_z, u_z in zip(rh["zones"], lh["zones"]):
        rb = r_z["bboxXZ"]
        ub = u_z["bboxXZ"]
        assert math.isclose(ub[0], rb[0], abs_tol=1e-4)
        assert math.isclose(ub[1], -rb[3], abs_tol=1e-4)
        assert math.isclose(ub[2], rb[2], abs_tol=1e-4)
        assert math.isclose(ub[3], -rb[1], abs_tol=1e-4)
        assert ub[1] <= ub[3]

    for r_p, u_p in zip(rh["parcels"], lh["parcels"]):
        assert math.isclose(u_p["centerXZ"][0], r_p["centerXZ"][0], abs_tol=1e-4)
        assert math.isclose(u_p["centerXZ"][1], -r_p["centerXZ"][1], abs_tol=1e-4)
        assert math.isclose(u_p["contourTangentXZ"][0], r_p["contourTangentXZ"][0], abs_tol=1e-4)
        assert math.isclose(u_p["contourTangentXZ"][1], -r_p["contourTangentXZ"][1], abs_tol=1e-4)
        rpb = r_p["bboxXZ"]
        upb = u_p["bboxXZ"]
        assert math.isclose(upb[1], -rpb[3], abs_tol=1e-4)
        assert math.isclose(upb[3], -rpb[1], abs_tol=1e-4)
        for key in ("upperRailXZ", "lowerRailXZ", "verticesXZ"):
            for r_pt, u_pt in zip(r_p[key], u_p[key]):
                assert math.isclose(u_pt[0], r_pt[0], abs_tol=1e-4)
                assert math.isclose(u_pt[1], -r_pt[1], abs_tol=1e-4)
        for idx in range(0, len(r_p["flatVerticesXZ"]), 2):
            assert math.isclose(u_p["flatVerticesXZ"][idx], r_p["flatVerticesXZ"][idx], abs_tol=1e-4)
            assert math.isclose(u_p["flatVerticesXZ"][idx + 1], -r_p["flatVerticesXZ"][idx + 1], abs_tol=1e-4)

    lh_copy = tmp_path / "lh_fields.json"
    lh_copy.write_text(json.dumps(lh), encoding="utf-8")
    reconverted = compile_nahang_fields_spec_for_unity(lh_copy)
    assert reconverted["zones"] == lh["zones"]
    assert reconverted["parcels"] == lh["parcels"]


def test_camera_presets_coupled_mechanics_and_kinetic_corridors_parity(tmp_path: Path) -> None:
    wv = json.loads((REGIONS_DIR / "bundle" / "world_vectors.json").read_text(encoding="utf-8"))
    # Preserve existing 6-preset gate on world_vectors.json
    assert len(wv["camera_presets"]) == 6
    assert len(wv["extra_camera_presets"]) == 1
    assert wv["extra_camera_presets"][0]["id"] == "watermill_forge"
    assert len(wv["closeup_presets"]) == 6
    assert len(wv["camera_station_poses"]) == 10

    rh_cam = json.loads((REGIONS_DIR / "camera_presets.json").read_text(encoding="utf-8"))
    lh_cam = json.loads((UNITY_RES_DIR / "camera_presets.json").read_text(encoding="utf-8"))
    assert rh_cam["coordinateSystem"] == "three_right_handed_y_up"
    assert lh_cam["coordinateSystem"] == "unity_left_handed_y_up"
    assert len(lh_cam["presets"]) == 6

    sawmill_pose = next(s for s in lh_cam["stationPoses"] if s["id"] == "watermill_sawmill")
    assert sawmill_pose["pos_xyz"] == [-494.89, 45.65, -374.01]
    assert sawmill_pose["target_xyz"] == [-491.63, 44.22, -380.22]

    _, compiled_cam = compile_camera_presets_spec(REGIONS_DIR / "camera_presets.json")
    assert compiled_cam["stationPoses"] == lh_cam["stationPoses"]

    # Coupled mechanics single-source parity (zero legacy unity* drift overrides)
    cm_rh_raw = json.loads((REGIONS_DIR / "coupled_mechanics.json").read_text(encoding="utf-8"))
    assert "unityWorkshopLayout" not in cm_rh_raw
    assert "unityMaxHydraulicTorqueNm" not in cm_rh_raw["physics"]
    assert "unityBearingCoulombTorqueNm" not in cm_rh_raw["physics"]
    assert "unityLogCarriageTravelM" not in cm_rh_raw["physics"]

    cm_rh = CoupledMechanicsManifest.model_validate(cm_rh_raw)
    cm_lh_dict = json.loads((UNITY_RES_DIR / "coupled_mechanics.json").read_text(encoding="utf-8"))
    assert "unityWorkshopLayout" not in cm_lh_dict
    assert "unityMaxHydraulicTorqueNm" not in cm_lh_dict["physics"]
    assert "unityBearingCoulombTorqueNm" not in cm_lh_dict["physics"]
    assert "unityLogCarriageTravelM" not in cm_lh_dict["physics"]
    _, compiled_cm = compile_coupled_mechanics_spec(REGIONS_DIR / "coupled_mechanics.json")
    assert compiled_cm["gearTrain"] == cm_lh_dict["gearTrain"]
    assert compiled_cm["physics"] == cm_lh_dict["physics"]
    assert cm_rh.gearTrain.crownGearTeeth == 24
    assert cm_rh.gearTrain.sawPinionTeeth == 10
    assert cm_rh.gearTrain.bellowsGearTeeth == 16
    assert cm_rh.gearTrain.camGearTeeth == 18
    assert math.isclose(cm_rh.gearTrain.gearModuleM, 0.048, abs_tol=1e-6)
    assert math.isclose(cm_rh.powerhouse.turbinePitCutoutRadiusM, 4.92, abs_tol=1e-6)
    assert math.isclose(cm_rh.physics.wheelInertiaKgM2, 42.0, abs_tol=1e-6)
    assert math.isclose(cm_rh.physics.wheelViscousDamping, 34.5, abs_tol=1e-6)
    assert math.isclose(cm_rh.physics.maxHydraulicTorqueNm, 136.0, abs_tol=1e-6)
    assert math.isclose(cm_rh.physics.bearingCoulombTorqueNm, 9.5, abs_tol=1e-6)
    assert math.isclose(cm_rh.physics.logCarriageTravelM, 1.35, abs_tol=1e-6)
    assert math.isclose(cm_rh.physics.turbineInertiaKgM2, 68.0, abs_tol=1e-6)
    assert math.isclose(cm_rh.physics.turbineViscousDamping, 68.0, abs_tol=1e-6)
    assert math.isclose(cm_rh.physics.sluiceLiftRate, 6.2, abs_tol=1e-6)
    assert math.isclose(cm_rh.physics.flumeRiseRate, 2.15, abs_tol=1e-6)
    assert math.isclose(cm_rh.physics.flumeDrainRate, 1.75, abs_tol=1e-6)
    assert list(cm_rh.worldPlacements.three_rh) == [-633.0, 66.2, 226.0]
    assert list(cm_rh.worldPlacements.unity_lh) == [-492.0, 42.6, -380.0]
    assert cm_lh_dict["worldPlacements"]["three_rh"] == [-633.0, 66.2, 226.0]
    assert cm_lh_dict["worldPlacements"]["unity_lh"] == [-492.0, 42.6, -380.0]
    assert wv["coupled_mechanics"]["gearTrain"] == cm_lh_dict["gearTrain"]
    assert wv["coupled_mechanics"]["physics"] == cm_lh_dict["physics"]

    # Kinetic corridors LH z -> -z baking
    kc_rh = KineticCorridorsSpecManifest.model_validate_json(
        (REGIONS_DIR / "kinetic_corridors.json").read_text(encoding="utf-8")
    )
    assert kc_rh.coordinateSystem == "three_right_handed_y_up"
    assert kc_rh.splineSpec["curveType"] == "centripetal"
    assert len(kc_rh.corridors) == 4
    wv_corridors = {c["id"]: c for c in wv["kinetic_corridors"]}
    for c_rh in kc_rh.corridors:
        c_lh = wv_corridors[c_rh.id]
        assert len(c_lh["knots"]) == len(c_rh.knots)
        assert math.isclose(c_lh["knots"][0]["x"], c_rh.knots[0].x, abs_tol=0.05)
        assert math.isclose(c_lh["knots"][0]["z"], -c_rh.knots[0].z, abs_tol=0.05)

    # Single-source policy: duplicate apps/web/public/regions/ copy was removed;
    # compile_region_bundle still supports explicit public_regions_dir when requested.
    assert not (REPO_ROOT / "apps" / "web" / "public" / "regions").exists()

    # Test isolated compile_region_bundle emitting to custom tmp directories
    tmp_bundle = tmp_path / "bundle"
    tmp_res = tmp_path / "res"
    tmp_pub = tmp_path / "pub"
    compile_region_bundle(
        NA_HANG_SPEC,
        out_dir=tmp_bundle,
        unity_resources_dir=tmp_res,
        public_regions_dir=tmp_pub,
    )
    for res_name in (
        "ghibli_detail_placements.json",
        "nahang_fields_spec.json",
        "ghibli_vivid_ponds.json",
        "camera_presets.json",
        "coupled_mechanics.json",
        "ghibli_vfx_spec.json",
    ):
        assert (tmp_res / res_name).exists()
        assert (tmp_res / f"{res_name}.meta").exists()


def test_unity_directors_consume_compiled_resources_without_hardcoded_tables() -> None:
    pond_cs = (
        REPO_ROOT
        / "clients"
        / "unity"
        / "Assets"
        / "_FreeGuy"
        / "Runtime"
        / "World"
        / "GhibliVividPondKoiDirector.cs"
    ).read_text(encoding="utf-8")
    assert "isCoveShoal" not in pond_cs
    assert "la_ca_quan_koi_pond" not in pond_cs
    assert "ThreeRhYawToUnityLhYaw" not in pond_cs
    assert "three_right_handed_y_up" in pond_cs
    assert "pondYawDeg + logYawDeg" in pond_cs

    cam_cs = (
        REPO_ROOT
        / "clients"
        / "unity"
        / "Assets"
        / "_FreeGuy"
        / "Runtime"
        / "Camera"
        / "FreeGuyCameraDirector.cs"
    ).read_text(encoding="utf-8")
    assert 'Resources.Load<TextAsset>(CameraPresetsResourceKey)' in cam_cs
    assert "TryResolveDefaultStationPose" in cam_cs
    assert "NormalizeStationId" in cam_cs
    assert "-494.89f" not in cam_cs
    assert cam_cs.count("artisan_dao_drummer") == 0


def test_slackwater_shoals_cinematic_reel_and_all_corner_villagers(tmp_path: Path) -> None:
    rh_vp = json.loads((REGIONS_DIR / "ghibli_vivid_ponds.json").read_text(encoding="utf-8"))
    lh_vp = json.loads((UNITY_RES_DIR / "ghibli_vivid_ponds.json").read_text(encoding="utf-8"))
    assert len(rh_vp["slackwaterShoals"]) == 8
    assert len(lh_vp["slackwaterShoals"]) == 8
    assert len(rh_vp["mooredSampanAnglers"]) == 3
    assert len(lh_vp["mooredSampanAnglers"]) == 3
    for r_sh, u_sh in zip(rh_vp["slackwaterShoals"], lh_vp["slackwaterShoals"]):
        assert math.isclose(u_sh["centerXZ"][0], r_sh["centerXZ"][0], abs_tol=1e-4)
        assert math.isclose(u_sh["centerXZ"][1], -r_sh["centerXZ"][1], abs_tol=1e-4)
    for r_b, u_b in zip(rh_vp["mooredSampanAnglers"], lh_vp["mooredSampanAnglers"]):
        assert math.isclose(u_b["posXZ"][0], r_b["posXZ"][0], abs_tol=1e-4)
        assert math.isclose(u_b["posXZ"][1], -r_b["posXZ"][1], abs_tol=1e-4)
        assert math.isclose(u_b["bobberOffsetXZ"][1], -r_b["bobberOffsetXZ"][1], abs_tol=1e-4)
        assert math.isclose(u_b["yawRad"], -r_b["yawRad"], abs_tol=1e-5)

    rh_cam = json.loads((REGIONS_DIR / "camera_presets.json").read_text(encoding="utf-8"))
    lh_cam = json.loads((UNITY_RES_DIR / "camera_presets.json").read_text(encoding="utf-8"))
    assert len(rh_cam["cinematicReelShots"]) == 12
    assert len(lh_cam["cinematicReelShots"]) == 12
    for r_s, u_s in zip(rh_cam["cinematicReelShots"], lh_cam["cinematicReelShots"]):
        assert math.isclose(u_s["posStart"][2], -r_s["posStart"][2], abs_tol=0.05)
        assert math.isclose(u_s["targetStart"][2], -r_s["targetStart"][2], abs_tol=0.05)

    rh_vil = json.loads((REGIONS_DIR / "ghibli_villagers_every_corner.json").read_text(encoding="utf-8"))
    lh_vil = json.loads((UNITY_RES_DIR / "ghibli_villagers_every_corner.json").read_text(encoding="utf-8"))
    assert rh_vil["coordinateSystem"] == "three_right_handed_y_up"
    assert lh_vil["coordinateSystem"] == "unity_left_handed_y_up"
    assert len(rh_vil["cornersCovered"]) == 12
    assert len(rh_vil["villagers"]) >= 23
    assert len(lh_vil["villagers"]) == len(rh_vil["villagers"])
    for r_v, u_v in zip(rh_vil["villagers"], lh_vil["villagers"]):
        for r_pt, u_pt in zip(r_v["waypointsXZ"], u_v["waypointsXZ"]):
            assert math.isclose(u_pt[0], r_pt[0], abs_tol=1e-4)
            assert math.isclose(u_pt[1], -r_pt[1], abs_tol=1e-4)

    lh_copy = tmp_path / "lh_villagers.json"
    lh_copy.write_text(json.dumps(lh_vil), encoding="utf-8")
    reconverted = compile_villagers_every_corner_for_unity(lh_copy)
    assert reconverted["villagers"] == lh_vil["villagers"]


def test_ghibli_vfx_spec_lh_conversion_and_no_double_flip(tmp_path: Path) -> None:
    rh_path = REGIONS_DIR / "ghibli_vfx_spec.json"
    lh_path = UNITY_RES_DIR / "ghibli_vfx_spec.json"
    assert rh_path.exists()
    assert lh_path.exists()
    assert (UNITY_RES_DIR / "ghibli_vfx_spec.json.meta").exists()

    rh = json.loads(rh_path.read_text(encoding="utf-8"))
    lh = json.loads(lh_path.read_text(encoding="utf-8"))
    GhibliVfxSpecManifest.model_validate(rh)
    GhibliVfxSpecManifest.model_validate(lh)

    assert rh["schemaVersion"] == "1.0.0"
    assert rh["regionSlug"] == "na_hang"
    assert rh["coordinateSystem"] == "three_right_handed_y_up"
    assert lh["coordinateSystem"] == "unity_left_handed_y_up"

    assert rh["postProcessing"] == lh["postProcessing"]
    assert math.isclose(rh["postProcessing"]["threeBloomThreshold"], 1.04, abs_tol=1e-6)
    assert math.isclose(rh["postProcessing"]["unityBloomThreshold"], 1.02, abs_tol=1e-6)
    assert set(rh["postProcessing"]["diurnal"].keys()) == {
        "day",
        "dawn",
        "golden_sunset",
        "night",
    }
    assert rh["qualityBudgets"] == lh["qualityBudgets"]
    assert rh["qualityBudgets"]["fast"]["petals"] == 48
    assert rh["qualityBudgets"]["balanced"]["petals"] == 110
    assert rh["qualityBudgets"]["high"]["petals"] == 180

    assert len(rh["woodsmokeEmitters"]) == len(lh["woodsmokeEmitters"])
    for r_e, u_e in zip(rh["woodsmokeEmitters"], lh["woodsmokeEmitters"]):
        assert r_e["id"] == u_e["id"]
        if r_e["id"] == "forge_chimney":
            assert r_e["posXYZ"] == [-629.65, 72.5, 224.45]
            assert r_e["unityPosXYZ"] == [-489.2, 49.0, -378.1]
            assert u_e["unityPosXYZ"] == [-489.2, 49.0, -378.1]
            assert u_e["posXYZ"] == [-489.2, 49.0, -378.1]
        else:
            assert "unityPosXYZ" not in r_e
            assert math.isclose(u_e["posXYZ"][0], r_e["posXYZ"][0], abs_tol=1e-4)
            assert math.isclose(u_e["posXYZ"][1], r_e["posXYZ"][1], abs_tol=1e-4)
            assert math.isclose(u_e["posXYZ"][2], -r_e["posXYZ"][2], abs_tol=1e-4)

    assert len(rh["campfireEmitters"]) == 2
    for r_c, u_c in zip(rh["campfireEmitters"], lh["campfireEmitters"]):
        assert math.isclose(u_c["posXYZ"][0], r_c["posXYZ"][0], abs_tol=1e-4)
        assert math.isclose(u_c["posXYZ"][1], r_c["posXYZ"][1], abs_tol=1e-4)
        assert math.isclose(u_c["posXYZ"][2], -r_c["posXYZ"][2], abs_tol=1e-4)

    assert 24 <= len(rh["lanternHaloAnchors"]) <= 32
    assert len(rh["lanternHaloAnchors"]) == len(lh["lanternHaloAnchors"])
    for r_l, u_l in zip(rh["lanternHaloAnchors"], lh["lanternHaloAnchors"]):
        assert math.isclose(u_l["posXYZ"][0], r_l["posXYZ"][0], abs_tol=1e-4)
        assert math.isclose(u_l["posXYZ"][1], r_l["posXYZ"][1], abs_tol=1e-4)
        assert math.isclose(u_l["posXYZ"][2], -r_l["posXYZ"][2], abs_tol=1e-4)

    assert len(rh["petalAndLeafZones"]) == 6
    for r_p, u_p in zip(rh["petalAndLeafZones"], lh["petalAndLeafZones"]):
        assert math.isclose(u_p["centerXZ"][0], r_p["centerXZ"][0], abs_tol=1e-4)
        assert math.isclose(u_p["centerXZ"][1], -r_p["centerXZ"][1], abs_tol=1e-4)

    assert len(rh["valleyMistRibbons"]) == 5
    for r_m, u_m in zip(rh["valleyMistRibbons"], lh["valleyMistRibbons"]):
        assert math.isclose(u_m["posXYZ"][0], r_m["posXYZ"][0], abs_tol=1e-4)
        assert math.isclose(u_m["posXYZ"][1], r_m["posXYZ"][1], abs_tol=1e-4)
        assert math.isclose(u_m["posXYZ"][2], -r_m["posXYZ"][2], abs_tol=1e-4)
        assert math.isclose(u_m["yawRad"], -r_m["yawRad"], abs_tol=1e-5)

    r_sp = rh["spillwaySprayAnchor"]
    u_sp = lh["spillwaySprayAnchor"]
    assert math.isclose(u_sp["lipPosXYZ"][0], r_sp["lipPosXYZ"][0], abs_tol=1e-4)
    assert math.isclose(u_sp["lipPosXYZ"][1], r_sp["lipPosXYZ"][1], abs_tol=1e-4)
    assert math.isclose(u_sp["lipPosXYZ"][2], -r_sp["lipPosXYZ"][2], abs_tol=1e-4)
    assert math.isclose(u_sp["impactPosXYZ"][0], r_sp["impactPosXYZ"][0], abs_tol=1e-4)
    assert math.isclose(u_sp["impactPosXYZ"][1], r_sp["impactPosXYZ"][1], abs_tol=1e-4)
    assert math.isclose(u_sp["impactPosXYZ"][2], -r_sp["impactPosXYZ"][2], abs_tol=1e-4)
    assert math.isclose(u_sp["curtainWidthM"], r_sp["curtainWidthM"], abs_tol=1e-4)
    assert u_sp["curtainWidthM"] >= 38.0

    # Zero double-flip idempotency when fed already-compiled Unity LH JSON
    lh_copy = tmp_path / "lh_vfx.json"
    lh_copy.write_text(json.dumps(lh), encoding="utf-8")
    reconverted = compile_vfx_spec_for_unity(lh_copy)
    assert reconverted == lh
