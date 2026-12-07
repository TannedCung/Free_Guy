"""Headless Blender 4.5+ inspection, normalization, optimization, and gltf-transform helpers.

Runs 100% locally at $0 cost with zero external downloads. Supports:
1. Headless `.glb`/`.vrm` geometry/armature/material inspection via Blender 4.5.3 LTS.
2. Generating exact CLI commands for headless Blender character normalization:
   - Grounding lowest vertex flush to `y = 0.000m` (Blender `z = 0.000m` -> glTF `y = 0.000m`).
   - Scaling to canonical `height_m` (e.g., 1.55m for Red Dao matriarch Bà Hoa).
   - Clamping Principled BSDF materials to Kazuo Oga matte gouache bounds
     (`roughness >= 0.74`, `metallic <= 0.08`).
   - Optional decimation to target triangle budget while preserving UV/vertex groups.
3. Optional `gltf-transform` Draco/Meshopt + KTX2 compression command generation.
"""

from __future__ import annotations

import json
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from tools.character_pipeline.env_audit import find_blender_executable

_BLENDER_INSPECT_SCRIPT = r"""
import bpy
import json
import sys
from mathutils import Vector

argv = sys.argv
idx = argv.index("--") + 1 if "--" in argv else len(argv)
glb_path = argv[idx]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb_path)

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
armatures = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]

total_tris = 0
min_z = None
max_z = None
vertex_group_count = 0
shape_key_names = []

for obj in meshes:
    mesh = obj.data
    mesh.calc_loop_triangles()
    total_tris += len(mesh.loop_triangles)
    vertex_group_count += len(obj.vertex_groups)
    if mesh.shape_keys and mesh.shape_keys.key_blocks:
        for kb in mesh.shape_keys.key_blocks:
            if kb.name != "Basis":
                shape_key_names.append(kb.name)
    for corner in obj.bound_box:
        world_co = obj.matrix_world @ Vector(corner)
        min_z = world_co.z if min_z is None else min(min_z, world_co.z)
        max_z = world_co.z if max_z is None else max(max_z, world_co.z)

bones = []
for arm in armatures:
    bones.extend(b.name for b in arm.data.bones)

materials = []
for mat in bpy.data.materials:
    rough = None
    metal = None
    if mat.use_nodes and mat.node_tree:
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                rough = float(node.inputs["Roughness"].default_value)
                metal = float(node.inputs["Metallic"].default_value)
                break
    materials.append({"name": mat.name, "roughness": rough, "metallic": metal})

report = {
    "blender_version": bpy.app.version_string,
    "mesh_objects": len(meshes),
    "armature_objects": len(armatures),
    "bone_count": len(bones),
    "bone_names_sample": bones[:24],
    "total_triangles": total_tris,
    "vertex_group_count": vertex_group_count,
    "shape_key_names": sorted(set(shape_key_names)),
    "min_y_gltf": round(min_z, 5) if min_z is not None else None,
    "max_y_gltf": round(max_z, 5) if max_z is not None else None,
    "height_m": round(max_z - min_z, 4) if (min_z is not None and max_z is not None) else None,
    "materials": materials,
}
print("BLENDER_INSPECT_JSON:" + json.dumps(report))
"""

_BLENDER_NORMALIZE_SCRIPT = r"""
import bpy
import json
import sys
from mathutils import Vector

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
in_glb, out_glb = args[0], args[1]
target_height = float(args[2]) if len(args) > 2 else 1.60
target_tris = int(args[3]) if len(args) > 3 else 22000
rough_floor = float(args[4]) if len(args) > 4 else 0.74
metal_ceil = float(args[5]) if len(args) > 5 else 0.08

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=in_glb)

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
roots = [o for o in bpy.context.scene.objects if o.parent is None]

# 1. Measure world Z bounds (glTF Y-up maps to Blender Z-up on import)
min_z, max_z = None, None
for obj in meshes:
    for corner in obj.bound_box:
        wz = (obj.matrix_world @ Vector(corner)).z
        min_z = wz if min_z is None else min(min_z, wz)
        max_z = wz if max_z is None else max(max_z, wz)

if min_z is not None and max_z is not None and (max_z - min_z) > 1e-4:
    cur_h = max_z - min_z
    scale_f = target_height / cur_h
    for root in roots:
        root.scale = (root.scale.x * scale_f, root.scale.y * scale_f, root.scale.z * scale_f)
        root.location.z = (root.location.z - min_z) * scale_f
    bpy.context.view_layer.update()

# 2. Enforce Kazuo Oga matte gouache material bounds
for mat in bpy.data.materials:
    if mat.use_nodes and mat.node_tree:
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                if node.inputs["Roughness"].default_value < rough_floor:
                    node.inputs["Roughness"].default_value = rough_floor
                if node.inputs["Metallic"].default_value > metal_ceil:
                    node.inputs["Metallic"].default_value = metal_ceil

# 3. Optional decimation only if total triangles exceed budget
total_tris = 0
for obj in meshes:
    obj.data.calc_loop_triangles()
    total_tris += len(obj.data.loop_triangles)

if total_tris > target_tris and total_tris > 0:
    ratio = max(0.15, min(0.98, target_tris / float(total_tris)))
    for obj in meshes:
        mod = obj.modifiers.new(name="FreeGuyDecimate", type="DECIMATE")
        mod.ratio = ratio
        mod.use_collapse_triangulate = False
        if not (obj.data.shape_keys and obj.data.shape_keys.key_blocks):
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=mod.name)

bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format="GLB",
    export_apply=False,
    export_skins=True,
    export_morph=True,
)
print("BLENDER_NORMALIZE_JSON:" + json.dumps({
    "input": in_glb,
    "output": out_glb,
    "initial_tris": total_tris,
    "target_height_m": target_height,
    "roughness_floor": rough_floor,
    "metallic_ceiling": metal_ceil,
}))
"""


def build_blender_optimize_command(
    *,
    blender_path: str | None,
    input_glb: Path,
    output_glb: Path,
    target_height_m: float = 1.60,
    target_tris: int = 22_000,
    roughness_floor: float = 0.74,
    metallic_ceiling: float = 0.08,
) -> list[str]:
    """Return a clean headless Blender CLI command preview for normalization/optimization."""
    exe = blender_path or "blender"
    return [
        exe,
        "--background",
        "--factory-startup",
        "--python",
        "<character_normalize.py>",
        "--",
        str(input_glb),
        str(output_glb),
        f"{target_height_m:.3f}",
        str(target_tris),
        f"{roughness_floor:.2f}",
        f"{metallic_ceiling:.2f}",
    ]


def build_gltf_transform_command(
    input_glb: Path,
    output_glb: Path,
    *,
    use_draco: bool = True,
    texture_compress: str = "webp",
) -> list[str]:
    """Return optional `gltf-transform optimize` command for web/Unity delivery."""
    cmd = ["gltf-transform", "optimize", str(input_glb), str(output_glb)]
    if use_draco:
        cmd.extend(["--compress", "draco"])
    if texture_compress:
        cmd.extend(["--texture-compress", texture_compress])
    return cmd


def inspect_glb_with_blender(
    glb_path: Path,
    blender_path: Path | None = None,
    timeout: float = 30.0,
) -> dict[str, Any]:
    """Run headless Blender 4.5+ to inspect meshes, armatures, bounds, and materials of a GLB."""
    exe = blender_path or find_blender_executable()
    if exe is None or not exe.is_file():
        raise FileNotFoundError("Blender executable not found on this machine.")
    if not glb_path.is_file():
        raise FileNotFoundError(f"Asset file not found: {glb_path}")

    with tempfile.NamedTemporaryFile("w", suffix="_inspect.py", delete=False, encoding="utf-8") as tf:
        tf.write(_BLENDER_INSPECT_SCRIPT)
        script_path = Path(tf.name)

    try:
        proc = subprocess.run(
            [
                str(exe),
                "--background",
                "--factory-startup",
                "--python",
                str(script_path),
                "--",
                str(glb_path),
            ],
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        for line in proc.stdout.splitlines():
            if line.startswith("BLENDER_INSPECT_JSON:"):
                return json.loads(line.split("BLENDER_INSPECT_JSON:", 1)[1])
        raise RuntimeError(
            f"Blender inspection failed (rc={proc.returncode}): "
            f"{(proc.stderr or proc.stdout).strip()[-400:]}"
        )
    finally:
        script_path.unlink(missing_ok=True)


def normalize_glb_with_blender(
    input_glb: Path,
    output_glb: Path,
    *,
    target_height_m: float = 1.60,
    target_tris: int = 22_000,
    roughness_floor: float = 0.74,
    metallic_ceiling: float = 0.08,
    blender_path: Path | None = None,
    timeout: float = 45.0,
) -> dict[str, Any]:
    """Run headless Blender to normalize height, sole grounding, and Kazuo Oga matte bounds."""
    exe = blender_path or find_blender_executable()
    if exe is None or not exe.is_file():
        raise FileNotFoundError("Blender executable not found on this machine.")
    if not input_glb.is_file():
        raise FileNotFoundError(f"Input asset file not found: {input_glb}")

    output_glb.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.NamedTemporaryFile("w", suffix="_normalize.py", delete=False, encoding="utf-8") as tf:
        tf.write(_BLENDER_NORMALIZE_SCRIPT)
        script_path = Path(tf.name)

    try:
        proc = subprocess.run(
            [
                str(exe),
                "--background",
                "--factory-startup",
                "--python",
                str(script_path),
                "--",
                str(input_glb),
                str(output_glb),
                f"{target_height_m:.4f}",
                str(target_tris),
                f"{roughness_floor:.3f}",
                f"{metallic_ceiling:.3f}",
            ],
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        for line in proc.stdout.splitlines():
            if line.startswith("BLENDER_NORMALIZE_JSON:"):
                return json.loads(line.split("BLENDER_NORMALIZE_JSON:", 1)[1])
        raise RuntimeError(
            f"Blender normalization failed (rc={proc.returncode}): "
            f"{(proc.stderr or proc.stdout).strip()[-400:]}"
        )
    finally:
        script_path.unlink(missing_ok=True)
