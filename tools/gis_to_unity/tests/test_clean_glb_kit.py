from __future__ import annotations

import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[3]
MODELS_DIR = REPO_ROOT / "unity_client" / "Assets" / "_FreeGuy" / "Art" / "Models"
ATLAS_PATH = REPO_ROOT / "unity_client" / "Assets" / "_FreeGuy" / "Art" / "Textures" / "KazuoOgaPaletteAtlas.png"
WEB_KIT_DIR = REPO_ROOT / "frontend" / "public" / "ghibli-kit"
WEB_ATLAS_PATH = WEB_KIT_DIR / "KazuoOgaPaletteAtlas.png"

NEW_GHIBLI_SHARED_ASSETS: dict[str, tuple[int, int]] = {
    "ghibli_daylily_clump.glb": (420, 680),
    "ghibli_sunflower_cluster.glb": (520, 800),
    "ghibli_poppy_cosmos_tapestry.glb": (650, 950),
    "ghibli_weeping_willow.glb": (950, 1400),
    "ghibli_slender_cypress.glb": (580, 850),
    "ghibli_rice_seedling_row.glb": (360, 520),
    "ghibli_countryside_utility_pole.glb": (420, 620),
    "ghibli_flower_pond_islet_and_steps.glb": (580, 850),
    "vn_areca_betel_palm.glb": (580, 850),
    "vn_banana_grove_fruiting.glb": (1250, 1900),
    "vn_livistona_fan_palm.glb": (950, 1450),
    "vn_papaya_fruiting_tree.glb": (850, 1350),
}


def _ensure_generated_kit() -> None:
    unity_manifest = MODELS_DIR / "asset_kit_manifest.json"
    web_manifest = WEB_KIT_DIR / "asset_kit_manifest.json"
    need_regen = not (unity_manifest.exists() and web_manifest.exists() and ATLAS_PATH.exists() and WEB_ATLAS_PATH.exists())
    if not need_regen:
        manifest_data = json.loads(unity_manifest.read_text(encoding="utf-8"))
        if len(manifest_data.get("assets", [])) < 27:
            need_regen = True
    if need_regen:
        from tools.dcc_blender.generate_clean_glb_kit import main as generate_kit

        assert generate_kit() == 0


def _parse_glb(path: Path) -> tuple[dict, bytes]:
    raw = path.read_bytes()
    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    assert magic == 0x46546C67, f"{path.name}: invalid GLB magic {hex(magic)}"
    assert version == 2, f"{path.name}: expected glTF 2.0, got {version}"
    assert total_len == len(raw), f"{path.name}: header len {total_len} != actual {len(raw)}"

    json_len, json_type = struct.unpack_from("<II", raw, 12)
    assert json_type == 0x4E4F534A, f"{path.name}: expected JSON chunk"
    gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))

    bin_offset = 20 + json_len
    bin_len, bin_type = struct.unpack_from("<II", raw, bin_offset)
    assert bin_type == 0x004E4942, f"{path.name}: expected BIN chunk"
    bin_bytes = raw[bin_offset + 8 : bin_offset + 8 + bin_len]
    return gltf, bin_bytes


def _read_accessor_f32(gltf: dict, bin_bytes: bytes, acc_idx: int, cols: int) -> np.ndarray:
    acc = gltf["accessors"][acc_idx]
    assert acc["componentType"] == 5126
    bv = gltf["bufferViews"][acc["bufferView"]]
    offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    arr = np.frombuffer(bin_bytes, dtype=np.float32, count=acc["count"] * cols, offset=offset)
    return arr.reshape((acc["count"], cols))


def _read_accessor_u16(gltf: dict, bin_bytes: bytes, acc_idx: int) -> np.ndarray:
    acc = gltf["accessors"][acc_idx]
    assert acc["componentType"] == 5123
    bv = gltf["bufferViews"][acc["bufferView"]]
    offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return np.frombuffer(bin_bytes, dtype=np.uint16, count=acc["count"], offset=offset)


def test_clean_glb_kit_binary_headers_dual_engine_mirroring_and_refs() -> None:
    _ensure_generated_kit()

    assert ATLAS_PATH.exists()
    assert WEB_ATLAS_PATH.exists()
    assert ATLAS_PATH.read_bytes() == WEB_ATLAS_PATH.read_bytes()
    with Image.open(ATLAS_PATH) as img:
        assert img.size == (512, 512)
        assert img.mode == "RGBA"

    unity_manifest = json.loads((MODELS_DIR / "asset_kit_manifest.json").read_text(encoding="utf-8"))
    web_manifest = json.loads((WEB_KIT_DIR / "asset_kit_manifest.json").read_text(encoding="utf-8"))
    assert unity_manifest == web_manifest
    assert len(unity_manifest["assets"]) == 27

    refs_root = REPO_ROOT / "docs" / "na_hang_ghibli_refs"
    for entry in unity_manifest["assets"]:
        unity_glb = MODELS_DIR / entry["file"]
        web_glb = WEB_KIT_DIR / entry["file"]
        assert unity_glb.exists(), f"Missing Unity GLB {unity_glb}"
        assert web_glb.exists(), f"Missing Web GLB {web_glb}"
        assert entry["reference_photo_dir"].startswith("docs/na_hang_ghibli_refs/")
        if refs_root.is_dir():
            ref_dir = REPO_ROOT / entry["reference_photo_dir"]
            assert ref_dir.is_dir(), f"Missing reference photo directory {ref_dir}"

        u_gltf, u_bin = _parse_glb(unity_glb)
        w_gltf, w_bin = _parse_glb(web_glb)
        assert len(u_bin) > 0
        # Exact same binary vertex/normal/UV/COLOR_0/index payload in both Unity and Three.js!
        assert u_bin == w_bin, f"{entry['file']}: Unity vs Web BIN chunk mismatch"
        assert [n["name"] for n in u_gltf["nodes"]] == [n["name"] for n in w_gltf["nodes"]]

        # Relative image URI resolves cleanly on disk in both Unity Art/Models and Web public/ghibli-kit
        u_img = (unity_glb.parent / u_gltf["images"][0]["uri"]).resolve()
        w_img = (web_glb.parent / w_gltf["images"][0]["uri"]).resolve()
        assert u_img.is_file(), f"Broken Unity atlas URI in {unity_glb}: {u_img}"
        assert w_img.is_file(), f"Broken Web atlas URI in {web_glb}: {w_img}"

        total_tris = 0
        for mesh in u_gltf["meshes"]:
            for prim in mesh["primitives"]:
                attrs = prim["attributes"]
                assert {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"}.issubset(attrs.keys())
                pos = _read_accessor_f32(u_gltf, u_bin, attrs["POSITION"], 3)
                nrm = _read_accessor_f32(u_gltf, u_bin, attrs["NORMAL"], 3)
                uvs = _read_accessor_f32(u_gltf, u_bin, attrs["TEXCOORD_0"], 2)
                col = _read_accessor_f32(u_gltf, u_bin, attrs["COLOR_0"], 4)
                idx = _read_accessor_u16(u_gltf, u_bin, prim["indices"])

                assert np.all(np.isfinite(pos))
                assert np.all(np.isfinite(nrm))
                nrm_len = np.linalg.norm(nrm, axis=1)
                assert np.all((nrm_len >= 0.995) & (nrm_len <= 1.005)), f"{entry['file']}: non-unit normals"
                assert np.all((uvs >= 0.0) & (uvs <= 1.0)), f"{entry['file']}: UVs out of [0, 1]"
                assert np.all((col >= 0.0) & (col <= 1.0)), f"{entry['file']}: COLOR_0 out of [0, 1]"
                assert len(idx) % 3 == 0 and int(idx.max()) < len(pos)
                total_tris += len(idx) // 3

        assert total_tris == entry["triangles"]
        for mat in u_gltf["materials"]:
            pbr = mat["pbrMetallicRoughness"]
            assert pbr["roughnessFactor"] >= 0.74
            assert pbr["metallicFactor"] <= 0.08


def test_palette_atlas_gltf_uv_swatch_accuracy() -> None:
    _ensure_generated_kit()
    from tools.dcc_blender.generate_clean_glb_kit import (
        BOTANICAL_SUB_SWATCHES,
        PALETTE_SWATCHES,
        SWATCH_UV_LOOKUP,
        _hex_to_rgb01,
    )

    atlas = np.asarray(Image.open(ATLAS_PATH).convert("RGB"), dtype=np.float32) / 255.0
    all_swatches = list(PALETTE_SWATCHES) + [(name, hx) for name, hx, *_ in BOTANICAL_SUB_SWATCHES]
    for name, hex_code in all_swatches:
        u, v = SWATCH_UV_LOOKUP[name]
        px = int(u * 512)
        py = int(v * 512)
        sampled = atlas[py, px]
        expected = np.asarray(_hex_to_rgb01(hex_code), dtype=np.float32)
        assert np.max(np.abs(sampled - expected)) < 0.08, f"Swatch {name} UV ({u:.3f}, {v:.3f}) color mismatch"


def test_shared_ghibli_botanical_and_countryside_assets_contracts() -> None:
    _ensure_generated_kit()
    manifest = json.loads((MODELS_DIR / "asset_kit_manifest.json").read_text(encoding="utf-8"))
    by_file = {entry["file"]: entry for entry in manifest["assets"]}

    for fname, (tri_min, tri_max) in NEW_GHIBLI_SHARED_ASSETS.items():
        assert fname in by_file, f"Missing {fname} in asset_kit_manifest.json"
        tris = by_file[fname]["triangles"]
        assert tri_min <= tris <= tri_max, f"{fname}: triangles={tris} outside target [{tri_min}, {tri_max}]"

        gltf, bin_bytes = _parse_glb(WEB_KIT_DIR / fname)
        all_pos = []
        all_col = []
        for mesh in gltf["meshes"]:
            for prim in mesh["primitives"]:
                at = prim["attributes"]
                all_pos.append(_read_accessor_f32(gltf, bin_bytes, at["POSITION"], 3))
                all_col.append(_read_accessor_f32(gltf, bin_bytes, at["COLOR_0"], 4))
        pos = np.vstack(all_pos)
        col = np.vstack(all_col)

        # Non-emissive G == 0.0 safety so Unity GhibliGouacheLit never triggers false night window glow
        assert float(np.max(col[:, 1])) == 0.0, f"{fname}: expected COLOR_0.g == 0.0 on non-emissive surfaces"
        assert float(np.min(col[:, 0])) >= 0.35, f"{fname}: AO too dark"

        if fname == "ghibli_countryside_utility_pole.glb":
            # Rigid wooden utility pole: zero wind flutter + WireSocket_0..2 child nodes + -2.5m embed
            assert float(np.max(col[:, 3])) == 0.0
            node_map = {n["name"]: n for n in gltf["nodes"]}
            for sock in ("WireSocket_0", "WireSocket_1", "WireSocket_2"):
                assert sock in node_map, f"Missing {sock} on utility pole"
                assert "translation" in node_map[sock] and node_map[sock]["translation"][1] > 6.0
            assert float(np.min(pos[:, 1])) <= -2.45
            assert float(np.max(pos[:, 1])) >= 7.75
        else:
            # Botanical / turf-blossom assets: grounded roots have flutter == 0, upper fronds/petals sway >= 0.85
            grounded_mask = pos[:, 1] <= 0.0
            if np.any(grounded_mask):
                assert float(np.max(col[grounded_mask, 3])) == 0.0, f"{fname}: grounded base vertices must lock tipFlutter=0"
            assert float(np.max(col[:, 3])) >= 0.85, f"{fname}: upper petals/fronds missing high tipFlutter weight"

    # Verify required subterranean / submerged skirts on willow, Areca palm (cypress replacement), pond islet & Vietnamese tropical trees
    for fname, req_skirt_y in (
        ("ghibli_weeping_willow.glb", -2.45),
        ("ghibli_slender_cypress.glb", -1.95),
        ("ghibli_flower_pond_islet_and_steps.glb", -1.95),
        ("vn_areca_betel_palm.glb", -1.95),
        ("vn_banana_grove_fruiting.glb", -1.80),
        ("vn_livistona_fan_palm.glb", -1.95),
        ("vn_papaya_fruiting_tree.glb", -1.80),
    ):
        gltf, _ = _parse_glb(MODELS_DIR / fname)
        min_ys = [acc["min"][1] for acc in gltf["accessors"] if "min" in acc and len(acc["min"]) == 3]
        assert min(min_ys) <= req_skirt_y, f"{fname}: missing ground/water skirt <= {req_skirt_y}m (got {min(min_ys)})"


def test_vietnamese_tropical_trees_botanical_silhouettes_and_swatches() -> None:
    _ensure_generated_kit()
    from tools.dcc_blender.generate_clean_glb_kit import SWATCH_UV_HALF_EXTENT, SWATCH_UV_LOOKUP

    def _has_swatch_uv(gltf: dict, bin_bytes: bytes, swatch_name: str) -> bool:
        target_u, target_v = SWATCH_UV_LOOKUP[swatch_name]
        tol_u, tol_v = SWATCH_UV_HALF_EXTENT[swatch_name]
        for mesh in gltf["meshes"]:
            for prim in mesh["primitives"]:
                uvs = _read_accessor_f32(gltf, bin_bytes, prim["attributes"]["TEXCOORD_0"], 2)
                hit = (np.abs(uvs[:, 0] - target_u) <= tol_u * 1.05) & (np.abs(uvs[:, 1] - target_v) <= tol_v * 1.05)
                if np.any(hit):
                    return True
        return False

    def _height_and_max_flutter(fname: str) -> tuple[float, float, set[str], dict, bytes]:
        gltf, bin_bytes = _parse_glb(MODELS_DIR / fname)
        pos = np.vstack([_read_accessor_f32(gltf, bin_bytes, p["attributes"]["POSITION"], 3) for m in gltf["meshes"] for p in m["primitives"]])
        col = np.vstack([_read_accessor_f32(gltf, bin_bytes, p["attributes"]["COLOR_0"], 4) for m in gltf["meshes"] for p in m["primitives"]])
        nodes = {n["name"] for n in gltf["nodes"]}
        return float(np.max(pos[:, 1])), float(np.max(col[:, 3])), nodes, gltf, bin_bytes

    # 1. In-place Cây Cau replacement for ghibli_slender_cypress.glb + canonical vn_areca_betel_palm.glb (7.5m-11m)
    cyp_h, cyp_flut, cyp_nodes, cyp_gltf, cyp_bin = _height_and_max_flutter("ghibli_slender_cypress.glb")
    areca_h, areca_flut, areca_nodes, areca_gltf, areca_bin = _height_and_max_flutter("vn_areca_betel_palm.glb")
    assert cyp_bin == areca_bin, "ghibli_slender_cypress.glb must match Vietnamese Cây Cau binary geometry 1:1"
    assert 7.5 <= areca_h <= 11.0
    assert cyp_flut >= 0.98 and areca_flut >= 0.98
    assert {"ArecaCrownshaftAndFronds", "BetelNutClusters"}.issubset(cyp_nodes)
    assert {"RingedTrunkSkirt", "ArecaCrownshaftAndFronds", "BetelNutClusters"}.issubset(areca_nodes)
    assert _has_swatch_uv(areca_gltf, areca_bin, "daylily_orange")

    # 2. Bụi Chuối Việt Nam (vn_banana_grove_fruiting.glb): clumping stems, wind-torn fronds (tipFlutter=1.0), buồng chuối & crimson bắp chuối
    ban_h, ban_flut, ban_nodes, ban_gltf, ban_bin = _height_and_max_flutter("vn_banana_grove_fruiting.glb")
    assert 4.8 <= ban_h <= 6.2
    assert np.isclose(ban_flut, 1.0, atol=1e-4)
    assert {
        "ClumpingPseudostemsAndSucker",
        "ArchingWindTornPaddleFronds",
        "BananaBunchAndCrimsonBell",
    }.issubset(ban_nodes)
    assert _has_swatch_uv(ban_gltf, ban_bin, "dao_crimson_trim"), "Missing crimson bắp chuối swatch"
    assert _has_swatch_uv(ban_gltf, ban_bin, "sunflower_gold"), "Missing golden banana hand swatch"
    assert _has_swatch_uv(ban_gltf, ban_bin, "backlit_foliage"), "Missing pale-chartreuse banana midrib swatch"

    # 3. Cây Cọ Tuyên Quang (vn_livistona_fan_palm.glb): 5.5m-8.0m cross-hatched dark-teak trunk + 16 pleated fan fronds
    co_h, co_flut, co_nodes, co_gltf, co_bin = _height_and_max_flutter("vn_livistona_fan_palm.glb")
    assert 5.5 <= co_h <= 8.0
    assert np.isclose(co_flut, 1.0, atol=1e-4)
    assert {"CrossHatchedTrunkSkirt", "PleatedFanFrondRosette"}.issubset(co_nodes)
    assert _has_swatch_uv(co_gltf, co_bin, "dark_teak_timber")

    # 4. Cây Đu Đủ Vườn Nhà (vn_papaya_fruiting_tree.glb): 3.6m-4.8m trunk + 7-lobed palmate umbrella + amber/ochre papayas
    pap_h, pap_flut, pap_nodes, pap_gltf, pap_bin = _height_and_max_flutter("vn_papaya_fruiting_tree.glb")
    assert 3.6 <= pap_h <= 4.8
    assert np.isclose(pap_flut, 1.0, atol=1e-4)
    assert {
        "RingedPapayaTrunkSkirt",
        "CauliflorousPapayaCluster",
        "PalmateUmbrellaCanopy",
    }.issubset(pap_nodes)
    assert _has_swatch_uv(pap_gltf, pap_bin, "lantern_amber")
    assert _has_swatch_uv(pap_gltf, pap_bin, "industrial_ochre")


def test_humanoid_sockets_articulated_nodes_and_foundation_skirts() -> None:
    _ensure_generated_kit()
    # Verify Humanoid rig & 7D appearance sockets on villager base
    villager_gltf, _ = _parse_glb(MODELS_DIR / "character_ghibli_villager_base.glb")
    villager_nodes = {n["name"] for n in villager_gltf["nodes"]}
    for required_bone in (
        "Hips",
        "Spine",
        "Chest",
        "Neck",
        "Head",
        "LeftUpperArm",
        "RightUpperArm",
        "LeftUpperLeg",
        "RightUpperLeg",
        "HeadHatSocket",
        "FaceGlassesSocket",
        "RightHandPropSocket",
        "HeadscarfTail_0",
        "ApronHem_0",
    ):
        assert required_bone in villager_nodes, f"Missing Humanoid/socket node {required_bone}"

    # Verify articulated rotor/wheel/gate child nodes
    dam_gltf, _ = _parse_glb(MODELS_DIR / "cfrd_dam_spillway.glb")
    assert {"RadialGateArm_0", "RadialGateArm_1", "RadialGateArm_2", "RadialGateArm_3"}.issubset(
        {n["name"] for n in dam_gltf["nodes"]}
    )

    scooter_gltf, _ = _parse_glb(MODELS_DIR / "vehicle_mountain_scooter.glb")
    assert {"WheelFront", "WheelRear", "SteeringFork", "HeadlightCone"}.issubset(
        {n["name"] for n in scooter_gltf["nodes"]}
    )

    # Verify -4.5m architectural foundation skirts on hillside structures
    for arch_glb in (
        "tay_stilt_house_nha_san.glb",
        "powerhouse_220kv.glb",
        "gam_river_bridge.glb",
        "cultural_craft_pavilion.glb",
    ):
        gltf, _ = _parse_glb(MODELS_DIR / arch_glb)
        min_ys = [acc["min"][1] for acc in gltf["accessors"] if "min" in acc and len(acc["min"]) == 3]
        assert min(min_ys) <= -4.45, f"{arch_glb} missing -4.5m foundation skirt (min_y={min(min_ys)})"
