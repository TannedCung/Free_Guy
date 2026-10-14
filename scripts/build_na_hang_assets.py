#!/usr/bin/env python3
"""
Phase 2.1 Static Asset Generator for Free Guy 2 (Hồ thủy điện Na Hang, 996X+4RX, QL279).

Generates:
1. High-resolution painted Studio Ghibli / Nintendo style seamless textures (.png)
   in `frontend/public/assets/na_hang/textures/`:
   - roof_clay_tiles.png
   - roof_palm_thatch.png
   - wall_plaster_timber.png
   - stone_masonry.png
   - dam_concrete_weathered.png
   - karst_limestone_rock.png
   - road_ql279_asphalt.png

2. High-detail static 3D architectural & prop models (.gltf, GLTF 2.0 with embedded buffers)
   in `frontend/public/assets/na_hang/models/`:
   - tay_stilt_house.gltf
   - lakeview_cafe.gltf
   - pac_ta_temple.gltf
   - ben_thuyen_pavilion.gltf
   - na_hang_tourist_boat.gltf
   - hydro_powerhouse.gltf
   - ghibli_cottage_bakery.gltf
"""

from __future__ import annotations

import base64
import json
import math
import struct
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = REPO_ROOT / "frontend" / "public" / "assets" / "na_hang"
TEXTURES_DIR = ASSETS_DIR / "textures"
MODELS_DIR = ASSETS_DIR / "models"


# ==============================================================================
# PART 1: PAINTED STUDIO GHIBLI TEXTURE GENERATOR (.PNG)
# ==============================================================================


def generate_roof_clay_tiles(size: int = 512) -> Image.Image:
    """Overlapping terracotta fish-scale roof tiles (Ngói mũi hài) with warm moss accents."""
    img = Image.new("RGB", (size, size), (186, 68, 44))
    draw = ImageDraw.Draw(img)
    rows = 12
    cols = 10
    row_h = size / rows
    col_w = size / cols

    rng = np.random.default_rng(101)
    for r in range(rows + 2):
        y = int((r - 1) * row_h)
        x_offset = int((col_w * 0.5) if (r % 2 == 1) else 0)
        for c in range(-1, cols + 2):
            x = int(c * col_w + x_offset)
            # Subtle tile-to-tile warm terracotta variation
            dr = int(rng.integers(-14, 15))
            dg = int(rng.integers(-8, 9))
            db = int(rng.integers(-6, 7))
            tile_col = (
                max(0, min(255, 192 + dr)),
                max(0, min(255, 72 + dg)),
                max(0, min(255, 48 + db)),
            )
            shadow_col = (118, 38, 24)
            highlight_col = (218, 96, 66)

            bbox = [x, y, int(x + col_w), int(y + row_h * 1.35)]
            draw.chord(bbox, start=0, end=180, fill=shadow_col)
            inner_bbox = [x + 2, y + 2, int(x + col_w - 2), int(y + row_h * 1.26)]
            draw.chord(inner_bbox, start=0, end=180, fill=tile_col)
            hl_bbox = [x + 6, y + 4, int(x + col_w - 6), int(y + row_h * 1.12)]
            draw.arc(hl_bbox, start=20, end=160, fill=highlight_col, width=2)

            # Occasional Ghibli green moss tuft in tile crevices
            if rng.random() < 0.16:
                mx = int(x + col_w * (0.3 + 0.4 * rng.random()))
                my = int(y + row_h * 0.95)
                draw.ellipse([mx - 6, my - 4, mx + 6, my + 4], fill=(82, 118, 54))

    return img.filter(ImageFilter.SMOOTH_MORE)


def generate_roof_palm_thatch(size: int = 512) -> Image.Image:
    """Layered Tày palm-leaf thatch fibres (Mái cọ Nhà Sàn) with horizontal bamboo ties."""
    arr = np.zeros((size, size, 3), dtype=np.uint8)
    rng = np.random.default_rng(202)
    base = np.array([142, 108, 62], dtype=np.float32)

    # Vertical fibrous frond strands
    x_idx = np.arange(size)
    strand_wave = (
        np.sin(x_idx * 0.45) * 10.0
        + np.cos(x_idx * 1.15) * 8.0
        + rng.normal(0, 6.0, size=(size, size))
    )
    # Layered horizontal thatch tiers
    y_idx = np.arange(size)[:, None]
    tier_mod = (y_idx % 64) / 64.0
    tier_shade = (tier_mod - 0.5) * 26.0

    for ch in range(3):
        channel = base[ch] + strand_wave * (0.9 - ch * 0.15) + tier_shade
        arr[:, :, ch] = np.clip(channel, 35, 225).astype(np.uint8)

    img = Image.fromarray(arr, mode="RGB")
    draw = ImageDraw.Draw(img)
    # Dark shadow line under each thatch tier + bamboo lashing strips
    for ty in range(0, size, 64):
        draw.line([(0, ty), (size, ty)], fill=(78, 54, 28), width=3)
        draw.line([(0, ty + 10), (size, ty + 10)], fill=(172, 136, 80), width=2)
    return img.filter(ImageFilter.SMOOTH)


def generate_wall_plaster_timber(size: int = 512) -> Image.Image:
    """Warm Studio Ghibli cream stucco plaster with subtle painterly texture & wood-grain trim."""
    arr = np.zeros((size, size, 3), dtype=np.uint8)
    rng = np.random.default_rng(303)
    yy, xx = np.mgrid[0:size, 0:size]
    stucco = (
        np.sin(xx * 0.05) * np.cos(yy * 0.05) * 5.0
        + np.sin(xx * 0.13 + yy * 0.11) * 3.5
        + rng.normal(0, 3.0, size=(size, size))
    )
    base = np.array([246, 236, 212], dtype=np.float32)
    for ch in range(3):
        arr[:, :, ch] = np.clip(base[ch] + stucco, 180, 255).astype(np.uint8)

    img = Image.fromarray(arr, mode="RGB")
    draw = ImageDraw.Draw(img)
    # Subtle warm weathering gradient near bottom of wall
    for y in range(size - 64, size):
        t = (y - (size - 64)) / 64.0
        col = (int(246 - 32 * t), int(236 - 36 * t), int(212 - 38 * t))
        draw.line([(0, y), (size, y)], fill=col)

    # Decorative timber framing bands at top, middle, bottom, and sides
    timber_col = (106, 62, 35)
    timber_hi = (128, 78, 46)
    for y_band in [0, size // 2 - 10, size - 20]:
        draw.rectangle([0, y_band, size, y_band + 18], fill=timber_col)
        draw.line([(0, y_band + 3), (size, y_band + 3)], fill=timber_hi, width=2)

    for x_band in [0, size // 2 - 10, size - 20]:
        draw.rectangle([x_band, 0, x_band + 18, size], fill=timber_col)
        draw.line([(x_band + 3, 0), (x_band + 3, size)], fill=timber_hi, width=2)

    return img.filter(ImageFilter.SMOOTH)


def generate_stone_masonry(size: int = 512) -> Image.Image:
    """Hand-dressed limestone blocks & river-cobble mortar for plinths, gates & bridges."""
    img = Image.new("RGB", (size, size), (94, 98, 95))
    draw = ImageDraw.Draw(img)
    rng = np.random.default_rng(404)
    rows = 8
    row_h = size // rows

    for r in range(rows):
        y0 = r * row_h
        y1 = y0 + row_h
        x = -int(rng.integers(0, 32)) if (r % 2 == 1) else 0
        while x < size:
            w = int(rng.integers(56, 96))
            tone = int(rng.integers(122, 162))
            warm = int(rng.integers(-6, 8))
            block_col = (tone + warm, tone + 2, tone - warm)
            hi_col = (min(255, tone + 22), min(255, tone + 22), min(255, tone + 18))
            sh_col = (max(0, tone - 28), max(0, tone - 26), max(0, tone - 28))

            bx0, by0 = x + 3, y0 + 3
            bx1, by1 = x + w - 3, y1 - 3
            draw.rounded_rectangle([bx0, by0, bx1, by1], radius=5, fill=block_col)
            draw.line([(bx0 + 3, by0 + 2), (bx1 - 3, by0 + 2)], fill=hi_col, width=2)
            draw.line([(bx0 + 3, by1 - 2), (bx1 - 3, by1 - 2)], fill=sh_col, width=2)

            if rng.random() < 0.22:
                # Moss along mortar joint
                draw.ellipse([bx0 + 4, by1 - 5, bx0 + 22, by1 + 2], fill=(78, 114, 58))
            x += w

    return img.filter(ImageFilter.SMOOTH)


def generate_dam_concrete_weathered(size: int = 512) -> Image.Image:
    """Roller-compacted concrete (RCC) with horizontal lift lines & vertical water streaks."""
    arr = np.zeros((size, size, 3), dtype=np.uint8)
    rng = np.random.default_rng(505)
    yy, xx = np.mgrid[0:size, 0:size]

    # Vertical water seepage streaks + horizontal formwork lift lines
    streaks = (
        np.sin(xx * 0.09) * 9.0
        + np.cos(xx * 0.23) * 6.0
        + np.sin(yy * 0.04) * 4.0
        + rng.normal(0, 4.5, size=(size, size))
    )
    base = np.array([204, 200, 192], dtype=np.float32)
    for ch in range(3):
        arr[:, :, ch] = np.clip(base[ch] + streaks, 120, 240).astype(np.uint8)

    img = Image.fromarray(arr, mode="RGB")
    draw = ImageDraw.Draw(img)
    for y in range(0, size, 32):
        draw.line([(0, y), (size, y)], fill=(156, 152, 146), width=2)
        draw.line([(0, y + 2), (size, y + 2)], fill=(222, 218, 210), width=1)
    return img.filter(ImageFilter.SMOOTH)


def generate_karst_limestone_rock(size: int = 512) -> Image.Image:
    """Striated Tuyên Quang limestone karst rock with vertical dissolution flutes & moss."""
    arr = np.zeros((size, size, 3), dtype=np.uint8)
    rng = np.random.default_rng(606)
    yy, xx = np.mgrid[0:size, 0:size]

    strata = (
        np.sin(yy * 0.08 + np.sin(xx * 0.04) * 2.0) * 18.0
        + np.cos(xx * 0.14) * 12.0
        + rng.normal(0, 6.0, size=(size, size))
    )
    base = np.array([136, 144, 139], dtype=np.float32)
    for ch in range(3):
        arr[:, :, ch] = np.clip(base[ch] + strata, 70, 210).astype(np.uint8)

    # Blend emerald moss into crevices where strata < -10
    moss_mask = np.clip((-strata - 6.0) / 20.0, 0.0, 0.65)
    moss_col = np.array([72, 118, 58], dtype=np.float32)
    for ch in range(3):
        arr[:, :, ch] = (
            arr[:, :, ch] * (1.0 - moss_mask) + moss_col[ch] * moss_mask
        ).astype(np.uint8)

    return Image.fromarray(arr, mode="RGB").filter(ImageFilter.SMOOTH)


def generate_road_ql279_asphalt(size: int = 512) -> Image.Image:
    """Mountain highway QL279 asphalt with stone curbs, white edge lines & dashed yellow centerline."""
    arr = np.zeros((size, size, 3), dtype=np.uint8)
    rng = np.random.default_rng(707)
    grain = rng.normal(0, 5.5, size=(size, size))
    base = np.array([78, 76, 74], dtype=np.float32)
    for ch in range(3):
        arr[:, :, ch] = np.clip(base[ch] + grain, 45, 120).astype(np.uint8)

    img = Image.fromarray(arr, mode="RGB")
    draw = ImageDraw.Draw(img)

    # Stone curb shoulders on left & right edges (U = 0..0.08 and 0.92..1.0)
    curb_w = int(size * 0.08)
    draw.rectangle([0, 0, curb_w, size], fill=(164, 152, 134))
    draw.rectangle([size - curb_w, 0, size, size], fill=(164, 152, 134))
    for y in range(0, size, 32):
        draw.line([(0, y), (curb_w, y)], fill=(112, 102, 88), width=3)
        draw.line([(size - curb_w, y), (size, y)], fill=(112, 102, 88), width=3)

    # Solid white road shoulder lines
    edge_px = int(size * 0.12)
    draw.rectangle([edge_px, 0, edge_px + 8, size], fill=(235, 235, 228))
    draw.rectangle([size - edge_px - 8, 0, size - edge_px, size], fill=(235, 235, 228))

    # Dashed golden-yellow centerline down the middle (U = 0.5)
    mid = size // 2
    for y in range(12, size, 64):
        draw.rectangle([mid - 5, y, mid + 5, y + 36], fill=(242, 198, 62))

    return img.filter(ImageFilter.SMOOTH)


# ==============================================================================
# PART 2: STATIC 3D .GLTF MODEL BUILDER (GLTF 2.0 WITH EMBEDDED BINARY BUFFERS)
# ==============================================================================


class GltfModelBuilder:
    """
    Lightweight procedural-to-static GLTF 2.0 builder that packs multi-material 3D primitives
    (boxes, cylinders, cones, pitched roofs, curved Oriental eaves, stairs, railings) into a
    standard self-contained `.gltf` asset loadable by Three.js `GLTFLoader`.
    """

    def __init__(self, name: str) -> None:
        self.name = name
        self.materials: List[Dict] = []
        self.mat_lookup: Dict[str, int] = {}
        # Per material index: list of (positions, normals, uvs, indices)
        self.primitives: Dict[int, Dict[str, List[float | int]]] = {}

    def add_material(
        self,
        key: str,
        hex_color: str,
        roughness: float = 0.75,
        metalness: float = 0.05,
        emissive_hex: str | None = None,
    ) -> int:
        if key in self.mat_lookup:
            return self.mat_lookup[key]
        h = hex_color.lstrip("#")
        r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
        # Convert sRGB to linear approximation for GLTF PBR
        r_lin, g_lin, b_lin = r**2.2, g**2.2, b**2.2
        mat_def: Dict = {
            "name": key,
            "doubleSided": True,
            "pbrMetallicRoughness": {
                "baseColorFactor": [r_lin, g_lin, b_lin, 1.0],
                "roughnessFactor": roughness,
                "metallicFactor": metalness,
            },
        }
        if emissive_hex:
            eh = emissive_hex.lstrip("#")
            er, eg, eb = (int(eh[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
            mat_def["emissiveFactor"] = [er**2.2, eg**2.2, eb**2.2]

        idx = len(self.materials)
        self.materials.append(mat_def)
        self.mat_lookup[key] = idx
        self.primitives[idx] = {"pos": [], "norm": [], "uv": [], "idx": []}
        return idx

    def _append_Raw(
        self,
        mat_idx: int,
        verts: List[Tuple[float, float, float]],
        norms: List[Tuple[float, float, float]],
        uvs: List[Tuple[float, float]],
        tris: List[Tuple[int, int, int]],
    ) -> None:
        prim = self.primitives[mat_idx]
        base_v = len(prim["pos"]) // 3
        for vx, vy, vz in verts:
            prim["pos"].extend([vx, vy, vz])
        for nx, ny, nz in norms:
            prim["norm"].extend([nx, ny, nz])
        for u, v in uvs:
            prim["uv"].extend([u, v])
        for i0, i1, i2 in tris:
            prim["idx"].extend([base_v + i0, base_v + i1, base_v + i2])

    @staticmethod
    def _transform_point(
        pt: Tuple[float, float, float],
        center: Tuple[float, float, float],
        rot_xyz: Tuple[float, float, float],
    ) -> Tuple[float, float, float]:
        x, y, z = pt
        rx, ry, rz = rot_xyz
        if abs(rx) > 1e-6:
            cy, sy = math.cos(rx), math.sin(rx)
            y, z = y * cy - z * sy, y * sy + z * cy
        if abs(rz) > 1e-6:
            cz, sz = math.cos(rz), math.sin(rz)
            x, y = x * cz - y * sz, x * sz + y * cz
        if abs(ry) > 1e-6:
            cy, sy = math.cos(ry), math.sin(ry)
            x, z = x * cy + z * sy, -x * sy + z * cy
        return (x + center[0], y + center[1], z + center[2])

    @staticmethod
    def _transform_normal(
        n: Tuple[float, float, float],
        rot_xyz: Tuple[float, float, float],
    ) -> Tuple[float, float, float]:
        nx, ny, nz = GltfModelBuilder._transform_point(n, (0.0, 0.0, 0.0), rot_xyz)
        length = math.hypot(nx, ny, nz) or 1.0
        return (nx / length, ny / length, nz / length)

    def add_box(
        self,
        mat_idx: int,
        size: Tuple[float, float, float],
        center: Tuple[float, float, float] = (0.0, 0.0, 0.0),
        rot_xyz: Tuple[float, float, float] = (0.0, 0.0, 0.0),
        uv_scale: Tuple[float, float] = (1.0, 1.0),
    ) -> None:
        hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
        faces = [
            # +Z front
            (
                [(-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)],
                (0.0, 0.0, 1.0),
            ),
            # -Z back
            (
                [(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz)],
                (0.0, 0.0, -1.0),
            ),
            # +X right
            (
                [(hx, -hy, hz), (hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz)],
                (1.0, 0.0, 0.0),
            ),
            # -X left
            (
                [(-hx, -hy, -hz), (-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz)],
                (-1.0, 0.0, 0.0),
            ),
            # +Y top
            (
                [(-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (-hx, hy, -hz)],
                (0.0, 1.0, 0.0),
            ),
            # -Y bottom
            (
                [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz)],
                (0.0, -1.0, 0.0),
            ),
        ]
        su, sv = uv_scale
        for corners, norm in faces:
            t_verts = [self._transform_point(c, center, rot_xyz) for c in corners]
            t_norm = self._transform_normal(norm, rot_xyz)
            t_norms = [t_norm] * 4
            uvs = [(0.0, 0.0), (su, 0.0), (su, sv), (0.0, sv)]
            tris = [(0, 1, 2), (0, 2, 3)]
            self._append_Raw(mat_idx, t_verts, t_norms, uvs, tris)

    def add_cylinder(
        self,
        mat_idx: int,
        r_top: float,
        r_bot: float,
        height: float,
        center: Tuple[float, float, float] = (0.0, 0.0, 0.0),
        segments: int = 12,
        rot_xyz: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    ) -> None:
        hy = height * 0.5
        verts: List[Tuple[float, float, float]] = []
        norms: List[Tuple[float, float, float]] = []
        uvs: List[Tuple[float, float]] = []
        tris: List[Tuple[int, int, int]] = []

        for i in range(segments + 1):
            u = i / segments
            ang = u * math.pi * 2.0
            ca, sa = math.cos(ang), math.sin(ang)
            p_bot = self._transform_point((ca * r_bot, -hy, sa * r_bot), center, rot_xyz)
            p_top = self._transform_point((ca * r_top, hy, sa * r_top), center, rot_xyz)
            n = self._transform_normal((ca, (r_bot - r_top) / max(0.1, height), sa), rot_xyz)
            verts.extend([p_bot, p_top])
            norms.extend([n, n])
            uvs.extend([(u, 0.0), (u, 1.0)])

            if i < segments:
                b = i * 2
                tris.append((b, b + 1, b + 2))
                tris.append((b + 1, b + 3, b + 2))

        self._append_Raw(mat_idx, verts, norms, uvs, tris)

        # Top & Bottom caps
        if r_top > 0.01:
            c_verts = [self._transform_point((0.0, hy, 0.0), center, rot_xyz)]
            c_norms = [self._transform_normal((0.0, 1.0, 0.0), rot_xyz)]
            c_uvs = [(0.5, 0.5)]
            c_tris = []
            for i in range(segments + 1):
                ang = (i / segments) * math.pi * 2.0
                ca, sa = math.cos(ang), math.sin(ang)
                c_verts.append(self._transform_point((ca * r_top, hy, sa * r_top), center, rot_xyz))
                c_norms.append(c_norms[0])
                c_uvs.append((0.5 + 0.5 * ca, 0.5 + 0.5 * sa))
                if i < segments:
                    c_tris.append((0, i + 2, i + 1))
            self._append_Raw(mat_idx, c_verts, c_norms, c_uvs, c_tris)

    def add_pitched_roof(
        self,
        roof_mat: int,
        trim_mat: int,
        width: float,
        depth: float,
        height: float,
        base_y: float,
        overhang: float = 1.3,
        upturned_tips: bool = False,
    ) -> None:
        eave_w = width + overhang * 2.0
        eave_d = depth + overhang * 2.0
        slope_len = math.hypot(eave_w * 0.5, height)
        slope_ang = math.atan2(height, eave_w * 0.5)

        for side in (-1.0, 1.0):
            self.add_box(
                roof_mat,
                (slope_len, 0.42, eave_d),
                center=(side * (eave_w * 0.24), base_y + height * 0.48, 0.0),
                rot_xyz=(0.0, 0.0, -side * slope_ang),
                uv_scale=(eave_d / 4.0, slope_len / 4.0),
            )
            # Exposed rafters under eaves
            for rz in np.linspace(-eave_d * 0.44, eave_d * 0.44, 7):
                self.add_box(
                    trim_mat,
                    (slope_len * 1.02, 0.22, 0.22),
                    center=(side * (eave_w * 0.25), base_y + height * 0.44, float(rz)),
                    rot_xyz=(0.0, 0.0, -side * slope_ang),
                )

        # Ridge beam
        self.add_box(
            trim_mat,
            (0.8, 0.72, eave_d + 0.6),
            center=(0.0, base_y + height + 0.08, 0.0),
        )

        # Gable triangles filled with stepped horizontal bands
        for gz in (-depth * 0.48, depth * 0.48):
            for step in range(4):
                frac = (step + 0.5) / 4.0
                gw = width * (1.0 - frac * 0.92)
                gy = base_y + frac * height * 0.88
                self.add_box(trim_mat, (gw, height * 0.24, 0.35), center=(0.0, gy, gz))

        if upturned_tips:
            # Traditional Vietnamese upturned dragon-tail eave horns (Mái đao cong)
            for sx in (-1.0, 1.0):
                for sz in (-1.0, 1.0):
                    self.add_cylinder(
                        trim_mat,
                        0.08,
                        0.42,
                        2.1,
                        center=(sx * (eave_w * 0.48), base_y + 0.85, sz * (eave_d * 0.48)),
                        segments=8,
                        rot_xyz=(sz * 0.45, 0.0, -sx * 0.48),
                    )

    def save(self, out_path: Path) -> None:
        buffer_bytes = bytearray()
        buffer_views: List[Dict] = []
        accessors: List[Dict] = []
        gltf_primitives: List[Dict] = []

        def pad4(b: bytearray) -> None:
            while len(b) % 4 != 0:
                b.append(0)

        for mat_idx, prim in self.primitives.items():
            if not prim["idx"]:
                continue

            pos_list = prim["pos"]
            norm_list = prim["norm"]
            uv_list = prim["uv"]
            idx_list = prim["idx"]
            v_count = len(pos_list) // 3

            # Compute min/max for POSITION accessor (required by GLTF 2.0 spec)
            xs = pos_list[0::3]
            ys = pos_list[1::3]
            zs = pos_list[2::3]
            p_min = [min(xs), min(ys), min(zs)]
            p_max = [max(xs), max(ys), max(zs)]

            # 1. POSITION bufferView & accessor
            pos_offset = len(buffer_bytes)
            buffer_bytes.extend(struct.pack(f"<{len(pos_list)}f", *pos_list))
            pos_len = len(buffer_bytes) - pos_offset
            pad4(buffer_bytes)
            bv_pos = len(buffer_views)
            buffer_views.append(
                {"buffer": 0, "byteOffset": pos_offset, "byteLength": pos_len, "target": 34962}
            )
            acc_pos = len(accessors)
            accessors.append(
                {
                    "bufferView": bv_pos,
                    "componentType": 5126,
                    "count": v_count,
                    "type": "VEC3",
                    "min": p_min,
                    "max": p_max,
                }
            )

            # 2. NORMAL bufferView & accessor
            norm_offset = len(buffer_bytes)
            buffer_bytes.extend(struct.pack(f"<{len(norm_list)}f", *norm_list))
            norm_len = len(buffer_bytes) - norm_offset
            pad4(buffer_bytes)
            bv_norm = len(buffer_views)
            buffer_views.append(
                {"buffer": 0, "byteOffset": norm_offset, "byteLength": norm_len, "target": 34962}
            )
            acc_norm = len(accessors)
            accessors.append(
                {
                    "bufferView": bv_norm,
                    "componentType": 5126,
                    "count": v_count,
                    "type": "VEC3",
                }
            )

            # 3. TEXCOORD_0 bufferView & accessor
            uv_offset = len(buffer_bytes)
            buffer_bytes.extend(struct.pack(f"<{len(uv_list)}f", *uv_list))
            uv_len = len(buffer_bytes) - uv_offset
            pad4(buffer_bytes)
            bv_uv = len(buffer_views)
            buffer_views.append(
                {"buffer": 0, "byteOffset": uv_offset, "byteLength": uv_len, "target": 34962}
            )
            acc_uv = len(accessors)
            accessors.append(
                {
                    "bufferView": bv_uv,
                    "componentType": 5126,
                    "count": v_count,
                    "type": "VEC2",
                }
            )

            # 4. INDICES bufferView & accessor (UNSIGNED_INT 5125)
            idx_offset = len(buffer_bytes)
            buffer_bytes.extend(struct.pack(f"<{len(idx_list)}I", *idx_list))
            idx_len = len(buffer_bytes) - idx_offset
            pad4(buffer_bytes)
            bv_idx = len(buffer_views)
            buffer_views.append(
                {"buffer": 0, "byteOffset": idx_offset, "byteLength": idx_len, "target": 34963}
            )
            acc_idx = len(accessors)
            accessors.append(
                {
                    "bufferView": bv_idx,
                    "componentType": 5125,
                    "count": len(idx_list),
                    "type": "SCALAR",
                }
            )

            gltf_primitives.append(
                {
                    "attributes": {
                        "POSITION": acc_pos,
                        "NORMAL": acc_norm,
                        "TEXCOORD_0": acc_uv,
                    },
                    "indices": acc_idx,
                    "material": mat_idx,
                }
            )

        b64_data = base64.b64encode(bytes(buffer_bytes)).decode("ascii")
        gltf_json = {
            "asset": {
                "version": "2.0",
                "generator": "FreeGuy2-NaHang-StaticAssetBuilder",
            },
            "scene": 0,
            "scenes": [{"name": self.name, "nodes": [0]}],
            "nodes": [{"name": self.name, "mesh": 0}],
            "meshes": [{"name": f"{self.name}_Mesh", "primitives": gltf_primitives}],
            "materials": self.materials,
            "buffers": [
                {
                    "byteLength": len(buffer_bytes),
                    "uri": f"data:application/octet-stream;base64,{b64_data}",
                }
            ],
            "bufferViews": buffer_views,
            "accessors": accessors,
        }
        out_path.write_text(json.dumps(gltf_json, indent=2), encoding="utf-8")


# ==============================================================================
# PART 3: BUILD THE 7 DETAILED STATIC .GLTF MODELS
# ==============================================================================


def build_tay_stilt_house_gltf() -> None:
    """1. Traditional Tày Ethnic Stilt House (Nhà Sàn Tày Nà Hang)."""
    b = GltfModelBuilder("TayStiltHouse")
    m_wood_dark = b.add_material("stilt_wood", "#54301a", roughness=0.86)
    m_bamboo_wall = b.add_material("bamboo_wall", "#9e6b3b", roughness=0.82)
    m_thatch = b.add_material("roof_thatch", "#8c693a", roughness=0.92)
    m_stone = b.add_material("footing_stone", "#858c88", roughness=0.88)
    m_shutter = b.add_material("shutter_green", "#2f6e44", roughness=0.75)
    m_window = b.add_material("window_glow", "#ffe89e", roughness=0.3, emissive_hex="#ffbe42")
    m_lantern = b.add_material("lantern_red", "#e03c28", roughness=0.4, emissive_hex="#ff5938")

    w, d = 15.0, 11.0
    stilt_h = 4.2
    wall_h = 5.4

    # Deep stepped stone retaining terrace pad (-8.5m to 0.0m) so stilts never float on slopes
    b.add_box(m_stone, (w + 4.2, 8.5, d + 5.8), center=(0.0, -4.25, 0.9), uv_scale=(4.0, 2.0))
    b.add_box(m_stone, (w + 6.4, 5.0, d + 8.0), center=(0.0, -6.0, 0.9), uv_scale=(5.0, 1.5))

    # 12 Stilt columns (4x3 grid) on bevelled stone footings + diagonal cross-bracing beams
    for sx in (-6.4, -2.1, 2.1, 6.4):
        for sz in (-4.4, 0.0, 4.4):
            b.add_cylinder(m_stone, 0.58, 0.76, 1.2, center=(sx, 0.25, sz), segments=8)
            b.add_cylinder(m_wood_dark, 0.36, 0.42, stilt_h, center=(sx, stilt_h * 0.5 + 0.2, sz), segments=10)
        # Longitudinal floor girders & lower tie beams
        b.add_box(m_wood_dark, (0.42, 0.48, d + 2.8), center=(sx, stilt_h - 0.1, 0.6))
        b.add_box(m_wood_dark, (0.28, 0.32, d - 0.5), center=(sx, stilt_h * 0.48, 0.0))

    # Stacked firewood logs stored neatly under the stilt house
    for row in range(3):
        for col in range(5):
            b.add_cylinder(
                m_bamboo_wall,
                0.24,
                0.24,
                2.2,
                center=(-4.2 + col * 0.52, 0.3 + row * 0.44, -1.8),
                segments=8,
                rot_xyz=(0.0, 0.0, math.pi * 0.5),
            )

    # Elevated wooden deck + front open veranda (Sàn phơi)
    b.add_box(m_wood_dark, (w + 1.8, 0.52, d + 3.6), center=(0.0, stilt_h + 0.2, 0.9))

    # Veranda balustrade railings + 18 turned spindles
    b.add_box(m_wood_dark, (w - 3.6, 0.22, 0.24), center=(-1.6, stilt_h + 1.45, d * 0.5 + 2.5))
    for rx in np.linspace(-w * 0.5 - 0.4, w * 0.5 - 3.8, 14):
        b.add_box(m_bamboo_wall, (0.16, 1.1, 0.16), center=(float(rx), stilt_h + 0.9, d * 0.5 + 2.5))

    # 9-Step Sloped Wooden Staircase with Twin Handrails
    stair_x = w * 0.34
    for step in range(9):
        frac = step / 8.0
        sy = 0.35 + frac * stilt_h
        sz = (d * 0.5 + 5.8) - frac * 3.1
        b.add_box(m_bamboo_wall, (2.2, 0.22, 0.52), center=(stair_x, sy, sz))
    for rail_side in (-1.05, 1.05):
        b.add_box(
            m_wood_dark,
            (0.2, 0.24, 5.4),
            center=(stair_x + rail_side, stilt_h * 0.58 + 0.8, d * 0.5 + 4.2),
            rot_xyz=(0.68, 0.0, 0.0),
        )

    # Main Woven-Bamboo & Timber Cabin
    cabin_y = stilt_h + 0.45
    b.add_box(
        m_bamboo_wall,
        (w, wall_h, d),
        center=(0.0, cabin_y + wall_h * 0.5, 0.0),
        uv_scale=(3.0, 2.0),
    )

    # Front Door + 4 Windows with Open Shutters & Flower Planters
    b.add_box(m_wood_dark, (2.2, 3.8, 0.38), center=(0.0, cabin_y + 1.9, d * 0.5 + 0.06))
    for wx in (-4.6, 4.6):
        b.add_box(m_window, (2.0, 2.0, 0.3), center=(wx, cabin_y + 3.0, d * 0.5 + 0.05))
        for s_dir in (-1.0, 1.0):
            b.add_box(
                m_shutter,
                (0.62, 2.1, 0.34),
                center=(wx + s_dir * 1.28, cabin_y + 3.0, d * 0.5 + 0.09),
            )

    # Side windows
    for wz in (-2.6, 2.6):
        for sx in (-1.0, 1.0):
            b.add_box(
                m_window,
                (0.3, 1.8, 1.8),
                center=(sx * (w * 0.5 + 0.05), cabin_y + 3.0, wz),
            )

    # Steep Palm-Thatch Roof + Crossed Khau Cút Gable Horns
    roof_base = cabin_y + wall_h
    b.add_pitched_roof(m_thatch, m_wood_dark, w + 1.4, d + 2.4, 5.4, roof_base, overhang=1.5)
    for gz in (-d * 0.5 - 1.8, d * 0.5 + 1.8):
        for ang in (-0.52, 0.52):
            b.add_box(
                m_wood_dark,
                (0.24, 2.2, 0.24),
                center=(0.0, roof_base + 5.7, gz),
                rot_xyz=(0.0, 0.0, ang),
            )

    # 4 Glowing Red Silk Lanterns under the Eaves
    for lx in (-w * 0.48, w * 0.48):
        for lz in (-d * 0.45, d * 0.5 + 1.8):
            b.add_cylinder(m_lantern, 0.36, 0.36, 0.72, center=(lx, roof_base - 0.45, lz), segments=10)

    b.save(MODELS_DIR / "tay_stilt_house.gltf")


def build_lakeview_cafe_gltf() -> None:
    """2. Na Hang Lakeview Café (996X+4RX Scenic Overlook)."""
    b = GltfModelBuilder("NaHangLakeviewCafe")
    m_plaster = b.add_material("wall_plaster", "#fff5df", roughness=0.74)
    m_timber = b.add_material("wall_timber", "#683b21", roughness=0.84)
    m_stone = b.add_material("stone_masonry", "#7e8581", roughness=0.88)
    m_roof = b.add_material("roof_clay_tiles", "#c44930", roughness=0.68)
    m_awning = b.add_material("awning_red", "#d94838", roughness=0.62)
    m_shutter = b.add_material("shutter_green", "#3b7a4c", roughness=0.74)
    m_window = b.add_material("window_glow", "#ffe89e", roughness=0.28, emissive_hex="#ffbe42")
    m_foliage = b.add_material("planter_fern", "#3d8536", roughness=0.78)

    w, d, wall_h = 16.0, 12.0, 8.4

    # Deep stone masonry retaining sub-foundation (-9.0m to 0.0m) + front stone steps
    b.add_box(m_stone, (w + 8.4, 9.0, d + 8.8), center=(0.0, -4.5, 0.8), uv_scale=(5.0, 2.5))
    b.add_box(m_stone, (w + 10.6, 5.5, d + 11.0), center=(0.0, -6.25, 0.8), uv_scale=(6.0, 1.8))
    for st in range(5):
        b.add_box(
            m_stone,
            (4.6, 0.45, 0.85),
            center=(-2.2, -0.15 - st * 0.35, d * 0.5 + 5.2 + st * 0.65),
        )

    # Wrap-around redwood viewing terrace & perimeter railings
    b.add_box(m_timber, (w + 8.0, 0.55, d + 8.5), center=(0.0, 0.28, 0.8))
    for rx in (-w * 0.5 - 3.7, w * 0.5 + 3.7):
        b.add_box(m_timber, (0.28, 1.15, d + 8.2), center=(rx, 0.95, 0.8))
    b.add_box(m_timber, (w + 7.6, 1.15, 0.28), center=(0.0, 0.95, d * 0.5 + 4.8))

    # Ground-floor stone skirt + Two-story plaster & half-timber body
    b.add_box(m_stone, (w + 0.4, 2.2, d + 0.4), center=(0.0, 1.35, 0.0), uv_scale=(4.0, 1.0))
    b.add_box(m_plaster, (w, wall_h, d), center=(0.0, wall_h * 0.5 + 0.4, 0.0), uv_scale=(3.0, 2.0))

    # Espresso Counter Window & Front Entrance
    b.add_box(m_timber, (2.4, 3.8, 0.4), center=(-2.2, 2.3, d * 0.5 + 0.08))
    b.add_box(m_window, (4.2, 2.2, 0.35), center=(3.4, 2.8, d * 0.5 + 0.08))
    b.add_box(m_timber, (4.6, 0.35, 1.1), center=(3.4, 1.65, d * 0.5 + 0.45))

    # Upper story panoramic lakeview windows with shutters & flower boxes
    for wx in (-4.8, 0.0, 4.8):
        b.add_box(m_window, (2.2, 2.1, 0.32), center=(wx, 6.2, d * 0.5 + 0.06))
        for s_dir in (-1.0, 1.0):
            b.add_box(m_shutter, (0.58, 2.2, 0.36), center=(wx + s_dir * 1.38, 6.2, d * 0.5 + 0.09))
        b.add_box(m_timber, (2.4, 0.48, 0.65), center=(wx, 4.9, d * 0.5 + 0.32))
        b.add_box(m_foliage, (2.2, 0.45, 0.52), center=(wx, 5.25, d * 0.5 + 0.32))

    # Striped Scalloped Front Awning + Side Timber Pergola
    b.add_box(
        m_awning,
        (w * 0.88, 0.35, 4.0),
        center=(0.0, 4.25, d * 0.5 + 1.8),
        rot_xyz=(0.28, 0.0, 0.0),
    )
    for beam_z in np.linspace(-d * 0.4, d * 0.5, 6):
        b.add_box(m_timber, (3.6, 0.25, 0.25), center=(w * 0.5 + 1.8, 3.8, float(beam_z)))

    # 3 Outdoor Café Tables with Octagonal Parasols & Chairs on the Forecourt Deck
    for tx in (-5.4, 0.0, 5.4):
        tz = d * 0.5 + 2.9
        b.add_cylinder(m_plaster, 1.15, 1.15, 0.14, center=(tx, 1.32, tz), segments=12)
        b.add_cylinder(m_timber, 0.14, 0.22, 0.85, center=(tx, 0.85, tz), segments=8)
        b.add_cylinder(m_timber, 0.09, 0.09, 2.4, center=(tx, 1.75, tz), segments=8)
        b.add_cylinder(m_awning, 0.08, 2.05, 0.95, center=(tx, 2.95, tz), segments=8)
        # 2 Chairs per table
        for cx_off in (-1.45, 1.45):
            b.add_box(m_timber, (0.65, 0.55, 0.65), center=(tx + cx_off, 0.78, tz))

    # Pitched Clay-Tile Roof + Front Dormer Window
    b.add_pitched_roof(m_roof, m_timber, w, d, 5.2, wall_h + 0.4, overhang=1.4)
    b.add_box(m_plaster, (3.4, 2.4, 2.8), center=(0.0, wall_h + 2.1, d * 0.34))
    b.add_box(m_window, (1.8, 1.5, 0.3), center=(0.0, wall_h + 2.1, d * 0.34 + 1.42))
    b.add_pitched_roof(m_roof, m_timber, 3.6, 3.0, 1.6, wall_h + 3.2, overhang=0.5)

    b.save(MODELS_DIR / "lakeview_cafe.gltf")


def build_pac_ta_temple_gltf() -> None:
    """3. Đền Pác Tạ (Ancient Temple at the Foot of Núi Pác Tạ)."""
    b = GltfModelBuilder("DenPacTaTemple")
    m_plaster = b.add_material("wall_plaster", "#f7ecd2", roughness=0.76)
    m_vermilion = b.add_material("temple_red", "#a8241c", roughness=0.62)
    m_gold = b.add_material("gold_trim", "#e8b93a", roughness=0.35, metalness=0.35)
    m_stone = b.add_material("stone_masonry", "#808783", roughness=0.86)
    m_lantern = b.add_material("lantern_glow", "#ffe285", roughness=0.3, emissive_hex="#ffae2b")

    w, d, wall_h = 18.0, 14.0, 7.2

    # Deep Stepped Stone Sanctuary Foundation (-8.5m to 1.2m) + Dragon Balustrade Steps
    b.add_box(m_stone, (w + 7.2, 8.5, d + 14.5), center=(0.0, -4.25, 2.2), uv_scale=(5.0, 2.5))
    b.add_box(m_stone, (w + 6.0, 1.2, d + 8.0), center=(0.0, 0.6, 1.5), uv_scale=(4.0, 4.0))
    for st in range(4):
        b.add_box(m_stone, (5.2, 0.38, 0.9), center=(0.0, 0.2 + st * 0.28, d * 0.5 + 6.8 - st * 0.7))
    b.add_box(m_plaster, (w, wall_h, d), center=(0.0, wall_h * 0.5 + 1.1, 0.0), uv_scale=(3.0, 2.0))

    # 6 Vermilion Pillars on Stone Lotus Bases across the Front Colonnade
    for px in np.linspace(-7.5, 7.5, 6):
        b.add_cylinder(m_stone, 0.62, 0.75, 0.55, center=(float(px), 1.4, d * 0.5 + 1.3), segments=10)
        b.add_cylinder(
            m_vermilion,
            0.44,
            0.48,
            wall_h,
            center=(float(px), wall_h * 0.5 + 1.2, d * 0.5 + 1.3),
            segments=12,
        )

    # 3 Carved Gilded Sanctuary Doors
    for dx in (-4.5, 0.0, 4.5):
        b.add_box(m_vermilion, (2.6, 4.6, 0.35), center=(dx, 3.5, d * 0.5 + 0.06))
        b.add_box(m_gold, (2.2, 0.55, 0.4), center=(dx, 6.2, d * 0.5 + 0.12))

    # Double-Tiered Curved Vietnamese Temple Roof (Mái Đao Cong) with Upturned Tips
    b.add_pitched_roof(
        m_vermilion, m_gold, w + 2.6, d + 2.8, 3.6, wall_h + 0.8, overhang=1.6, upturned_tips=True
    )
    b.add_pitched_roof(
        m_vermilion,
        m_gold,
        w * 0.72,
        d * 0.72,
        3.4,
        wall_h + 3.4,
        overhang=1.4,
        upturned_tips=True,
    )

    # Forecourt Ornate Stone Incense Urn (Lư Hương Đá)
    b.add_box(m_stone, (2.4, 1.8, 1.6), center=(0.0, 2.0, d * 0.5 + 3.4))
    b.add_cylinder(m_gold, 0.55, 0.45, 0.9, center=(0.0, 3.2, d * 0.5 + 3.4), segments=10)

    # Tam Quan 3-Arched Ceremonial Gate at the Courtyard Entrance
    gate_z = d * 0.5 + 6.2
    for gx in (-5.2, -1.8, 1.8, 5.2):
        b.add_box(m_stone, (0.95, 6.4, 0.95), center=(gx, 3.6, gate_z))
        b.add_cylinder(m_lantern, 0.32, 0.32, 0.65, center=(gx, 5.6, gate_z + 0.65), segments=8)
    b.add_pitched_roof(
        m_vermilion, m_gold, 12.0, 2.4, 2.1, 6.4, overhang=0.9, upturned_tips=True
    )

    b.save(MODELS_DIR / "pac_ta_temple.gltf")


def build_ben_thuyen_pavilion_gltf() -> None:
    """4. Octagonal Lakeside Pavilion (Nhà Chờ Bến Thuyền / Vọng Cảnh Đài)."""
    b = GltfModelBuilder("BenThuyenPavilion")
    m_stone = b.add_material("stone_masonry", "#808783", roughness=0.86)
    m_vermilion = b.add_material("pavilion_red", "#b22d22", roughness=0.62)
    m_roof = b.add_material("roof_clay_tiles", "#c44930", roughness=0.68)
    m_gold = b.add_material("gold_finial", "#e8b93a", roughness=0.35, metalness=0.35)
    m_wood = b.add_material("bench_wood", "#6b3e23", roughness=0.8)

    radius = 6.8
    wall_h = 5.4

    # Deep stepped octagonal stone foundation (-8.0m to 0.9m)
    b.add_cylinder(m_stone, radius + 1.6, radius + 2.8, 8.0, center=(0.0, -4.0, 0.0), segments=8)
    b.add_cylinder(m_stone, radius + 1.2, radius + 1.6, 0.9, center=(0.0, 0.45, 0.0), segments=8)

    # 8 Vermilion Columns + Perimeter Wooden Bench Railings
    for c in range(8):
        ang = (c / 8.0) * math.pi * 2.0
        px = math.cos(ang) * (radius - 0.85)
        pz = math.sin(ang) * (radius - 0.85)
        b.add_cylinder(m_vermilion, 0.38, 0.42, wall_h, center=(px, wall_h * 0.5 + 0.8, pz), segments=10)

        if c not in (0, 4):  # Leave front & back entrances open
            next_ang = ((c + 1) / 8.0) * math.pi * 2.0
            nx = math.cos(next_ang) * (radius - 0.85)
            nz = math.sin(next_ang) * (radius - 0.85)
            mx, mz = (px + nx) * 0.5, (pz + nz) * 0.5
            seg_len = math.hypot(nx - px, nz - pz)
            seg_rot = math.atan2(nx - px, nz - pz)
            b.add_box(m_wood, (0.55, 0.75, seg_len), center=(mx, 1.25, mz), rot_xyz=(0.0, seg_rot, 0.0))

    # Double-Tier Octagonal Pagoda Roof + Golden Lotus Finial
    b.add_cylinder(m_roof, 2.2, radius + 2.4, 3.2, center=(0.0, wall_h + 2.1, 0.0), segments=8)
    b.add_cylinder(m_roof, 0.2, radius * 0.78, 3.0, center=(0.0, wall_h + 4.6, 0.0), segments=8)
    b.add_cylinder(m_gold, 0.05, 0.45, 1.4, center=(0.0, wall_h + 6.6, 0.0), segments=8)

    b.save(MODELS_DIR / "ben_thuyen_pavilion.gltf")


def build_na_hang_tourist_boat_gltf() -> None:
    """5. Na Hang Sightseeing Tourist Boat (Tàu Du Lịch Lòng Hồ Na Hang)."""
    b = GltfModelBuilder("NaHangTouristBoat")
    m_hull = b.add_material("hull_white", "#f6f3ec", roughness=0.52)
    m_trim = b.add_material("trim_teal", "#197a68", roughness=0.48)
    m_deck = b.add_material("deck_wood", "#8a5630", roughness=0.8)
    m_canopy = b.add_material("canopy_coral", "#df5844", roughness=0.62)
    m_window = b.add_material("cabin_glass", "#ffe89e", roughness=0.25, emissive_hex="#ffbe42")
    m_ring = b.add_material("lifebuoy_orange", "#ff6b2b", roughness=0.5)

    # Hull body + Pointed Bow + Transom Stern
    b.add_box(m_hull, (4.4, 1.45, 11.2), center=(0.0, 0.65, -0.4))
    b.add_cylinder(
        m_hull,
        0.2,
        2.25,
        3.6,
        center=(0.0, 0.72, 6.8),
        segments=6,
        rot_xyz=(math.pi * 0.5, 0.0, 0.0),
    )
    b.add_box(m_trim, (4.56, 0.42, 11.4), center=(0.0, 1.05, -0.4))
    b.add_box(m_deck, (4.1, 0.22, 12.6), center=(0.0, 1.38, 0.2))

    # Passenger Cabin + Framed Panoramic Windows + Raised Pilot Wheelhouse
    b.add_box(m_hull, (3.6, 1.65, 7.6), center=(0.0, 2.2, -0.6))
    b.add_box(m_hull, (3.2, 2.1, 2.4), center=(0.0, 2.45, 3.6))
    b.add_box(m_window, (2.8, 0.85, 2.55), center=(0.0, 2.75, 3.62))

    for wz in (-3.0, -0.8, 1.4):
        b.add_box(m_window, (3.72, 0.78, 1.55), center=(0.0, 2.32, wz))

    # Upper Sun Canopy + Steel Support Stanchions + 4 Orange Lifebuoys
    b.add_box(m_canopy, (4.1, 0.28, 10.6), center=(0.0, 3.45, 0.2))
    for sx in (-1.75, 1.75):
        for sz in (-4.2, -1.2, 1.8, 4.6):
            b.add_cylinder(m_trim, 0.09, 0.09, 2.0, center=(sx, 2.4, sz), segments=6)
        for lz in (-2.2, 0.8):
            b.add_cylinder(
                m_ring,
                0.42,
                0.42,
                0.18,
                center=(sx * 1.08, 2.1, lz),
                segments=10,
                rot_xyz=(0.0, 0.0, math.pi * 0.5),
            )

    b.save(MODELS_DIR / "na_hang_tourist_boat.gltf")


def build_hydro_powerhouse_gltf() -> None:
    """6. Na Hang Hydroelectric Powerhouse & Switchyard (Nhà Máy Thủy Điện Tuyên Quang)."""
    b = GltfModelBuilder("NaHangHydroPowerhouse")
    m_concrete = b.add_material("dam_concrete", "#e3dfd6", roughness=0.72)
    m_steel_blue = b.add_material("hydro_roof_blue", "#2b607d", roughness=0.52, metalness=0.25)
    m_penstock = b.add_material("penstock_steel", "#c4ccd0", roughness=0.42, metalness=0.45)
    m_window = b.add_material("turbine_window", "#ffe89e", roughness=0.28, emissive_hex="#ffbe42")
    m_accent = b.add_material("safety_red", "#c84b31", roughness=0.55)

    w, d, wall_h = 32.0, 17.0, 13.5

    # Deep Concrete Tailrace Substructure (-9.5m to 0.0m) + Turbine Hall Main Structure
    b.add_box(m_concrete, (w + 2.4, 9.5, d + 4.0), center=(0.0, -4.75, 0.0), uv_scale=(4.0, 2.0))
    b.add_box(m_concrete, (w, wall_h, d), center=(0.0, wall_h * 0.5, 0.0), uv_scale=(4.0, 2.0))
    for px in np.linspace(-14.5, 14.5, 7):
        b.add_box(m_concrete, (0.95, wall_h + 0.4, d + 0.8), center=(float(px), wall_h * 0.5, 0.0))

    # 4 Tall Turbine Hall Clerestory Windows
    for wx in (-10.5, -3.5, 3.5, 10.5):
        b.add_box(m_window, (3.6, 8.2, 0.45), center=(wx, wall_h * 0.54, d * 0.5 + 0.08))

    # Blue Industrial Pitched Roof + Overhead Crane Clerestory Monitor
    b.add_pitched_roof(m_steel_blue, m_concrete, w, d, 4.0, wall_h, overhang=1.2)
    b.add_box(m_steel_blue, (w * 0.75, 2.2, 4.5), center=(0.0, wall_h + 3.6, 0.0))

    # 3 Massive Steel Penstock Pipes (Đường Ống Áp Lực) Climbing the Rear Dam Slope (-Z)
    for pipe_x in (-8.5, 0.0, 8.5):
        b.add_cylinder(
            m_penstock,
            1.65,
            1.65,
            18.5,
            center=(pipe_x, wall_h * 0.72, -d * 0.5 - 6.2),
            segments=14,
            rot_xyz=(0.75, 0.0, 0.0),
        )
        # Red steel stiffener rings
        for ring_t in (-4.0, 0.0, 4.0):
            b.add_cylinder(
                m_accent,
                1.82,
                1.82,
                0.55,
                center=(pipe_x, wall_h * 0.72 - ring_t * 0.68, -d * 0.5 - 6.2 - ring_t * 0.72),
                segments=14,
                rot_xyz=(0.75, 0.0, 0.0),
            )

    # Step-Up Transformer Switchyard & High-Voltage Gantry on the Side Deck
    for tx in (-9.0, 0.0, 9.0):
        b.add_box(m_penstock, (3.2, 3.4, 2.6), center=(tx, 1.7, -d * 0.5 - 2.2))
        for ins_x in (-0.8, 0.0, 0.8):
            b.add_cylinder(m_accent, 0.16, 0.24, 1.8, center=(tx + ins_x, 4.2, -d * 0.5 - 2.2), segments=8)

    # Overhead Transmission Gantry Frame
    for gx in (-12.5, 12.5):
        b.add_cylinder(m_penstock, 0.35, 0.55, 9.5, center=(gx, wall_h + 4.5, -d * 0.35), segments=8)
    b.add_box(m_penstock, (26.5, 0.55, 0.55), center=(0.0, wall_h + 9.0, -d * 0.35))

    b.save(MODELS_DIR / "hydro_powerhouse.gltf")


def build_ghibli_cottage_bakery_gltf() -> None:
    """7. Studio Ghibli Valley Cottage & QL279 Artisan Bakery."""
    b = GltfModelBuilder("GhibliCottageBakery")
    m_plaster = b.add_material("wall_plaster_timber", "#f8eed6", roughness=0.76)
    m_timber = b.add_material("wall_timber", "#6b3e23", roughness=0.84)
    m_stone = b.add_material("stone_masonry", "#7e8581", roughness=0.88)
    m_roof = b.add_material("roof_clay_tiles", "#c44930", roughness=0.68)
    m_shutter = b.add_material("shutter_green", "#3b7a4c", roughness=0.75)
    m_window = b.add_material("window_glow", "#ffe89e", roughness=0.3, emissive_hex="#ffbe42")
    m_flower = b.add_material("flower_coral", "#f0645a", roughness=0.7)

    w, d, wall_h = 13.5, 10.5, 7.0

    # Deep stone masonry retaining sub-foundation (-8.5m to 1.8m) + Warm Ghibli plaster body
    b.add_box(m_stone, (w + 3.2, 8.5, d + 4.2), center=(0.0, -4.25, 0.4), uv_scale=(4.0, 2.0))
    b.add_box(m_stone, (w + 5.2, 5.0, d + 6.2), center=(0.0, -6.0, 0.4), uv_scale=(5.0, 1.5))
    b.add_box(m_stone, (w + 0.4, 1.8, d + 0.4), center=(0.0, 0.9, 0.0), uv_scale=(3.0, 1.0))
    b.add_box(m_plaster, (w, wall_h, d), center=(0.0, wall_h * 0.5, 0.0), uv_scale=(2.0, 2.0))

    # Front Door + Porch Canopy + Windows with Shutters & Flower Planters
    b.add_box(m_timber, (2.1, 3.6, 0.38), center=(0.0, 1.8, d * 0.5 + 0.08))
    b.add_box(
        m_roof,
        (3.8, 0.32, 2.2),
        center=(0.0, 4.1, d * 0.5 + 0.95),
        rot_xyz=(0.26, 0.0, 0.0),
    )

    for wx in (-3.9, 3.9):
        b.add_box(m_window, (1.9, 1.95, 0.3), center=(wx, 3.9, d * 0.5 + 0.06))
        for s_dir in (-1.0, 1.0):
            b.add_box(m_shutter, (0.55, 2.05, 0.34), center=(wx + s_dir * 1.18, 3.9, d * 0.5 + 0.09))
        b.add_box(m_timber, (2.15, 0.45, 0.62), center=(wx, 2.7, d * 0.5 + 0.3))
        b.add_box(m_flower, (1.95, 0.4, 0.5), center=(wx, 3.02, d * 0.5 + 0.3))

    # Outdoor Wooden Bread Cart & Oak Barrels in front of the Cottage
    b.add_box(m_timber, (2.4, 1.1, 1.3), center=(-3.6, 0.75, d * 0.5 + 1.8))
    for bx_off in (2.8, 4.1):
        b.add_cylinder(m_timber, 0.48, 0.48, 1.15, center=(bx_off, 0.58, d * 0.5 + 1.5), segments=10)

    # Steep Pitched Clay-Tile Roof + Tall Brick Chimney with Twin Clay Pots
    b.add_pitched_roof(m_roof, m_timber, w, d, 4.4, wall_h, overhang=1.35)
    b.add_box(m_roof, (1.55, 4.6, 1.55), center=(w * 0.28, wall_h + 2.4, -d * 0.2))
    for pot_x in (-0.32, 0.32):
        b.add_cylinder(
            m_stone,
            0.22,
            0.26,
            0.75,
            center=(w * 0.28 + pot_x, wall_h + 5.0, -d * 0.2),
            segments=8,
        )

    b.save(MODELS_DIR / "ghibli_cottage_bakery.gltf")


def build_tonkin_snub_nosed_monkey_gltf() -> None:
    """8. Voọc Mũi Hếch Na Hang (Tonkin Snub-Nosed Monkey — Rhinopithecus avunculus)."""
    b = GltfModelBuilder("TonkinSnubNosedMonkey")
    m_slate_fur = b.add_material("monkey_slate_black", "#262b30", roughness=0.82)
    m_cream_fur = b.add_material("monkey_golden_cream", "#f5dfb0", roughness=0.76)
    m_blue_face = b.add_material("monkey_snub_blue", "#8ec5db", roughness=0.65)
    m_orange_throat = b.add_material("monkey_throat_orange", "#e8883a", roughness=0.72)
    m_stone_perch = b.add_material("karst_perch_stone", "#8e9692", roughness=0.88)

    # Mossy karst limestone rock perch (0.0m to 0.24m)
    b.add_cylinder(m_stone_perch, 0.44, 0.54, 0.24, center=(0.0, 0.12, 0.0), segments=8)

    # Seated/perched torso (black-slate back + golden-cream chest & orange throat patch)
    b.add_cylinder(m_slate_fur, 0.17, 0.20, 0.40, center=(0.0, 0.42, -0.02), segments=10, rot_xyz=(0.15, 0.0, 0.0))
    b.add_cylinder(m_cream_fur, 0.14, 0.16, 0.34, center=(0.0, 0.42, 0.05), segments=10, rot_xyz=(0.15, 0.0, 0.0))
    b.add_box(m_orange_throat, (0.16, 0.10, 0.08), center=(0.0, 0.56, 0.12))

    # Hind legs & Forearms resting on the limestone perch
    for side in (-1.0, 1.0):
        b.add_cylinder(m_slate_fur, 0.065, 0.055, 0.24, center=(side * 0.14, 0.28, 0.08), segments=8, rot_xyz=(-0.45, 0.0, 0.0))
        b.add_cylinder(m_slate_fur, 0.055, 0.045, 0.26, center=(side * 0.15, 0.42, 0.12), segments=8, rot_xyz=(0.55, 0.0, -side * 0.15))
        b.add_box(m_cream_fur, (0.08, 0.05, 0.10), center=(side * 0.14, 0.24, 0.20))

    # Head with fluffy cream cheek ruff, pale-blue facial mask & signature upturned snub nose
    b.add_cylinder(m_cream_fur, 0.16, 0.17, 0.20, center=(0.0, 0.68, 0.04), segments=10)
    b.add_cylinder(m_slate_fur, 0.15, 0.16, 0.12, center=(0.0, 0.74, 0.01), segments=10)
    b.add_box(m_blue_face, (0.17, 0.12, 0.06), center=(0.0, 0.67, 0.16))
    # Upturned snub nose ridge
    b.add_box(m_cream_fur, (0.06, 0.05, 0.05), center=(0.0, 0.68, 0.19), rot_xyz=(-0.45, 0.0, 0.0))

    # Long gracefully arched tail (0.75m) with iconic fluffy cream-white tail tuft
    b.add_cylinder(m_slate_fur, 0.038, 0.048, 0.42, center=(0.0, 0.36, -0.28), segments=8, rot_xyz=(-0.85, 0.0, 0.0))
    b.add_cylinder(m_slate_fur, 0.032, 0.038, 0.36, center=(0.0, 0.52, -0.52), segments=8, rot_xyz=(-0.35, 0.0, 0.0))
    b.add_cylinder(m_cream_fur, 0.02, 0.055, 0.18, center=(0.0, 0.66, -0.62), segments=8, rot_xyz=(-0.2, 0.0, 0.0))

    b.save(MODELS_DIR / "tonkin_snub_nosed_monkey.gltf")


def build_na_hang_white_egret_gltf() -> None:
    """9. Cò Trắng Lòng Hồ Na Hang (Great White Lake Egret — Egretta garzetta)."""
    b = GltfModelBuilder("NaHangWhiteEgret")
    m_white = b.add_material("egret_plumage_white", "#f8fafc", roughness=0.58)
    m_beak = b.add_material("egret_beak_gold", "#f59e0b", roughness=0.45)
    m_legs = b.add_material("egret_legs_slate", "#334155", roughness=0.75)

    # Slender wading legs (0.0m to 0.44m)
    for side in (-0.06, 0.06):
        b.add_cylinder(m_legs, 0.018, 0.016, 0.44, center=(side, 0.22, 0.0), segments=6)

    # Streamlined white body & folded tail plumes (0.42m to 0.58m)
    b.add_cylinder(
        m_white, 0.11, 0.14, 0.42, center=(0.0, 0.48, -0.02), segments=10, rot_xyz=(1.25, 0.0, 0.0)
    )
    for wing_s in (-1.0, 1.0):
        b.add_box(
            m_white,
            (0.06, 0.16, 0.38),
            center=(wing_s * 0.12, 0.49, -0.03),
            rot_xyz=(-0.18, wing_s * 0.08, 0.0),
        )

    # Graceful S-curved egret neck & head (reaching 0.92m height)
    b.add_cylinder(m_white, 0.042, 0.058, 0.26, center=(0.0, 0.64, 0.14), segments=8, rot_xyz=(-0.35, 0.0, 0.0))
    b.add_cylinder(m_white, 0.038, 0.042, 0.20, center=(0.0, 0.80, 0.16), segments=8, rot_xyz=(0.22, 0.0, 0.0))
    b.add_box(m_white, (0.09, 0.08, 0.12), center=(0.0, 0.88, 0.20))

    # Pointed golden-yellow spear bill
    b.add_cylinder(
        m_beak, 0.004, 0.026, 0.18, center=(0.0, 0.87, 0.33), segments=6, rot_xyz=(math.pi * 0.5, 0.0, 0.0)
    )

    b.save(MODELS_DIR / "na_hang_white_egret.gltf")


def build_song_gam_golden_carp_gltf() -> None:
    """10. Đàn Cá Lăng & Cá Chép Sông Gâm / Lòng Hồ Na Hang (3-Fish Swimming School)."""
    b = GltfModelBuilder("SongGamGoldenCarpSchool")
    m_gold_carp = b.add_material("carp_gold_orange", "#f59e0b", roughness=0.35, emissive_hex="#d97706")
    m_crimson_fin = b.add_material("carp_fin_crimson", "#ef4444", roughness=0.45)
    m_ca_lang = b.add_material("ca_lang_silver_bronze", "#94a3b8", roughness=0.38)

    fish_configs = [
        (0.0, 0.18, 0.35, 1.0, m_gold_carp),
        (-0.55, 0.14, -0.25, 0.86, m_ca_lang),
        (0.52, 0.16, -0.32, 0.90, m_gold_carp),
    ]
    for fx, fy, fz, scale, body_mat in fish_configs:
        # Torpedo fish body + tapered snout + forked tail fin
        b.add_cylinder(
            body_mat,
            0.05 * scale,
            0.11 * scale,
            0.48 * scale,
            center=(fx, fy, fz + 0.10 * scale),
            segments=8,
            rot_xyz=(math.pi * 0.5, 0.0, 0.0),
        )
        b.add_cylinder(
            body_mat,
            0.11 * scale,
            0.03 * scale,
            0.44 * scale,
            center=(fx, fy, fz - 0.22 * scale),
            segments=8,
            rot_xyz=(math.pi * 0.5, 0.0, 0.0),
        )
        # Dorsal fin & forked caudal tail
        b.add_box(m_crimson_fin, (0.02 * scale, 0.12 * scale, 0.18 * scale), center=(fx, fy + 0.10 * scale, fz))
        b.add_box(
            m_crimson_fin,
            (0.02 * scale, 0.20 * scale, 0.16 * scale),
            center=(fx, fy, fz - 0.46 * scale),
            rot_xyz=(0.25, 0.0, 0.0),
        )

    b.save(MODELS_DIR / "song_gam_golden_carp.gltf")


def build_na_hang_highland_horse_gltf() -> None:
    """11. Ngựa Vùng Cao & Ngựa Bạch Tuyên Quang (Na Hang Highland Horse — 1.56m tall)."""
    b = GltfModelBuilder("NaHangHighlandHorse")
    m_coat = b.add_material("horse_coat_chestnut", "#9a522b", roughness=0.72)
    m_mane = b.add_material("horse_mane_dark", "#2d1e16", roughness=0.82)
    m_hoof = b.add_material("horse_hoof_slate", "#222629", roughness=0.85)
    m_blanket = b.add_material("tay_brocade_blanket", "#c8372d", roughness=0.68)
    m_gold_trim = b.add_material("brocade_gold_trim", "#e8b93a", roughness=0.45)

    # 4 sturdy highland horse legs (0.0m to 0.78m) + dark hooves
    for lx in (-0.18, 0.18):
        for lz in (-0.46, 0.46):
            b.add_cylinder(m_coat, 0.065, 0.085, 0.68, center=(lx, 0.44, lz), segments=8)
            b.add_cylinder(m_hoof, 0.068, 0.075, 0.12, center=(lx, 0.06, lz), segments=8)

    # Muscular barrel torso (0.72m to 1.16m) + rounded chest & hindquarters
    b.add_cylinder(
        m_coat, 0.25, 0.27, 1.12, center=(0.0, 0.94, 0.0), segments=12, rot_xyz=(math.pi * 0.5, 0.0, 0.0)
    )
    b.add_box(m_coat, (0.44, 0.42, 0.36), center=(0.0, 0.96, 0.42))
    b.add_box(m_coat, (0.46, 0.42, 0.36), center=(0.0, 0.95, -0.42))

    # Traditional Tày–Mông Highland Brocade Saddle Blanket with Gold Trim
    b.add_box(m_blanket, (0.54, 0.28, 0.52), center=(0.0, 1.08, 0.02))
    b.add_box(m_gold_trim, (0.56, 0.06, 0.54), center=(0.0, 0.96, 0.02))

    # Arched neck (reaching 1.44m) + flowing dark mane ridge + head & muzzle (1.56m)
    b.add_cylinder(
        m_coat, 0.14, 0.20, 0.52, center=(0.0, 1.24, 0.54), segments=10, rot_xyz=(0.55, 0.0, 0.0)
    )
    b.add_box(m_mane, (0.07, 0.48, 0.12), center=(0.0, 1.28, 0.45), rot_xyz=(0.55, 0.0, 0.0))
    b.add_box(m_coat, (0.20, 0.22, 0.42), center=(0.0, 1.42, 0.76), rot_xyz=(0.42, 0.0, 0.0))
    # Pointed horse ears (reaching 1.56m)
    for ex in (-0.07, 0.07):
        b.add_cylinder(m_coat, 0.01, 0.035, 0.12, center=(ex, 1.54, 0.64), segments=6)

    # Flowing dark horse tail at the rear (-Z)
    b.add_cylinder(
        m_mane, 0.04, 0.09, 0.62, center=(0.0, 0.76, -0.68), segments=8, rot_xyz=(-0.38, 0.0, 0.0)
    )

    b.save(MODELS_DIR / "na_hang_highland_horse.gltf")


def build_na_hang_flying_egret_gltf() -> None:
    """12. Cò Trắng Sải Cánh Bay Lượn Lòng Hồ Na Hang (Flying Egret with 1.36m Outspread Wings)."""
    b = GltfModelBuilder("NaHangFlyingEgret")
    m_white = b.add_material("egret_body_white", "#f8fafc", roughness=0.55)
    m_wing_left = b.add_material("bird_wing_left", "#f1f5f9", roughness=0.52)
    m_wing_right = b.add_material("bird_wing_right", "#f1f5f9", roughness=0.52)
    m_beak = b.add_material("egret_beak_gold", "#f59e0b", roughness=0.45)
    m_legs = b.add_material("egret_legs_slate", "#334155", roughness=0.75)

    # Streamlined horizontal flying body & fanned tail plumes
    b.add_cylinder(
        m_white, 0.085, 0.115, 0.48, center=(0.0, 0.0, 0.0), segments=10, rot_xyz=(math.pi * 0.5, 0.0, 0.0)
    )
    b.add_box(m_white, (0.22, 0.03, 0.24), center=(0.0, 0.02, -0.30), rot_xyz=(-0.08, 0.0, 0.0))

    # Outstretched S-curved neck, head & golden spear bill (+Z forward)
    b.add_cylinder(
        m_white, 0.038, 0.052, 0.26, center=(0.0, 0.05, 0.30), segments=8, rot_xyz=(math.pi * 0.42, 0.0, 0.0)
    )
    b.add_box(m_white, (0.085, 0.075, 0.12), center=(0.0, 0.08, 0.44))
    b.add_cylinder(
        m_beak, 0.004, 0.024, 0.18, center=(0.0, 0.075, 0.56), segments=6, rot_xyz=(math.pi * 0.5, 0.0, 0.0)
    )

    # Trailing streamlined legs (-Z rearward)
    for sx in (-0.045, 0.045):
        b.add_cylinder(
            m_legs, 0.014, 0.016, 0.36, center=(sx, -0.04, -0.36), segments=6, rot_xyz=(math.pi * 0.52, 0.0, 0.0)
        )

    # Left & Right outspread wings (separate materials so Three.js can flap each wing mesh independently)
    for side, w_mat in ((-1.0, m_wing_left), (1.0, m_wing_right)):
        # Inner wing panel
        b.add_box(
            w_mat,
            (0.38, 0.032, 0.26),
            center=(side * 0.24, 0.03, 0.02),
            rot_xyz=(0.0, side * -0.08, side * 0.12),
        )
        # Outer primary feathers panel
        b.add_box(
            w_mat,
            (0.36, 0.024, 0.20),
            center=(side * 0.54, 0.06, -0.03),
            rot_xyz=(0.0, side * -0.18, side * -0.06),
        )

    b.save(MODELS_DIR / "na_hang_flying_egret.gltf")


def build_na_hang_forest_bird_gltf() -> None:
    """13. Chim Rừng & Bói Cá Na Hang (Emerald-Blue & Sunset-Orange Forest Songbird / Kingfisher)."""
    b = GltfModelBuilder("NaHangForestBird")
    m_teal_back = b.add_material("bird_teal_plumage", "#0284c7", roughness=0.48)
    m_orange_breast = b.add_material("bird_orange_breast", "#f97316", roughness=0.55)
    m_wing_left = b.add_material("bird_wing_left", "#0369a1", roughness=0.5)
    m_wing_right = b.add_material("bird_wing_right", "#0369a1", roughness=0.5)
    m_white = b.add_material("bird_collar_white", "#f8fafc", roughness=0.6)
    m_beak = b.add_material("bird_beak_dark", "#1e293b", roughness=0.45)

    # Slender legs for perching on branches, roofs & railings (0.0m to 0.10m)
    for sx in (-0.035, 0.035):
        b.add_cylinder(m_beak, 0.01, 0.01, 0.10, center=(sx, 0.05, 0.0), segments=6)

    # Plump songbird/kingfisher body (0.08m to 0.26m)
    b.add_cylinder(
        m_teal_back, 0.075, 0.085, 0.22, center=(0.0, 0.17, -0.01), segments=10, rot_xyz=(0.85, 0.0, 0.0)
    )
    b.add_cylinder(
        m_orange_breast, 0.068, 0.072, 0.18, center=(0.0, 0.16, 0.03), segments=10, rot_xyz=(0.85, 0.0, 0.0)
    )
    # Tail feathers
    b.add_box(m_teal_back, (0.07, 0.025, 0.16), center=(0.0, 0.11, -0.15), rot_xyz=(0.35, 0.0, 0.0))

    # Head, crest & pointed bill (reaching 0.36m height)
    b.add_box(m_white, (0.11, 0.045, 0.11), center=(0.0, 0.24, 0.05))
    b.add_cylinder(m_teal_back, 0.062, 0.068, 0.10, center=(0.0, 0.29, 0.06), segments=10)
    b.add_box(m_teal_back, (0.035, 0.065, 0.08), center=(0.0, 0.34, 0.04), rot_xyz=(-0.35, 0.0, 0.0))
    b.add_cylinder(
        m_beak, 0.004, 0.022, 0.11, center=(0.0, 0.29, 0.15), segments=6, rot_xyz=(math.pi * 0.5, 0.0, 0.0)
    )

    # Left & Right wings (separate materials so flying flocks & perching birds can flutter wings)
    for side, w_mat in ((-1.0, m_wing_left), (1.0, m_wing_right)):
        b.add_box(
            w_mat,
            (0.16, 0.04, 0.18),
            center=(side * 0.09, 0.18, -0.01),
            rot_xyz=(0.15, side * -0.12, side * 0.18),
        )

    b.save(MODELS_DIR / "na_hang_forest_bird.gltf")


def build_na_hang_lake_duck_gltf() -> None:
    """14. Vịt Trời & Uyên Ương Lòng Hồ Na Hang (Wild Mallard / Mandarin Lake Waterfowl)."""
    b = GltfModelBuilder("NaHangLakeDuck")
    m_body = b.add_material("duck_plumage_warm", "#cbd5e1", roughness=0.62)
    m_breast = b.add_material("duck_breast_chestnut", "#9a3412", roughness=0.65)
    m_head_teal = b.add_material("duck_head_emerald", "#047857", roughness=0.45)
    m_wing_spec = b.add_material("duck_wing_bronze", "#b45309", roughness=0.55)
    m_bill = b.add_material("duck_bill_gold", "#eab308", roughness=0.45)

    # Buoyant waterfowl hull sitting on the water surface (0.0m to 0.24m)
    b.add_cylinder(
        m_body, 0.13, 0.15, 0.46, center=(0.0, 0.12, -0.02), segments=10, rot_xyz=(math.pi * 0.5, 0.0, 0.0)
    )
    b.add_box(m_breast, (0.24, 0.16, 0.22), center=(0.0, 0.14, 0.16))
    for side in (-1.0, 1.0):
        b.add_box(m_wing_spec, (0.06, 0.12, 0.30), center=(side * 0.13, 0.16, -0.02), rot_xyz=(0.08, 0.0, 0.0))

    # Upturned tail feathers
    b.add_box(m_body, (0.14, 0.08, 0.14), center=(0.0, 0.18, -0.26), rot_xyz=(0.48, 0.0, 0.0))

    # Neck with white collar ring, emerald head & golden bill (reaching 0.44m)
    b.add_cylinder(m_body, 0.055, 0.068, 0.14, center=(0.0, 0.25, 0.18), segments=8, rot_xyz=(0.15, 0.0, 0.0))
    b.add_cylinder(m_head_teal, 0.065, 0.058, 0.12, center=(0.0, 0.35, 0.20), segments=10)
    b.add_box(m_bill, (0.065, 0.032, 0.11), center=(0.0, 0.34, 0.29))

    b.save(MODELS_DIR / "na_hang_lake_duck.gltf")


def build_na_hang_mountain_goat_gltf() -> None:
    """15. Dê Núi Đá Vôi Na Hang (Tuyên Quang Karst Limestone Mountain Goat — 1.06m tall)."""
    b = GltfModelBuilder("NaHangMountainGoat")
    m_coat = b.add_material("goat_coat_tan", "#d6c5a9", roughness=0.78)
    m_saddle = b.add_material("goat_saddle_brown", "#6b4c35", roughness=0.82)
    m_horn = b.add_material("goat_horn_charcoal", "#334155", roughness=0.65)
    m_beard = b.add_material("goat_beard_cream", "#f8fafc", roughness=0.75)

    # 4 nimble karst-climbing legs (0.0m to 0.50m)
    for lx in (-0.13, 0.13):
        for lz in (-0.30, 0.30):
            b.add_cylinder(m_coat, 0.045, 0.058, 0.46, center=(lx, 0.25, lz), segments=8)
            b.add_cylinder(m_horn, 0.048, 0.052, 0.07, center=(lx, 0.035, lz), segments=8)

    # Compact muscular torso (0.46m to 0.78m) + dark dorsal saddle patch
    b.add_cylinder(
        m_coat, 0.18, 0.19, 0.74, center=(0.0, 0.62, 0.0), segments=10, rot_xyz=(math.pi * 0.5, 0.0, 0.0)
    )
    b.add_box(m_saddle, (0.34, 0.22, 0.42), center=(0.0, 0.68, -0.02))
    # Upright tail
    b.add_cylinder(m_saddle, 0.025, 0.04, 0.16, center=(0.0, 0.76, -0.38), segments=6, rot_xyz=(-0.45, 0.0, 0.0))

    # Neck, head, chin beard & swept-back curved karst goat horns (reaching 1.06m)
    b.add_cylinder(m_coat, 0.095, 0.125, 0.30, center=(0.0, 0.80, 0.34), segments=8, rot_xyz=(0.42, 0.0, 0.0))
    b.add_box(m_coat, (0.15, 0.16, 0.26), center=(0.0, 0.90, 0.46), rot_xyz=(0.28, 0.0, 0.0))
    b.add_cylinder(m_beard, 0.035, 0.01, 0.14, center=(0.0, 0.78, 0.54), segments=6, rot_xyz=(0.2, 0.0, 0.0))
    for hx in (-0.055, 0.055):
        b.add_cylinder(
            m_horn, 0.012, 0.034, 0.24, center=(hx, 1.02, 0.36), segments=6, rot_xyz=(-0.58, 0.0, hx * -1.2)
        )

    b.save(MODELS_DIR / "na_hang_mountain_goat.gltf")


def main() -> None:
    TEXTURES_DIR.mkdir(parents=True, exist_ok=True)
    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    textures = {
        "roof_clay_tiles.png": generate_roof_clay_tiles(),
        "roof_palm_thatch.png": generate_roof_palm_thatch(),
        "wall_plaster_timber.png": generate_wall_plaster_timber(),
        "stone_masonry.png": generate_stone_masonry(),
        "dam_concrete_weathered.png": generate_dam_concrete_weathered(),
        "karst_limestone_rock.png": generate_karst_limestone_rock(),
        "road_ql279_asphalt.png": generate_road_ql279_asphalt(),
    }
    for filename, img in textures.items():
        out = TEXTURES_DIR / filename
        img.save(out, format="PNG", optimize=True)
        print(f"[Texture] Saved {out.relative_to(REPO_ROOT)} ({img.size[0]}x{img.size[1]})")

    build_tay_stilt_house_gltf()
    build_lakeview_cafe_gltf()
    build_pac_ta_temple_gltf()
    build_ben_thuyen_pavilion_gltf()
    build_na_hang_tourist_boat_gltf()
    build_hydro_powerhouse_gltf()
    build_ghibli_cottage_bakery_gltf()
    build_tonkin_snub_nosed_monkey_gltf()
    build_na_hang_white_egret_gltf()
    build_song_gam_golden_carp_gltf()
    build_na_hang_highland_horse_gltf()
    build_na_hang_flying_egret_gltf()
    build_na_hang_forest_bird_gltf()
    build_na_hang_lake_duck_gltf()
    build_na_hang_mountain_goat_gltf()

    for model_file in sorted(MODELS_DIR.glob("*.gltf")):
        kb = model_file.stat().st_size / 1024.0
        print(f"[GLTF 2.0] Saved {model_file.relative_to(REPO_ROOT)} ({kb:.1f} KB)")


if __name__ == "__main__":
    main()
