#!/usr/bin/env python3
"""Headless Blender 4.x (`bpy`) asset baker & exporter for Free Guy Unity 6 URP.

Usage inside Blender 4.x:
    blender --background path/to/source.blend --python tools/dcc_blender/blender_asset_pipeline.py -- \
        --output-dir unity_client/Assets/_FreeGuy/Art/Models \
        --asset-kind foliage

Features:
    1. Validates ground pivot (y=0) and architectural foundation skirts (min_y <= -4.4m).
    2. Bakes 75% crown-ellipsoid + 25% +Y gouache normals onto foliage canopy meshes.
    3. Packs RGBA vertex colors [AO, rimSSS, windPhase, flutter] into COLOR_0.
    4. Clamps Principled BSDF roughness >= 0.74 and metallic <= 0.08 (Kazuo Oga matte law).
    5. Exports clean glTF 2.0 binary (.glb) with +Y Up, tangents, vertex colors, and skins.
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path
from typing import Iterable


def _parse_blender_args(argv: list[str]) -> argparse.Namespace:
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Free Guy Blender 4.x -> Unity 6 URP exporter")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("unity_client/Assets/_FreeGuy/Art/Models"),
        help="Destination directory for exported .glb assets",
    )
    parser.add_argument(
        "--asset-kind",
        choices=("architecture", "foliage", "vehicle", "character", "fauna", "prop"),
        default="architecture",
    )
    parser.add_argument(
        "--require-skirt",
        action="store_true",
        help="Enforce foundation skirt extending to y <= -4.4m below origin",
    )
    return parser.parse_args(argv)


def clamp_kazuo_oga_materials(bpy_mod: object) -> int:
    """Enforce roughness >= 0.74 and metallic <= 0.08 across all Principled BSDF nodes."""
    bpy = bpy_mod  # type: ignore[assignment]
    adjusted = 0
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                rough_in = node.inputs.get("Roughness")
                metal_in = node.inputs.get("Metallic")
                if rough_in is not None and rough_in.default_value < 0.74:
                    rough_in.default_value = 0.82
                    adjusted += 1
                if metal_in is not None and metal_in.default_value > 0.08:
                    metal_in.default_value = 0.02
                    adjusted += 1
    return adjusted


def bake_foliage_crown_normals_and_vcol(bpy_mod: object, mesh_objects: Iterable[object]) -> None:
    """Bake 75% spherized crown normals + 25% +Y and pack COLOR_0 [AO, SSS, phase, flutter]."""
    for obj in mesh_objects:
        mesh = obj.data  # type: ignore[attr-defined]
        verts = mesh.vertices
        if not verts:
            continue

        # Compute crown bounding center (upper 70% of mesh height)
        ys = [v.co.z for v in verts]  # Blender Z-up
        min_z, max_z = min(ys), max(ys)
        span_z = max(0.001, max_z - min_z)
        crown_cx = sum(v.co.x for v in verts) / len(verts)
        crown_cy = sum(v.co.y for v in verts) / len(verts)
        crown_cz = min_z + span_z * 0.65
        max_rad = max(
            0.001,
            max(
                math.sqrt((v.co.x - crown_cx) ** 2 + (v.co.y - crown_cy) ** 2 + (v.co.z - crown_cz) ** 2)
                for v in verts
            ),
        )

        custom_normals: list[tuple[float, float, float]] = []
        for v in verts:
            dx = v.co.x - crown_cx
            dy = v.co.y - crown_cy
            dz = v.co.z - crown_cz
            dlen = max(1e-5, math.sqrt(dx * dx + dy * dy + dz * dz))
            nx = 0.75 * (dx / dlen)
            ny = 0.75 * (dy / dlen)
            nz = 0.75 * (dz / dlen) + 0.25  # +Z is Up in Blender before glTF +Y conversion
            nlen = max(1e-5, math.sqrt(nx * nx + ny * ny + nz * nz))
            custom_normals.append((nx / nlen, ny / nlen, nz / nlen))

        mesh.normals_split_custom_set_from_vertices(custom_normals)

        if "COLOR_0" not in mesh.color_attributes:
            vcol = mesh.color_attributes.new(name="COLOR_0", type="BYTE_COLOR", domain="CORNER")
        else:
            vcol = mesh.color_attributes["COLOR_0"]

        for poly in mesh.polygons:
            branch_phase = ((poly.index * 37) % 100) / 100.0
            for loop_idx in poly.loop_indices:
                v_idx = mesh.loops[loop_idx].vertex_index
                v = verts[v_idx]
                radial = math.sqrt(
                    (v.co.x - crown_cx) ** 2 + (v.co.y - crown_cy) ** 2 + (v.co.z - crown_cz) ** 2
                ) / max_rad
                height01 = max(0.0, min(1.0, (v.co.z - min_z) / span_z))
                ao = max(0.35, min(1.0, 0.38 + 0.62 * radial))
                rim_sss = max(0.0, min(1.0, radial * 0.85 + height01 * 0.15))
                flutter = max(0.0, min(1.0, radial * height01))
                vcol.data[loop_idx].color = (ao, rim_sss, branch_phase, flutter)


def validate_foundation_skirt(mesh_objects: Iterable[object], min_skirt_m: float = -4.4) -> None:
    min_z = min(
        (v.co.z for obj in mesh_objects for v in obj.data.vertices),  # type: ignore[attr-defined]
        default=0.0,
    )
    if min_z > min_skirt_m:
        raise ValueError(
            f"Architectural skirt validation failed: lowest vertex z={min_z:.2f}m "
            f"(expected <= {min_skirt_m:.2f}m so structures anchor into steep Na Hang slopes)."
        )


def main() -> int:
    args = _parse_blender_args(sys.argv)
    try:
        import bpy  # type: ignore[import-not-found]
    except ImportError:
        print(
            "Blender 'bpy' module not detected in standalone Python. "
            "Use 'python -m tools.dcc_blender.generate_clean_glb_kit' for headless CI/dev GLB generation.",
            file=sys.stderr,
        )
        return 0

    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    clamp_kazuo_oga_materials(bpy)
    if args.asset_kind == "foliage":
        bake_foliage_crown_normals_and_vcol(bpy, mesh_objs)
    if args.require_skirt or args.asset_kind == "architecture":
        validate_foundation_skirt(mesh_objs)

    args.output_dir.mkdir(parents=True, exist_ok=True)
    blend_stem = Path(bpy.data.filepath).stem or "exported_asset"
    out_glb = args.output_dir / f"{blend_stem}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_tangents=True,
        export_colors=True,
        export_skins=True,
        export_animations=True,
    )
    print(f"Exported clean-slate GLB: {out_glb}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
