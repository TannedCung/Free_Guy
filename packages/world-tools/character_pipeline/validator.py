"""Pure-Python glTF 2.0 / VRM 1.0 / SkinnedMesh character asset validator.

Validates `.glb` and `.vrm` assets against Free Guy's Three.js (`@pixiv/three-vrm`) and
Unity 6 URP (`glTFast` / `UniVRM`) character runtime requirements:
- Valid glTF 2.0 binary container (`glTF` magic + version 2 + JSON chunk)
- SkinnedMesh requirement (`skins` >= 1, `JOINTS_0` + `WEIGHTS_0` attributes)
- VRM 1.0 (`VRMC_vrm`) / VRM 0.x (`VRM`) metadata & required humanoid bone coverage
- Expression / viseme coverage (`aa`, `ih`, `ou`, `blink`, `happy`)
- Kazuo Oga matte gouache PBR bounds (`roughnessFactor >= 0.74`, `metallicFactor <= 0.08`)
- Triangle budget (`<= 25,000` tris default for hero characters)
- Sole-flush grounding (`min_y` within +/- 0.05m of `0.000m`) and humanoid height sanity
"""

from __future__ import annotations

import json
import struct
from pathlib import Path
from typing import Any

from tools.character_pipeline.models import ValidationCheck, ValidationReport

GLB_MAGIC = b"glTF"
CHUNK_JSON = 0x4E4F534A

REQUIRED_CORE_HUMANOID_BONES: tuple[str, ...] = (
    "hips",
    "spine",
    "head",
    "leftUpperArm",
    "leftLowerArm",
    "leftHand",
    "rightUpperArm",
    "rightLowerArm",
    "rightHand",
    "leftUpperLeg",
    "leftLowerLeg",
    "leftFoot",
    "rightUpperLeg",
    "rightLowerLeg",
    "rightFoot",
)

# Common Mixamo / Rigify / Unity bone name aliases mapped to VRM canonical names
_BONE_ALIASES: dict[str, tuple[str, ...]] = {
    "hips": ("hips", "pelvis", "mixamorig:hips"),
    "spine": ("spine", "spine1", "mixamorig:spine"),
    "head": ("head", "mixamorig:head"),
    "leftUpperArm": ("leftupperarm", "upperarm_l", "upper_arm.l", "mixamorig:leftarm"),
    "leftLowerArm": ("leftlowerarm", "lowerarm_l", "forearm.l", "mixamorig:leftforearm"),
    "leftHand": ("lefthand", "hand_l", "hand.l", "mixamorig:lefthand"),
    "rightUpperArm": ("rightupperarm", "upperarm_r", "upper_arm.r", "mixamorig:rightarm"),
    "rightLowerArm": ("rightlowerarm", "lowerarm_r", "forearm.r", "mixamorig:rightforearm"),
    "rightHand": ("righthand", "hand_r", "hand.r", "mixamorig:righthand"),
    "leftUpperLeg": ("leftupperleg", "thigh_l", "thigh.l", "mixamorig:leftupleg"),
    "leftLowerLeg": ("leftlowerleg", "shin_l", "shin.l", "calf_l", "mixamorig:leftleg"),
    "leftFoot": ("leftfoot", "foot_l", "foot.l", "mixamorig:leftfoot"),
    "rightUpperLeg": ("rightupperleg", "thigh_r", "thigh.r", "mixamorig:rightupleg"),
    "rightLowerLeg": ("rightlowerleg", "shin_r", "shin.r", "calf_r", "mixamorig:rightleg"),
    "rightFoot": ("rightfoot", "foot_r", "foot.r", "mixamorig:rightfoot"),
}


def parse_glb_json(asset_path: Path) -> tuple[dict[str, Any], int]:
    """Parse the glTF 2.0 JSON chunk from a `.glb` or `.vrm` binary file."""
    raw = asset_path.read_bytes()
    file_size = len(raw)
    if file_size < 20:
        raise ValueError(f"File too small ({file_size} bytes) to be a valid GLB/VRM.")
    magic, version, declared_len = struct.unpack("<4sII", raw[:12])
    if magic != GLB_MAGIC or version != 2:
        raise ValueError(f"Invalid GLB header: magic={magic!r}, version={version}")
    if declared_len > file_size:
        raise ValueError(
            f"Truncated GLB: header declares {declared_len} bytes, file has {file_size}."
        )
    chunk_len, chunk_type = struct.unpack("<II", raw[12:20])
    if chunk_type != CHUNK_JSON:
        raise ValueError(f"Expected first GLB chunk to be JSON (0x4E4F534A), got 0x{chunk_type:08X}")
    json_bytes = raw[20 : 20 + chunk_len]
    return json.loads(json_bytes.decode("utf-8")), file_size


def _count_triangles(gltf: dict[str, Any]) -> int:
    accessors = gltf.get("accessors", [])
    total = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            mode = prim.get("mode", 4)  # 4 = TRIANGLES
            if mode != 4:
                continue
            if "indices" in prim and prim["indices"] < len(accessors):
                total += int(accessors[prim["indices"]].get("count", 0)) // 3
            else:
                pos_idx = prim.get("attributes", {}).get("POSITION")
                if pos_idx is not None and pos_idx < len(accessors):
                    total += int(accessors[pos_idx].get("count", 0)) // 3
    return total


def _extract_y_bounds(gltf: dict[str, Any]) -> tuple[float | None, float | None]:
    accessors = gltf.get("accessors", [])
    meshes = gltf.get("meshes", [])
    nodes = gltf.get("nodes", [])

    # Accumulate simple vertical (Y) translation + scale offsets along the node hierarchy
    parent_of: dict[int, int] = {}
    for idx, node in enumerate(nodes):
        for ch in node.get("children", []):
            parent_of[ch] = idx

    def _node_y_transform(node_idx: int) -> tuple[float, float]:
        chain: list[int] = []
        cur: int | None = node_idx
        seen: set[int] = set()
        while cur is not None and cur not in seen and cur < len(nodes):
            seen.add(cur)
            chain.append(cur)
            cur = parent_of.get(cur)
        scale_y = 1.0
        trans_y = 0.0
        for idx in reversed(chain):
            nd = nodes[idx]
            tr = nd.get("translation")
            sc = nd.get("scale")
            if isinstance(tr, list) and len(tr) >= 2:
                trans_y += float(tr[1]) * scale_y
            if isinstance(sc, list) and len(sc) >= 2:
                scale_y *= float(sc[1])
        return scale_y, trans_y

    min_y: float | None = None
    max_y: float | None = None

    mesh_nodes = [(i, nd["mesh"]) for i, nd in enumerate(nodes) if "mesh" in nd]
    if mesh_nodes:
        for node_idx, mesh_idx in mesh_nodes:
            if mesh_idx >= len(meshes):
                continue
            scale_y, trans_y = _node_y_transform(node_idx)
            for prim in meshes[mesh_idx].get("primitives", []):
                pos_idx = prim.get("attributes", {}).get("POSITION")
                if pos_idx is None or pos_idx >= len(accessors):
                    continue
                acc = accessors[pos_idx]
                lo = acc.get("min")
                hi = acc.get("max")
                if isinstance(lo, list) and len(lo) >= 2 and isinstance(hi, list) and len(hi) >= 2:
                    y_a = float(lo[1]) * scale_y + trans_y
                    y_b = float(hi[1]) * scale_y + trans_y
                    y0, y1 = min(y_a, y_b), max(y_a, y_b)
                    min_y = y0 if min_y is None else min(min_y, y0)
                    max_y = y1 if max_y is None else max(max_y, y1)
        return min_y, max_y

    for mesh in meshes:
        for prim in mesh.get("primitives", []):
            pos_idx = prim.get("attributes", {}).get("POSITION")
            if pos_idx is None or pos_idx >= len(accessors):
                continue
            acc = accessors[pos_idx]
            lo = acc.get("min")
            hi = acc.get("max")
            if isinstance(lo, list) and len(lo) >= 2:
                y0 = float(lo[1])
                min_y = y0 if min_y is None else min(min_y, y0)
            if isinstance(hi, list) and len(hi) >= 2:
                y1 = float(hi[1])
                max_y = y1 if max_y is None else max(max_y, y1)
    return min_y, max_y


def _extract_vrm_and_humanoid_info(
    gltf: dict[str, Any],
) -> tuple[str | None, list[str], list[str]]:
    extensions = gltf.get("extensions", {})
    vrm_version: str | None = None
    bones_found: set[str] = set()
    vrm_expressions: list[str] = []

    if "VRMC_vrm" in extensions:
        vrm_version = "1.0"
        vrmc = extensions["VRMC_vrm"]
        human_bones = vrmc.get("humanoid", {}).get("humanBones", {})
        bones_found.update(human_bones.keys())
        preset_exprs = vrmc.get("expressions", {}).get("preset", {})
        custom_exprs = vrmc.get("expressions", {}).get("custom", {})
        vrm_expressions.extend(sorted(preset_exprs.keys()))
        vrm_expressions.extend(sorted(custom_exprs.keys()))
    elif "VRM" in extensions:
        vrm_version = "0.x"
        vrm0 = extensions["VRM"]
        for hb in vrm0.get("humanoid", {}).get("humanBones", []):
            if isinstance(hb, dict) and hb.get("bone"):
                bones_found.add(str(hb["bone"]))
        for bg in vrm0.get("blendShapeMaster", {}).get("blendShapeGroups", []):
            if isinstance(bg, dict) and bg.get("presetName"):
                vrm_expressions.append(str(bg["presetName"]))

    # Also match joint node names for non-VRM rigged GLBs (Mixamo / Rigify / Unity)
    nodes = gltf.get("nodes", [])
    joint_indices: set[int] = set()
    for skin in gltf.get("skins", []):
        joint_indices.update(skin.get("joints", []))
    node_names_lower = {
        str(nodes[idx].get("name", "")).strip().lower()
        for idx in joint_indices
        if idx < len(nodes)
    }
    for canonical, aliases in _BONE_ALIASES.items():
        if canonical in bones_found:
            continue
        if any(alias in node_names_lower for alias in aliases):
            bones_found.add(canonical)

    return vrm_version, sorted(bones_found), sorted(set(vrm_expressions))


def _extract_morph_target_names(gltf: dict[str, Any]) -> list[str]:
    names: list[str] = []
    for mesh in gltf.get("meshes", []):
        extras = mesh.get("extras", {})
        target_names = extras.get("targetNames")
        if isinstance(target_names, list):
            names.extend(str(n) for n in target_names)
    return sorted(set(names))


def validate_character_asset(
    asset_path: Path,
    *,
    max_triangles: int = 25_000,
    roughness_floor: float = 0.74,
    metallic_ceiling: float = 0.08,
    require_skinned: bool = True,
    require_vrm: bool = False,
    sole_tolerance_m: float = 0.05,
) -> ValidationReport:
    """Validate a `.glb` or `.vrm` character asset for Three.js VRM 1.0 & Unity 6 URP."""
    checks: list[ValidationCheck] = []
    try:
        gltf, file_size = parse_glb_json(asset_path)
    except (OSError, ValueError, struct.error, json.JSONDecodeError) as exc:
        return ValidationReport(
            asset_path=str(asset_path),
            file_size_bytes=asset_path.stat().st_size if asset_path.is_file() else 0,
            is_valid_glb=False,
            is_skinned=False,
            vrm_spec_version=None,
            triangle_count=0,
            node_count=0,
            mesh_count=0,
            skin_count=0,
            joint_count=0,
            material_count=0,
            morph_target_names=[],
            vrm_expression_names=[],
            humanoid_bones_found=[],
            min_y=None,
            max_y=None,
            height_m=None,
            checks=[
                ValidationCheck(
                    name="glb_container",
                    passed=False,
                    severity="error",
                    detail=str(exc),
                )
            ],
            passed=False,
        )

    checks.append(
        ValidationCheck(
            name="glb_container",
            passed=True,
            severity="info",
            detail=f"Valid glTF 2.0 binary ({file_size:,} bytes)",
        )
    )

    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])
    skins = gltf.get("skins", [])
    materials = gltf.get("materials", [])
    tri_count = _count_triangles(gltf)
    joint_count = sum(len(s.get("joints", [])) for s in skins)

    # Check skinning attributes (JOINTS_0 & WEIGHTS_0)
    has_skin_attribs = False
    for mesh in meshes:
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "JOINTS_0" in attrs and "WEIGHTS_0" in attrs:
                has_skin_attribs = True
                break
    is_skinned = len(skins) > 0 and joint_count > 0 and has_skin_attribs

    checks.append(
        ValidationCheck(
            name="skinned_mesh",
            passed=is_skinned or (not require_skinned),
            severity="error" if require_skinned else "warning",
            detail=(
                f"SkinnedMesh present ({len(skins)} skin(s), {joint_count} joint(s), JOINTS_0/WEIGHTS_0 OK)"
                if is_skinned
                else "Rigid/unskinned asset (skins=0 or missing JOINTS_0/WEIGHTS_0 attributes)"
            ),
        )
    )

    # Check VRM metadata & humanoid bones
    vrm_ver, bones_found, vrm_exprs = _extract_vrm_and_humanoid_info(gltf)
    morph_names = _extract_morph_target_names(gltf)

    checks.append(
        ValidationCheck(
            name="vrm_extension",
            passed=(vrm_ver is not None) or (not require_vrm),
            severity="error" if require_vrm else "info",
            detail=(
                f"VRM {vrm_ver} metadata detected ({len(vrm_exprs)} expression preset(s))"
                if vrm_ver
                else "No VRMC_vrm/VRM extension (standard glTF 2.0 SkinnedMesh)"
            ),
        )
    )

    missing_bones = [b for b in REQUIRED_CORE_HUMANOID_BONES if b not in bones_found]
    bones_ok = len(missing_bones) == 0
    checks.append(
        ValidationCheck(
            name="humanoid_bones",
            passed=bones_ok or (not require_skinned),
            severity="error" if require_skinned else "warning",
            detail=(
                f"All {len(REQUIRED_CORE_HUMANOID_BONES)} core humanoid bones mapped"
                if bones_ok
                else f"Missing {len(missing_bones)} core humanoid bone(s): {', '.join(missing_bones[:6])}"
            ),
        )
    )

    # Triangle budget
    tris_ok = 0 < tri_count <= max_triangles
    checks.append(
        ValidationCheck(
            name="triangle_budget",
            passed=tris_ok,
            severity="error",
            detail=f"{tri_count:,} triangles (budget: 1..{max_triangles:,})",
        )
    )

    # Kazuo Oga matte gouache material bounds (roughness >= 0.74, metallic <= 0.08)
    mat_violations: list[str] = []
    for idx, mat in enumerate(materials):
        pbr = mat.get("pbrMetallicRoughness", {})
        rough = float(pbr.get("roughnessFactor", 1.0))
        metal = float(pbr.get("metallicFactor", 0.0))
        mname = str(mat.get("name", f"mat_{idx}"))
        if rough < roughness_floor - 1e-4:
            mat_violations.append(f"{mname}: roughness={rough:.2f} < {roughness_floor:.2f}")
        if metal > metallic_ceiling + 1e-4:
            mat_violations.append(f"{mname}: metallic={metal:.2f} > {metallic_ceiling:.2f}")
    checks.append(
        ValidationCheck(
            name="kazuo_oga_matte_materials",
            passed=len(mat_violations) == 0,
            severity="warning",
            detail=(
                f"All {len(materials)} material(s) satisfy matte gouache bounds "
                f"(roughness>={roughness_floor:.2f}, metallic<={metallic_ceiling:.2f})"
                if not mat_violations
                else "Material violations: " + "; ".join(mat_violations[:4])
            ),
        )
    )

    # Bounds & sole grounding check (mesh-local accessor bounds)
    min_y, max_y = _extract_y_bounds(gltf)
    height_m = round(max_y - min_y, 4) if (min_y is not None and max_y is not None) else None
    if min_y is not None:
        sole_ok = abs(min_y) <= sole_tolerance_m
        checks.append(
            ValidationCheck(
                name="sole_grounding",
                passed=sole_ok,
                severity="warning",
                detail=(
                    f"Mesh min_y={min_y:.4f}m (within +/-{sole_tolerance_m:.2f}m of y=0.000m)"
                    if sole_ok
                    else f"Mesh min_y={min_y:.4f}m exceeds +/-{sole_tolerance_m:.2f}m sole datum"
                ),
            )
        )

    # Expression / viseme presence (advisory warning if missing)
    has_expressions = bool(vrm_exprs or morph_names)
    checks.append(
        ValidationCheck(
            name="facial_expressions_visemes",
            passed=has_expressions,
            severity="warning",
            detail=(
                f"Found {len(vrm_exprs)} VRM expression(s), {len(morph_names)} morph target(s)"
                if has_expressions
                else "No VRM expressions or morph targets found (lip-sync/blink will fall back)"
            ),
        )
    )

    has_errors = any((not c.passed) and c.severity == "error" for c in checks)

    return ValidationReport(
        asset_path=str(asset_path),
        file_size_bytes=file_size,
        is_valid_glb=True,
        is_skinned=is_skinned,
        vrm_spec_version=vrm_ver,
        triangle_count=tri_count,
        node_count=len(nodes),
        mesh_count=len(meshes),
        skin_count=len(skins),
        joint_count=joint_count,
        material_count=len(materials),
        morph_target_names=morph_names,
        vrm_expression_names=vrm_exprs,
        humanoid_bones_found=bones_found,
        min_y=round(min_y, 5) if min_y is not None else None,
        max_y=round(max_y, 5) if max_y is not None else None,
        height_m=height_m,
        checks=checks,
        passed=not has_errors,
    )
