"""Validation tests for Free Guy clean-slate glTF 2.0 (.glb) & 2048x2048 craft/signboard atlas pipeline."""

from __future__ import annotations

import json
import struct
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from tools.dcc_blender.generate_clean_glb_kit import (
    ATLAS_SIZE,
    BOTANICAL_SUB_SWATCHES,
    CRAFT_TILE_NAMES,
    EXTENDED_PALETTE_SWATCHES,
    M2_CRAFT_SUB_SWATCHES,
    PALETTE_SWATCHES,
    REPO_ROOT,
    SIGNBOARD_SPECS,
    SIGNBOARD_UV_RECTS,
    SWATCH_UV_LOOKUP,
    TILE_UV_RECTS,
    WEB_KIT_DIR,
)

MODELS_DIR = REPO_ROOT / "clients" / "unity" / "Assets" / "_FreeGuy" / "Art" / "Models"
TEXTURES_DIR = REPO_ROOT / "clients" / "unity" / "Assets" / "_FreeGuy" / "Art" / "Textures"

LOW_BOTANICAL_GLBS = {
    "ghibli_daylily_clump.glb",
    "ghibli_sunflower_cluster.glb",
    "ghibli_poppy_cosmos_tapestry.glb",
    "ghibli_rice_seedling_row.glb",
}

TALL_BOTANICAL_GLBS = {
    "foliage_broadleaf_canopy.glb",
    "foliage_bamboo_shan_tea.glb",
    "ghibli_weeping_willow.glb",
    "ghibli_slender_cypress.glb",
    "vn_areca_betel_palm.glb",
    "vn_banana_grove_fruiting.glb",
    "vn_livistona_fan_palm.glb",
    "vn_papaya_fruiting_tree.glb",
}

ALL_BOTANICAL_GLBS = LOW_BOTANICAL_GLBS | TALL_BOTANICAL_GLBS | {"ghibli_flower_pond_islet_and_steps.glb"}

EMISSIVE_ALLOWED_GLBS = {
    "boat_hao_nam_cruiser.glb",
    "character_headgear_props_pack.glb",
    "evn_powerhouse_342mw.glb",
    "floating_fish_raft.glb",
    "ruou_men_la_distillery.glb",
    "spillway_headworks_4bay.glb",
    "tay_stilt_house_nha_san.glb",
    "tay_watermill_forge.glb",
    "vehicle_mountain_scooter.glb",
}

CLOTH_SWAY_ALLOWED_NODES: dict[str, dict[str, tuple[float, float]]] = {
    "character_ghibli_villager_base.glb": {
        "HeadscarfTail_0": (0.0, 0.30),
        "HeadscarfTail_1": (0.05, 0.30),
        "SashTail_0": (0.0, 0.30),
        "SashTail_1": (0.05, 0.30),
        "ApronHem_0": (0.0, 0.30),
        "ApronHem_1": (0.05, 0.30),
        "TunicHemFront": (0.0, 0.30),
        "TunicHemBack": (0.0, 0.30),
    },
    "boat_hao_nam_cruiser.glb": {
        "FlagPivot": (0.0, 0.60),
    },
}


def _parse_glb(glb_path: Path) -> tuple[dict[str, Any], bytes]:
    raw = glb_path.read_bytes()
    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    assert magic == 0x46546C67, f"{glb_path.name}: invalid glTF magic"
    assert version == 2, f"{glb_path.name}: expected glTF 2.0"
    assert total_len == len(raw), f"{glb_path.name}: length mismatch"

    json_len, json_type = struct.unpack_from("<II", raw, 12)
    assert json_type == 0x4E4F534A
    gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))

    bin_offset = 20 + json_len
    bin_len, bin_type = struct.unpack_from("<II", raw, bin_offset)
    assert bin_type == 0x004E4942
    bin_blob = raw[bin_offset + 8 : bin_offset + 8 + bin_len]
    return gltf, bin_blob


def _read_accessor(gltf: dict[str, Any], bin_blob: bytes, acc_idx: int) -> np.ndarray:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    ctype_map = {5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    comp_map = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    dtype = ctype_map[acc["componentType"]]
    n_comp = comp_map[acc["type"]]
    arr = np.frombuffer(bin_blob, dtype=dtype, count=acc["count"] * n_comp, offset=offset)
    return arr.reshape((-1, n_comp)) if n_comp > 1 else arr


def _node_world_translations(gltf: dict[str, Any]) -> dict[int, np.ndarray]:
    nodes = gltf["nodes"]
    parents: dict[int, int | None] = {i: None for i in range(len(nodes))}
    for i, node in enumerate(nodes):
        for ch in node.get("children", []):
            parents[ch] = i

    resolved: dict[int, np.ndarray] = {}

    def _get(i: int) -> np.ndarray:
        if i in resolved:
            return resolved[i]
        t = np.array(nodes[i].get("translation", [0.0, 0.0, 0.0]), dtype=np.float64)
        p = parents[i]
        if p is not None:
            t = t + _get(p)
        resolved[i] = t
        return t

    for idx in range(len(nodes)):
        _get(idx)
    return resolved


def _iter_asset_primitives(gltf: dict[str, Any], bin_blob: bytes):
    world_t = _node_world_translations(gltf)
    for n_idx, node in enumerate(gltf["nodes"]):
        if "mesh" not in node:
            continue
        mesh = gltf["meshes"][node["mesh"]]
        for prim in mesh["primitives"]:
            attrs = prim["attributes"]
            pos = _read_accessor(gltf, bin_blob, attrs["POSITION"]) + world_t[n_idx][None, :]
            nrm = _read_accessor(gltf, bin_blob, attrs["NORMAL"])
            uv0 = _read_accessor(gltf, bin_blob, attrs["TEXCOORD_0"])
            uv1 = _read_accessor(gltf, bin_blob, attrs["TEXCOORD_1"])
            col = _read_accessor(gltf, bin_blob, attrs["COLOR_0"])
            idx = _read_accessor(gltf, bin_blob, prim["indices"])
            yield node, attrs, pos, nrm, uv0, uv1, col, idx


def test_palette_atlas_gltf_uv_swatch_accuracy() -> None:
    unity_atlas_path = TEXTURES_DIR / "KazuoOgaPaletteAtlas.png"
    web_atlas_path = WEB_KIT_DIR / "KazuoOgaPaletteAtlas.png"
    assert unity_atlas_path.exists()
    assert web_atlas_path.exists()

    img = Image.open(unity_atlas_path)
    assert img.size == (2048, 2048)
    assert img.size == (ATLAS_SIZE, ATLAS_SIZE)
    assert img.mode == "RGBA"
    arr = np.asarray(img)

    expected_swatches = dict(PALETTE_SWATCHES + EXTENDED_PALETTE_SWATCHES)
    for name, hex_str, *_ in (*BOTANICAL_SUB_SWATCHES, *M2_CRAFT_SUB_SWATCHES):
        expected_swatches[name] = hex_str

    assert set(expected_swatches.keys()).issubset(set(SWATCH_UV_LOOKUP.keys()))
    seen_px: set[tuple[int, int]] = set()
    for name, hex_str in expected_swatches.items():
        u, v = SWATCH_UV_LOOKUP[name]
        assert 0.0 < u < 1.0 and 0.0 < v < 1.0
        px = int(u * ATLAS_SIZE)
        py = int(v * ATLAS_SIZE)
        assert (px, py) not in seen_px, f"Overlapping swatch center for {name}"
        seen_px.add((px, py))

        rgb = tuple(int(c) for c in arr[py, px, :3])
        exp_rgb = tuple(int(hex_str.lstrip("#")[i : i + 2], 16) for i in (0, 2, 4))
        max_delta = max(abs(a - b) for a, b in zip(rgb, exp_rgb))
        assert max_delta <= 16, f"Swatch {name} at ({px},{py}) rgb={rgb} expected ~{exp_rgb}"

    assert len(CRAFT_TILE_NAMES) == 16
    for tile_name in CRAFT_TILE_NAMES:
        u0, v0, u1, v1 = TILE_UV_RECTS[tile_name]
        assert 0.0 < u0 < u1 < 1.0 and 0.49 < v0 < v1 < 0.76
        patch = arr[int(v0 * ATLAS_SIZE) : int(v1 * ATLAS_SIZE), int(u0 * ATLAS_SIZE) : int(u1 * ATLAS_SIZE), :3]
        assert float(patch.std()) > 4.0, f"Craft tile {tile_name} should show procedural weave texture contrast"

    assert len(SIGNBOARD_SPECS) == 8
    for sign_id, *_ in SIGNBOARD_SPECS:
        u0, v0, u1, v1 = SIGNBOARD_UV_RECTS[sign_id]
        assert 0.0 < u0 < u1 < 1.0 and 0.74 < v0 < v1 < 1.0
        patch = arr[int(v0 * ATLAS_SIZE) : int(v1 * ATLAS_SIZE), int(u0 * ATLAS_SIZE) : int(u1 * ATLAS_SIZE), :3]
        assert float(patch.std()) > 10.0, f"Signboard {sign_id} should render visible calligraphy text"


def test_generated_glb_files_are_valid_watertight_and_gouache_compliant() -> None:
    unity_manifest = json.loads((MODELS_DIR / "asset_kit_manifest.json").read_text(encoding="utf-8"))
    web_manifest = json.loads((WEB_KIT_DIR / "asset_kit_manifest.json").read_text(encoding="utf-8"))
    assert unity_manifest["schema_version"] == "2.0.0"
    assert len(unity_manifest["assets"]) == 39
    assert unity_manifest["assets"] == web_manifest["assets"]

    for record in unity_manifest["assets"]:
        fname = record["file"]
        for base_dir in (MODELS_DIR, WEB_KIT_DIR):
            glb_path = base_dir / fname
            assert glb_path.exists(), f"Missing {glb_path}"
            gltf, bin_blob = _parse_glb(glb_path)

            mat = gltf["materials"][0]
            pbr = mat["pbrMetallicRoughness"]
            assert pbr["roughnessFactor"] >= 0.74
            assert pbr["metallicFactor"] <= 0.08
            assert mat["doubleSided"] is False

            asset_max_wind = 0.0
            asset_craft_ids: set[float] = set()
            for node, attrs, pos, nrm, uv0, uv1, col, idx in _iter_asset_primitives(gltf, bin_blob):
                for req_attr in ("POSITION", "NORMAL", "TEXCOORD_0", "TEXCOORD_1", "COLOR_0"):
                    assert req_attr in attrs, f"{fname}:{node['name']} missing {req_attr}"
                assert gltf["accessors"][attrs["TEXCOORD_1"]]["type"] == "VEC2"

                n_verts = pos.shape[0]
                assert n_verts == nrm.shape[0] == uv0.shape[0] == uv1.shape[0] == col.shape[0]
                assert np.isfinite(pos).all()
                assert int(idx.max()) < n_verts

                nrm_len = np.linalg.norm(nrm, axis=1)
                assert np.allclose(nrm_len, 1.0, atol=1e-3)
                assert np.all((uv0 >= 0.0) & (uv0 <= 1.0))

                # COLOR_0 = (bakedAO, windWeight, subsurfaceWeight, nightGlow)
                if fname not in EMISSIVE_ALLOWED_GLBS:
                    assert float(np.max(col[:, 3])) == 0.0, f"Unexpected non-zero nightGlow in non-emissive {fname}:{node['name']}"

                grounded = pos[:, 1] <= 0.005
                if np.any(grounded):
                    assert float(np.max(col[grounded, 1])) == 0.0, f"Grounded vertices (y<=0.005) must have zero windWeight in {fname}:{node['name']}"

                cloth_limits = CLOTH_SWAY_ALLOWED_NODES.get(fname, {})
                if node["name"] in cloth_limits:
                    min_allowed, max_allowed = cloth_limits[node["name"]]
                    assert float(np.min(col[:, 1])) >= 0.0
                    assert float(np.min(col[:, 1])) <= min_allowed + 0.10, (
                        f"Cloth anchor {fname}:{node['name']} min windWeight too high"
                    )
                    assert 0.0 < float(np.max(col[:, 1])) <= max_allowed, (
                        f"Cloth sway {fname}:{node['name']} windWeight out of range"
                    )
                elif fname not in ALL_BOTANICAL_GLBS or (
                    fname == "ghibli_flower_pond_islet_and_steps.glb"
                    and node["name"] == "MossyStoneStepsAndCobbles"
                ):
                    assert float(np.max(col[:, 1])) == 0.0, f"Rigid geometry {fname}:{node['name']} must have zero windWeight"

                asset_max_wind = max(asset_max_wind, float(np.max(col[:, 1])))
                for cid in np.unique(np.round(uv1[:, 1], 3)):
                    asset_craft_ids.add(float(cid))

                if fname == "ghibli_flower_pond_islet_and_steps.glb" and node["name"] == "FlowerTurfCushion":
                    assert set(np.round(uv1[:, 1], 3).tolist()) == {0.75}

            if fname in ALL_BOTANICAL_GLBS:
                assert asset_max_wind >= 0.85, f"Botanical {fname} tips should reach windWeight >= 0.85 (got {asset_max_wind})"
            if fname in LOW_BOTANICAL_GLBS:
                assert 0.75 in asset_craft_ids, f"Low botanical {fname} must tag TEXCOORD_1.y == 0.75"


def test_ghibli_humanoid_rig_and_architecture_skirts() -> None:
    char_gltf, _ = _parse_glb(MODELS_DIR / "character_ghibli_villager_base.glb")
    node_names = {n["name"] for n in char_gltf["nodes"]}
    assert len(char_gltf["nodes"]) == 41
    for required in (
        "VillagerHumanoidRoot",
        "Hips",
        "Spine",
        "Chest",
        "Neck",
        "Head",
        "LeftUpperArm",
        "LeftHand",
        "RightUpperArm",
        "RightHand",
        "LeftUpperLeg",
        "LeftFoot",
        "RightUpperLeg",
        "RightFoot",
        "HeadHatSocket",
        "FaceGlassesSocket",
        "BackPackSocket",
        "LeftHandPropSocket",
        "RightHandPropSocket",
    ):
        assert required in node_names

    for fname in ("cfrd_dam_spillway.glb", "powerhouse_220kv.glb", "tay_stilt_house_nha_san.glb", "cultural_craft_pavilion.glb"):
        gltf, bin_blob = _parse_glb(MODELS_DIR / fname)
        min_y = min(float(pos[:, 1].min()) for _, _, pos, *_ in _iter_asset_primitives(gltf, bin_blob))
        assert min_y <= -4.45, f"{fname} should include deep grounding skirt (min_y={min_y})"


def test_vietnamese_tropical_botanical_assets_match_reference_specs() -> None:
    manifest = json.loads((MODELS_DIR / "asset_kit_manifest.json").read_text(encoding="utf-8"))
    by_file = {rec["file"]: rec for rec in manifest["assets"]}

    specs = {
        "vn_areca_betel_palm.glb": (650, 9.0, -1.9, {"RingedTrunkSkirt", "ArecaCrownshaftAndFronds", "BetelNutClusters"}),
        "vn_banana_grove_fruiting.glb": (1400, 4.9, -1.8, {"ClumpingPseudostemsAndSucker", "ArchingWindTornPaddleFronds", "BananaBunchAndCrimsonBell"}),
        "vn_livistona_fan_palm.glb": (1000, 6.8, -1.9, {"CrossHatchedTrunkSkirt", "PleatedFanFrondRosette"}),
        "vn_papaya_fruiting_tree.glb": (850, 4.1, -1.8, {"RingedPapayaTrunkSkirt", "CauliflorousPapayaCluster", "PalmateUmbrellaCanopy"}),
    }

    for fname, (min_tris, min_top_y, max_skirt_y, req_nodes) in specs.items():
        rec = by_file[fname]
        assert rec["triangles"] >= min_tris
        gltf, bin_blob = _parse_glb(MODELS_DIR / fname)
        assert req_nodes.issubset({n["name"] for n in gltf["nodes"]})

        min_y, max_y, max_wind = 1e9, -1e9, 0.0
        for _, _, pos, _, _, _, col, _ in _iter_asset_primitives(gltf, bin_blob):
            min_y = min(min_y, float(pos[:, 1].min()))
            max_y = max(max_y, float(pos[:, 1].max()))
            max_wind = max(max_wind, float(col[:, 1].max()))
        assert min_y <= max_skirt_y
        assert max_y >= min_top_y
        assert max_wind >= 0.85


def _assert_signboard_facing_plus_z(glb_name: str, node_name: str, sign_name: str, min_tris: int = 2) -> None:
    gltf, bin_blob = _parse_glb(MODELS_DIR / glb_name)
    node = {n["name"]: n for n in gltf["nodes"]}[node_name]
    prim = gltf["meshes"][node["mesh"]]["primitives"][0]
    pos = _read_accessor(gltf, bin_blob, prim["attributes"]["POSITION"])
    uv0 = _read_accessor(gltf, bin_blob, prim["attributes"]["TEXCOORD_0"])
    idx = _read_accessor(gltf, bin_blob, prim["indices"]).reshape(-1, 3)
    u0, v0, u1, v1 = SIGNBOARD_UV_RECTS[sign_name]

    matched = 0
    for tri in idx:
        tu = uv0[tri]
        if np.all((tu[:, 0] >= u0 - 1e-5) & (tu[:, 0] <= u1 + 1e-5) & (tu[:, 1] >= v0 - 1e-5) & (tu[:, 1] <= v1 + 1e-5)):
            matched += 1
            tp = pos[tri]
            cross = np.cross(tp[1] - tp[0], tp[2] - tp[0])
            assert cross[2] > 0.0, f"{glb_name}:{sign_name} must face +Z CCW"
            dx1, dy1 = tp[1][0] - tp[0][0], tp[1][1] - tp[0][1]
            du1, dv1 = tu[1][0] - tu[0][0], tu[1][1] - tu[0][1]
            dx2, dy2 = tp[2][0] - tp[0][0], tp[2][1] - tp[0][1]
            du2, dv2 = tu[2][0] - tu[0][0], tu[2][1] - tu[0][1]
            det = dx1 * dy2 - dy1 * dx2
            assert abs(det) > 1e-7
            dudx = (du1 * dy2 - dy1 * du2) / det
            dvdy = (dx1 * dv2 - dv1 * dx2) / det
            assert dudx > 0.0, f"{glb_name}:{sign_name} requires du/dx > 0 for glTF/glTFast unmirrored text"
            assert dvdy < 0.0, f"{glb_name}:{sign_name} requires dv/dy < 0 for glTF top-to-bottom UVs"
    assert matched >= min_tris, f"Expected >= {min_tris} signboard tris for {sign_name} in {glb_name}:{node_name}"


def test_m2_hero_landmarks_articulation_cutouts_and_signboards() -> None:
    expected_skirts = {
        "evn_powerhouse_342mw.glb": -14.45,
        "ruou_men_la_distillery.glb": -4.45,
        "tay_watermill_forge.glb": -6.45,
        "spillway_headworks_4bay.glb": -13.45,
    }
    for fname, max_min_y in expected_skirts.items():
        gltf, bin_blob = _parse_glb(MODELS_DIR / fname)
        min_y = min(float(pos[:, 1].min()) for _, _, pos, *_ in _iter_asset_primitives(gltf, bin_blob))
        assert min_y <= max_min_y, f"{fname} skirt min_y={min_y} > {max_min_y}"

    # 1. EVN Powerhouse nodes, perforated circular turbine pits, +Z signboard
    ph_gltf, ph_bin = _parse_glb(MODELS_DIR / "evn_powerhouse_342mw.glb")
    ph_nodes = {n["name"]: n for n in ph_gltf["nodes"]}
    for req_ph in (
        "PowerhouseTurbineHallInterior",
        "TailraceGantryCrane",
        "FrancisRotor_0",
        "FrancisRotor_1",
        "FrancisRotor_2",
        "IndoorBridgeCrane340T",
        "CrabTrolley",
        "HookBlock",
        "Cutaway_RoofHatchPivot",
        "Cutaway_ClerestoryPivot",
        "Cutaway_LowerFrontShutter",
        "DoorwaySocket",
        *(f"TakeoffSocket_U{u}_P{p}" for u in (1, 2, 3) for p in (0, 1, 2)),
    ):
        assert req_ph in ph_nodes
    assert np.allclose(ph_nodes["FrancisRotor_0"]["translation"], [-31.8, 0.0, 2.0])
    assert np.allclose(ph_nodes["FrancisRotor_1"]["translation"], [-5.4, 0.0, 2.0])
    assert np.allclose(ph_nodes["FrancisRotor_2"]["translation"], [21.0, 0.0, 2.0])
    assert np.allclose(ph_nodes["Cutaway_RoofHatchPivot"]["translation"], [-5.5, 26.6, -1.2])
    assert np.allclose(ph_nodes["Cutaway_ClerestoryPivot"]["translation"], [-5.5, 25.4, -1.2])
    assert np.allclose(ph_nodes["Cutaway_LowerFrontShutter"]["translation"], [-5.5, 19.2, 14.6])

    interior_prim = ph_gltf["meshes"][ph_nodes["PowerhouseTurbineHallInterior"]["mesh"]]["primitives"][0]
    int_pos = _read_accessor(ph_gltf, ph_bin, interior_prim["attributes"]["POSITION"])
    int_idx = _read_accessor(ph_gltf, ph_bin, interior_prim["indices"]).reshape(-1, 3)
    tris = int_pos[int_idx]
    centroids = tris.mean(axis=1)
    floor_band = (centroids[:, 1] >= 0.85) & (centroids[:, 1] <= 0.99)
    for ux in (-31.8, -5.4, 21.0):
        d2 = (centroids[:, 0] - ux) ** 2 + (centroids[:, 2] - 2.0) ** 2
        assert int(np.sum(floor_band & (d2 < 4.70**2))) == 0, f"Floor slab must be perforated around pit ux={ux}"
        assert int(np.sum((centroids[:, 1] >= 0.0) & (centroids[:, 1] <= 4.10) & (d2 < 3.55**2))) == 0, f"Stator bore must remain open at ux={ux}"

    # 2. Rượu Men Lá Distillery nodes + column-free front doorway
    dist_gltf, dist_bin = _parse_glb(MODELS_DIR / "ruou_men_la_distillery.glb")
    dist_nodes = {n["name"]: n for n in dist_gltf["nodes"]}
    for req_d in (
        "Cutaway_MonitorThatchRoof",
        "LanternPivot_0",
        "LanternPivot_1",
        "SteamEmitterSocket_0",
        "SteamEmitterSocket_1",
        "DistillerStandSocket",
        "DoorwaySocket",
        "TastingSocket",
    ):
        assert req_d in dist_nodes
    dist_prim = dist_gltf["meshes"][dist_nodes["RuouMenLaDistilleryRoot"]["mesh"]]["primitives"][0]
    dp = _read_accessor(dist_gltf, dist_bin, dist_prim["attributes"]["POSITION"])
    dix = _read_accessor(dist_gltf, dist_bin, dist_prim["indices"]).reshape(-1, 3)
    dc = dp[dix].mean(axis=1)
    center_post_zone = (np.abs(dc[:, 0]) < 1.5) & (dc[:, 2] >= 3.10) & (dc[:, 2] <= 3.55) & (dc[:, 1] >= 0.55) & (dc[:, 1] <= 2.75)
    assert int(np.sum(center_post_zone)) == 0, "Front post line z=3.3 must have zero center column in |x|<1.5m"

    # 3. Tày Watermill & Forge full coupled kinematic node hierarchy + translations
    wm_gltf, _ = _parse_glb(MODELS_DIR / "tay_watermill_forge.glb")
    wm_nodes = {n["name"]: n for n in wm_gltf["nodes"]}
    wm_expected_pos = {
        "SluiceGateLeaf": (-3.65, 4.907, -3.55),
        "SluiceHandwheel": (-3.13, 5.46, -3.49),
        "FlumeWaterSheet": (-3.65, 3.92, -2.14),
        "MillWheelRotor": (-3.65, 2.08, -0.55),
        "MainDriveShaft": (0.0, 2.08, -0.55),
        "DriveGear": (-1.82, 0.0, 0.0),
        "SawPinionCountershaft": (-1.82, 1.264, -0.55),
        "SawZCrankWheel": (-1.6, 1.264, 0.2),
        "SawPitmanRod": (-1.6, 1.894, 0.2),
        "SawFrameSash": (0.0, 2.284, 0.2),
        "SawLogCarriage": (-1.04, 0.8, -0.64),
        "SawRatchetWheel": (-0.54, 0.88, 0.2),
        "SawFeedPawl": (-0.54, 1.18, 0.06),
        "BellowsSubShaft": (2.08, 1.12, -0.55),
        "BellowsLeftLeaf": (1.76, 0.88, -1.56),
        "BellowsRightLeaf": (2.4, 0.88, -1.56),
        "BellowsLeftPitmanRod": (1.76, 1.04, -0.66),
        "BellowsRightPitmanRod": (2.4, 1.12, -0.66),
        "BellowsLeftAccordion": (1.76, 0.7, -1.14),
        "BellowsRightAccordion": (2.4, 0.7, -1.14),
        "ForgeCamShaft": (3.12, 1.072, -0.55),
        "TripHammerHelve": (3.55, 1.28, -1.15),
        "HearthEmberCore": (3.35, 0.96, -1.56),
        "HotIronBillet": (3.55, 0.925, 0.45),
        "Cutaway_RoofFrontFlap": (1.46, 5.76, -0.3),
        "Cutaway_ShutterWest": (-2.55, 2.04, 2.52),
        "Cutaway_ShutterEast": (-0.52, 3.56, 2.52),
        "Cutaway_FrontPostsFade": (0.5, 3.68, 2.52),
        "BlacksmithStandSocket": (3.55, 0.24, 1.22),
    }
    for n_name, exp_t in wm_expected_pos.items():
        assert n_name in wm_nodes
        assert np.allclose(wm_nodes[n_name].get("translation", [0.0, 0.0, 0.0]), exp_t, atol=1e-4)
    assert "FlumePourJet" in wm_nodes

    # 4. Spillway Headworks 4-bay nodes & radial gates
    sp_gltf, _ = _parse_glb(MODELS_DIR / "spillway_headworks_4bay.glb")
    sp_nodes = {n["name"]: n for n in sp_gltf["nodes"]}
    assert "SpillwayGantryCrane" in sp_nodes
    for b_idx, bx in enumerate((-27.9, -9.3, 9.3, 27.9)):
        gname = f"RadialGate_{b_idx}"
        assert gname in sp_nodes
        assert np.isclose(sp_nodes[gname]["translation"][0], bx, atol=1e-4)

    # 5. All +Z Vietnamese calligraphy signboards respect unmirrored glTF<->glTFast UV orientation
    _assert_signboard_facing_plus_z("evn_powerhouse_342mw.glb", "Cutaway_RoofHatchPivot", "sign_evn_powerhouse", 2)
    _assert_signboard_facing_plus_z("tay_watermill_forge.glb", "TayWatermillForgeRoot", "sign_tay_watermill_forge", 2)
    _assert_signboard_facing_plus_z("ruou_men_la_distillery.glb", "RuouMenLaDistilleryRoot", "sign_ruou_men_la", 2)
    _assert_signboard_facing_plus_z("ruou_men_la_distillery.glb", "RuouMenLaDistilleryRoot", "sign_ruou_jar_diamond", 18)


def _count_glb_tris(gltf: dict[str, Any], bin_blob: bytes) -> int:
    return sum(int(idx.shape[0]) // 3 for *_, idx in _iter_asset_primitives(gltf, bin_blob))


def test_m3_villager_and_headgear_props_pack() -> None:
    char_gltf, char_bin = _parse_glb(MODELS_DIR / "character_ghibli_villager_base.glb")
    assert len(char_gltf["nodes"]) == 41
    char_min_y = min(float(pos[:, 1].min()) for _, _, pos, *_ in _iter_asset_primitives(char_gltf, char_bin))
    assert abs(char_min_y) <= 1e-4, f"Villager soles must sit flush at y=0.000m (got {char_min_y})"

    cloth_nodes = set(CLOTH_SWAY_ALLOWED_NODES["character_ghibli_villager_base.glb"])
    for node, _, _, _, _, uv1, col, _ in _iter_asset_primitives(char_gltf, char_bin):
        assert float(np.max(col[:, 2])) == 0.0, f"{node['name']} must have sss=0"
        assert float(np.max(col[:, 3])) == 0.0, f"{node['name']} must have nightGlow=0"
        assert np.allclose(uv1[:, 1], 0.0), f"{node['name']} TEXCOORD_1.y must be 0.0"
        if node["name"] in cloth_nodes:
            assert 0.0 < float(np.max(col[:, 1])) <= 0.30
        else:
            assert float(np.max(col[:, 1])) == 0.0, f"Solid body node {node['name']} must have windWeight=0"

    pack_gltf, pack_bin = _parse_glb(MODELS_DIR / "character_headgear_props_pack.glb")
    pack_nodes = {n["name"]: n for n in pack_gltf["nodes"]}
    expected_sockets = {
        "HeadHatSocket": {"Hat_NonLa", "Hat_DaoTurban", "Hat_DaoCrown", "Hat_TayIndigoScarf", "Hat_HardHat"},
        "BackPackSocket": {"Prop_GuiTeaBasket"},
        "HandPropSocket": {
            "Prop_NightLantern",
            "Prop_DanTinh",
            "Prop_ForgeHammer",
            "Prop_BambooFishingRod",
            "Prop_TeaPaddle",
            "Prop_WineLadle",
        },
    }
    for sock_name, child_names in expected_sockets.items():
        assert sock_name in pack_nodes
        actual_children = {pack_gltf["nodes"][c]["name"] for c in pack_nodes[sock_name].get("children", [])}
        assert child_names.issubset(actual_children), f"{sock_name} missing {child_names - actual_children}"
        assert np.allclose(pack_nodes[sock_name].get("translation", [0.0, 0.0, 0.0]), 0.0)
        for cname in child_names:
            assert np.allclose(pack_nodes[cname].get("translation", [0.0, 0.0, 0.0]), 0.0)

    for node, _, _, _, _, _, col, _ in _iter_asset_primitives(pack_gltf, pack_bin):
        if node["name"] == "Prop_NightLantern":
            assert np.isclose(float(np.max(col[:, 3])), 0.96, atol=1e-3), "Prop_NightLantern requires COLOR_0.a == 0.96"
        else:
            assert float(np.max(col[:, 3])) == 0.0


def test_m3_seven_articulated_fauna_glbs() -> None:
    specs: dict[str, tuple[int, int, set[str], bool]] = {
        "fauna_water_buffalo.glb": (
            650,
            950,
            {"WaterBuffaloRoot", "HeadPivot", "TailPivot", "FrontLegL", "FrontLegR", "BackLegL", "BackLegR", "EgretPerchSocket"},
            True,
        ),
        "fauna_bac_ha_dog.glb": (
            400,
            650,
            {"BacHaDogRoot", "HeadPivot", "TailPivot", "LegFL", "LegFR", "LegBL", "LegBR"},
            True,
        ),
        "fauna_tonkin_monkey.glb": (
            420,
            680,
            {"TonkinMonkeyRoot", "HeadPivot", "TailPivot", "ArmL", "ArmR", "LegL", "LegR"},
            True,
        ),
        "fauna_mountain_egret.glb": (
            320,
            520,
            {"MountainEgretRoot", "NeckPivot", "WingLeft", "WingRight"},
            True,
        ),
        "fauna_river_swallow.glb": (
            160,
            280,
            {"RiverSwallowRoot", "WingLeft", "WingRight", "TailFork"},
            False,
        ),
        "fauna_stream_duck.glb": (
            220,
            380,
            {"StreamDuckRoot", "HeadPivot", "WingLeft", "WingRight"},
            True,
        ),
        "fauna_papilio_butterfly.glb": (
            60,
            120,
            {"PapilioButterflyRoot", "WingLeft", "WingRight"},
            False,
        ),
    }

    for fname, (min_tris, max_tris, req_nodes, expect_grounded_y0) in specs.items():
        gltf, bin_blob = _parse_glb(MODELS_DIR / fname)
        tris = _count_glb_tris(gltf, bin_blob)
        assert min_tris <= tris <= max_tris, f"{fname} tris={tris} outside [{min_tris}, {max_tris}]"
        nodes = {n["name"]: n for n in gltf["nodes"]}
        assert req_nodes.issubset(nodes.keys()), f"{fname} missing {req_nodes - nodes.keys()}"

        min_y = min(float(pos[:, 1].min()) for _, _, pos, *_ in _iter_asset_primitives(gltf, bin_blob))
        if expect_grounded_y0:
            assert abs(min_y) <= 1e-3, f"{fname} expected feet/hull grounded at y=0.000m (got {min_y})"

        for node, _, pos, _, _, _, col, _ in _iter_asset_primitives(gltf, bin_blob):
            assert float(np.max(col[:, 3])) == 0.0, f"{fname}:{node['name']} must have COLOR_0.a == 0.0"
            assert float(np.max(col[:, 1])) == 0.0, f"{fname}:{node['name']} must have windWeight == 0.0"
            if fname == "fauna_papilio_butterfly.glb" and node["name"] in ("WingLeft", "WingRight"):
                assert np.allclose(node.get("translation", [0.0, 0.0, 0.0]), 0.0), "Butterfly wing must hinge at (0,0,0)"
                assert float(np.min(np.abs(pos[:, 0]))) <= 1e-4, "Butterfly wing hinge edge must touch x=0"
                assert np.allclose(col[:, 2], 0.65, atol=1e-4), "Butterfly wings require COLOR_0.b == 0.65"

        if fname == "fauna_water_buffalo.glb":
            assert "mesh" not in nodes["EgretPerchSocket"], "EgretPerchSocket must be an empty attach socket"


def test_m3_wake_free_watercraft_and_centered_scooter() -> None:
    # 1. Centered-wheel mountain scooter
    sc_gltf, sc_bin = _parse_glb(MODELS_DIR / "vehicle_mountain_scooter.glb")
    sc_tris = _count_glb_tris(sc_gltf, sc_bin)
    assert 600 <= sc_tris <= 950, f"Scooter tris={sc_tris} outside [600, 950]"
    sc_nodes = {n["name"]: n for n in sc_gltf["nodes"]}
    for req in ("MountainScooterRoot", "WheelFront", "WheelRear", "SteeringFork", "HeadlightCone", "RiderSeatSocket"):
        assert req in sc_nodes
    assert "mesh" not in sc_nodes["RiderSeatSocket"]
    sc_min_y = min(float(pos[:, 1].min()) for _, _, pos, *_ in _iter_asset_primitives(sc_gltf, sc_bin))
    assert abs(sc_min_y) <= 1e-4, f"Scooter tires must touch y=0.000m (got {sc_min_y})"

    for node, _, pos, _, _, _, col, _ in _iter_asset_primitives(sc_gltf, sc_bin):
        if node["name"] in ("WheelFront", "WheelRear"):
            assert abs(node.get("translation", [0.0, 0.0, 0.0])[0]) <= 1e-6, f"{node['name']} translation.x must be 0.0"
            assert abs(float(pos[:, 0].mean())) <= 1e-4, f"{node['name']} mean x must be centered at 0.0"
            assert abs(float(pos[:, 0].min() + pos[:, 0].max())) <= 1e-4, f"{node['name']} must be X-symmetric"
        if node["name"] == "HeadlightCone":
            assert np.isclose(float(np.max(col[:, 3])), 0.94, atol=1e-3), "HeadlightCone requires COLOR_0.a == 0.94"

    # 2. Strictly ZERO static wake geometry across ALL watercraft GLBs
    for boat_fname in ("boat_hao_nam_cruiser.glb", "boat_wooden_sampan.glb", "vehicle_wooden_motorboat.glb"):
        b_gltf, b_bin = _parse_glb(MODELS_DIR / boat_fname)
        for node in b_gltf["nodes"]:
            lname = node["name"].lower()
            assert "wake" not in lname and "foam" not in lname, f"Forbidden static wake node in {boat_fname}: {node['name']}"
        for node, _, pos, nrm, _, _, _, idx in _iter_asset_primitives(b_gltf, b_bin):
            tris = idx.reshape(-1, 3)
            flat_up_water = [
                t for t in tris
                if np.all(np.abs(pos[t, 1]) <= 0.04) and np.all(nrm[t, 1] > 0.95)
            ]
            assert len(flat_up_water) == 0, f"Forbidden flat water-plane wake quads in {boat_fname}:{node['name']}"

    # 3. Hao Nam tourist cruiser
    cr_gltf, cr_bin = _parse_glb(MODELS_DIR / "boat_hao_nam_cruiser.glb")
    cr_tris = _count_glb_tris(cr_gltf, cr_bin)
    assert 850 <= cr_tris <= 1300, f"Cruiser tris={cr_tris} outside [850, 1300]"
    cr_nodes = {n["name"]: n for n in cr_gltf["nodes"]}
    for req in ("HaoNamCruiserRoot", "HelmWheel", "PropellerShaft", "FlagPivot"):
        assert req in cr_nodes
    cr_min_y = min(float(pos[:, 1].min()) for _, _, pos, *_ in _iter_asset_primitives(cr_gltf, cr_bin))
    assert -0.86 <= cr_min_y <= -0.84, f"Cruiser keel expected around -0.85m (got {cr_min_y})"
    _assert_signboard_facing_plus_z("boat_hao_nam_cruiser.glb", "HaoNamCruiserRoot", "sign_du_lich_na_hang", 2)

    # 4. Wooden sampan
    sa_gltf, sa_bin = _parse_glb(MODELS_DIR / "boat_wooden_sampan.glb")
    sa_tris = _count_glb_tris(sa_gltf, sa_bin)
    assert 450 <= sa_tris <= 750, f"Sampan tris={sa_tris} outside [450, 750]"
    sa_nodes = {n["name"]: n for n in sa_gltf["nodes"]}
    for req in ("WoodenSampanRoot", "SternOarPivot", "LanternSocket"):
        assert req in sa_nodes
    assert "mesh" not in sa_nodes["LanternSocket"]
    sa_min_y = min(float(pos[:, 1].min()) for _, _, pos, *_ in _iter_asset_primitives(sa_gltf, sa_bin))
    assert sa_min_y <= -0.33, f"Sampan keel expected submerged <= -0.33m (got {sa_min_y})"
