from __future__ import annotations

import json
import struct
from pathlib import Path

from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[3]
MODELS_DIR = REPO_ROOT / "unity_client" / "Assets" / "_FreeGuy" / "Art" / "Models"
ATLAS_PATH = REPO_ROOT / "unity_client" / "Assets" / "_FreeGuy" / "Art" / "Textures" / "KazuoOgaPaletteAtlas.png"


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


def test_clean_glb_kit_binary_headers_materials_and_refs() -> None:
    if not (MODELS_DIR / "asset_kit_manifest.json").exists():
        from tools.dcc_blender.generate_clean_glb_kit import main as generate_kit

        assert generate_kit() == 0

    assert ATLAS_PATH.exists()
    with Image.open(ATLAS_PATH) as img:
        assert img.size == (512, 512)
        assert img.mode == "RGBA"

    manifest = json.loads((MODELS_DIR / "asset_kit_manifest.json").read_text(encoding="utf-8"))
    assert len(manifest["assets"]) == 15

    refs_root = REPO_ROOT / "docs" / "na_hang_ghibli_refs"
    for entry in manifest["assets"]:
        glb_path = MODELS_DIR / entry["file"]
        assert glb_path.exists(), f"Missing {glb_path}"
        assert entry["reference_photo_dir"].startswith("docs/na_hang_ghibli_refs/")
        if refs_root.is_dir():
            ref_dir = REPO_ROOT / entry["reference_photo_dir"]
            assert ref_dir.is_dir(), f"Missing reference photo directory {ref_dir}"

        gltf, bin_bytes = _parse_glb(glb_path)
        assert len(bin_bytes) > 0
        for mat in gltf["materials"]:
            pbr = mat["pbrMetallicRoughness"]
            assert pbr["roughnessFactor"] >= 0.74
            assert pbr["metallicFactor"] <= 0.08


def test_humanoid_sockets_articulated_nodes_and_foundation_skirts() -> None:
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
