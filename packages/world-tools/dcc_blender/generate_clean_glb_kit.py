#!/usr/bin/env python3
"""Pure-Python clean-slate glTF 2.0 (.glb) & Kazuo Oga 1024x1024 Craft/Signboard Atlas generator.

Generates standards-compliant glTF 2.0 binary `.glb` assets and a 1024x1024 8x8
hand-painted gouache swatch, craft weave, and Vietnamese calligraphy signboard atlas
(`KazuoOgaPaletteAtlas.png`) simultaneously into `unity_client/Assets/_FreeGuy/Art/`
and `frontend/public/ghibli-kit/` so Unity 6 LTS (`glTFast`) and Three.js (`GLTFLoader`)
render identical geometry, textures, `COLOR_0`, and `TEXCOORD_1` attributes.
"""

from __future__ import annotations

import json
import math
import shutil
import struct
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parents[3]
WORLD_TOOLS_DIR = Path(__file__).resolve().parents[1]
if str(WORLD_TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(WORLD_TOOLS_DIR))
from dcc_blender.m2_hero_landmarks import build_m2_hero_assets
from dcc_blender.m3_characters_fauna_vehicles import build_m3_assets
MODELS_DIR = REPO_ROOT / "clients" / "unity" / "Assets" / "_FreeGuy" / "Art" / "Models"
TEXTURES_DIR = REPO_ROOT / "clients" / "unity" / "Assets" / "_FreeGuy" / "Art" / "Textures"
WEB_KIT_DIR = REPO_ROOT / "apps" / "web" / "public" / "ghibli-kit"

ATLAS_SIZE = 1024
CELL_SIZE = 128
GUTTER_PX = 8
SIGNBOARD_FONT_PATH = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"

# Rows 0-1 (16 legacy 128x128 swatches in 8x8 atlas) -> (col, row) -> (name, hex)
PALETTE_SWATCHES: list[tuple[str, str]] = [
    ("spring_meadow", "#8bc44a"),
    ("golden_chartreuse", "#a6cf52"),
    ("deep_viridian", "#348552"),
    ("backlit_foliage", "#b9e35b"),
    ("weathered_concrete", "#d8d0be"),
    ("karst_limestone", "#8e938d"),
    ("dark_teak_timber", "#5e412c"),
    ("warm_bamboo", "#c7a263"),
    ("palm_thatch", "#b89655"),
    ("terracotta_roof", "#b85c3e"),
    ("industrial_ochre", "#d9922e"),
    ("oxide_steel", "#4d5d6b"),
    ("tay_indigo_cloth", "#293b63"),
    ("dao_crimson_trim", "#b83232"),
    ("warm_skin_tone", "#eac09e"),
    ("lantern_amber", "#ffb65c"),
]

# Row 2 (8 extended 128x128 architectural/craft swatches)
EXTENDED_PALETTE_SWATCHES: list[tuple[str, str]] = [
    ("sandstone_linen", "#cbb58b"),
    ("evn_stator_blue", "#24588a"),
    ("copper_winding", "#b86835"),
    ("forged_charcoal_iron", "#2c3034"),
    ("scenic_bridge_teal", "#2f7a78"),
    ("hdpe_pontoon_blue", "#2668a8"),
    ("river_moss_collar", "#446b3c"),
    ("terrazzo_cream_check", "#dfd8c6"),
]

# Row 3 sub-row 0 (y = 384..448): 12 dedicated 64x64 botanical & countryside sub-swatches (no overlap!)
BOTANICAL_SUB_SWATCHES: list[tuple[str, str, int, int, int, int]] = [
    ("poppy_scarlet", "#e64536", 0, 384, 64, 448),
    ("cosmos_coral_pink", "#f2889b", 64, 384, 128, 448),
    ("daylily_orange", "#f08a2b", 128, 384, 192, 448),
    ("sunflower_gold", "#f5c63c", 192, 384, 256, 448),
    ("lupine_lavender", "#8974c9", 256, 384, 320, 448),
    ("blossom_ivory", "#f8faf0", 320, 384, 384, 448),
    ("sunflower_umber", "#432b1d", 384, 384, 448, 448),
    ("emerald_rice_blade", "#4aa33e", 448, 384, 512, 448),
    ("willow_chartreuse", "#b2d856", 512, 384, 576, 448),
    ("cypress_viridian", "#2b6e44", 576, 384, 640, 448),
    ("mossy_cobble_ochre", "#a8987a", 640, 384, 704, 448),
    ("weathered_pole_bark", "#4b382a", 704, 384, 768, 448),
]

# Row 3 sub-row 1 (y = 448..512): 16 dedicated 64x64 M2 mechanical/engineering/craft sub-swatches
M2_CRAFT_SUB_SWATCHES: list[tuple[str, str, int, int, int, int]] = [
    ("safety_yellow", "#e3a62c", 0, 448, 64, 512),
    ("rotor_orange", "#cf6238", 64, 448, 128, 512),
    ("soot_charcoal", "#2b2725", 128, 448, 192, 512),
    ("jade_water", "#52cfc0", 192, 448, 256, 512),
    ("water_foam", "#f4f7f2", 256, 448, 320, 512),
    ("scada_cyan", "#7be6d8", 320, 448, 384, 512),
    ("cabinet_slate", "#2e4152", 384, 448, 448, 512),
    ("aluminum_bus", "#b8c2cc", 448, 448, 512, 512),
    ("golden_maize", "#e69524", 512, 448, 576, 512),
    ("hearth_brick", "#9a4e38", 576, 448, 640, 512),
    ("oiled_leather", "#634029", 640, 448, 704, 512),
    ("green_slate", "#667178", 704, 448, 768, 512),
    ("porcelain_brown", "#6b4232", 768, 448, 832, 512),
    ("phase_green", "#3b8c5a", 832, 448, 896, 512),
    ("turmeric_gold", "#e3b33b", 896, 448, 960, 512),
    ("terrazzo_sage", "#bbc5c1", 960, 448, 1024, 512),
]

SWATCH_UV_LOOKUP: dict[str, tuple[float, float]] = {}
SWATCH_UV_HALF_EXTENT: dict[str, tuple[float, float]] = {}

for _idx, (_name, _hex) in enumerate(PALETTE_SWATCHES):
    _col = _idx % 8
    _row = _idx // 8
    # Standard glTF 2.0 top-left (0, 0) UV convention: both Three.js GLTFLoader (flipY=false)
    # and Unity 6 glTFast (uv.y = 1 - uv.y) resolve row 0 (top) identically.
    SWATCH_UV_LOOKUP[_name] = ((_col + 0.5) / 8.0, (_row + 0.5) / 8.0)
    SWATCH_UV_HALF_EXTENT[_name] = (0.045, 0.045)

for _col, (_name, _hex) in enumerate(EXTENDED_PALETTE_SWATCHES):
    SWATCH_UV_LOOKUP[_name] = ((_col + 0.5) / 8.0, (2 + 0.5) / 8.0)
    SWATCH_UV_HALF_EXTENT[_name] = (0.045, 0.045)

for _sub_name, _sub_hex, _x0, _y0, _x1, _y1 in (*BOTANICAL_SUB_SWATCHES, *M2_CRAFT_SUB_SWATCHES):
    SWATCH_UV_LOOKUP[_sub_name] = (0.5 * (_x0 + _x1) / ATLAS_SIZE, 0.5 * (_y0 + _y1) / ATLAS_SIZE)
    SWATCH_UV_HALF_EXTENT[_sub_name] = (0.018, 0.018)

# Rows 4-5 (y = 512..768): 16 procedural 128x128 Tày-Dao gouache craft weave tiles (8px mip-safe gutters)
CRAFT_TILE_NAMES: tuple[str, ...] = (
    "phen_nua_herringbone",
    "nong_tre_radial",
    "chieu_coi_checker",
    "tay_dao_brocade_star",
    "palm_thatch_fronds",
    "yin_yang_terracotta",
    "log_endgrain_rings",
    "dao_sun_drumhead",
    "coursed_quarry_riprap",
    "silver_lichen_bark",
    "hex_honeycomb",
    "woven_rattan_gui",
    "terrazzo_sage_tile",
    "sluice_dark_void",
    "ember_glow_core",
    "window_warm_amber",
)

TILE_UV_RECTS: dict[str, tuple[float, float, float, float]] = {}
for _t_idx, _t_name in enumerate(CRAFT_TILE_NAMES):
    _col = _t_idx % 8
    _row = 4 + (_t_idx // 8)
    _px0, _py0 = _col * CELL_SIZE, _row * CELL_SIZE
    _px1, _py1 = _px0 + CELL_SIZE, _py0 + CELL_SIZE
    TILE_UV_RECTS[_t_name] = (
        (_px0 + GUTTER_PX) / ATLAS_SIZE,
        (_py0 + GUTTER_PX) / ATLAS_SIZE,
        (_px1 - GUTTER_PX) / ATLAS_SIZE,
        (_py1 - GUTTER_PX) / ATLAS_SIZE,
    )

# Rows 6-7 (y = 768..1024): 8 256x128 (2x1) Vietnamese calligraphy signboard plaques (8px mip-safe gutters)
SIGNBOARD_SPECS: list[tuple[str, str, str, str, str, str]] = [
    ("sign_evn_powerhouse", "NHÀ MÁY THỦY ĐIỆN TUYÊN QUANG", "CÔNG SUẤT 342 MW  •  EVN", "#1f365c", "#efe7d4", "#fffaf0"),
    ("sign_tay_watermill_forge", "CƯA NƯỚC & LÒ RÈN BẢN TÀY", "THỦ CÔNG TRUYỀN THỐNG", "#f0e2c4", "#b83232", "#1b2b48"),
    ("sign_ruou_men_la", "RƯỢU NGÔ MEN LÁ NA HANG", "Ủ MEN 20 VỊ LÁ RỪNG", "#533521", "#d8ae58", "#f5ebd2"),
    ("sign_che_shan_tuyet", "CHÈ SHAN TUYẾT CỔ THỤ", "HỒNG THÁI  •  NA HANG", "#264d36", "#d8ae58", "#f5f0dc"),
    ("sign_la_ca_quan", "LA CÀ QUÁN", "ẨM THỰC BẢN TÀY", "#f2e7cf", "#2f7a78", "#1b2b48"),
    ("sign_na_hang_camping", "NA HANG CAMPING", "BẾN SÔNG GÂM", "#2b5c42", "#ffb65c", "#fffaf0"),
    ("sign_du_lich_na_hang", "DU LỊCH NA HANG", "SINH THÁI HỒ LÒNG CHẢO", "#2f7a78", "#efe7d4", "#fffaf0"),
    ("sign_ruou_jar_diamond", "RƯỢU MEN LÁ", "Ủ CHUM SÀNH", "#b83232", "#e3b33b", "#fffaf0"),
]

SIGNBOARD_UV_RECTS: dict[str, tuple[float, float, float, float]] = {}
for _s_idx, (_s_name, *_rest) in enumerate(SIGNBOARD_SPECS):
    _col = _s_idx % 4
    _row = 6 + (_s_idx // 4)
    _px0, _py0 = _col * 256, _row * CELL_SIZE
    _px1, _py1 = _px0 + 256, _py0 + CELL_SIZE
    SIGNBOARD_UV_RECTS[_s_name] = (
        (_px0 + GUTTER_PX) / ATLAS_SIZE,
        (_py0 + GUTTER_PX) / ATLAS_SIZE,
        (_px1 - GUTTER_PX) / ATLAS_SIZE,
        (_py1 - GUTTER_PX) / ATLAS_SIZE,
    )


def _hex_to_rgb01(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)


def _hex_to_rgb255(hex_str: str) -> tuple[int, int, int]:
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def _render_craft_tile_112(tile_name: str, grain_112: np.ndarray) -> tuple[np.ndarray, bool]:
    """Render an interior 112x112 RGB float32 [0..1] tile + flag whether gutter pads via wrap (True) or edge (False)."""
    w = CELL_SIZE - 2 * GUTTER_PX  # 112
    yy, xx = np.mgrid[0:w, 0:w].astype(np.float32)
    u = xx / w
    v = yy / w
    rgb = np.zeros((w, w, 3), dtype=np.float32)
    wrap_pad = True

    if tile_name == "phen_nua_herringbone":
        s1 = (u + v) * 8.0
        s2 = (u - v) * 8.0
        i1, i2 = np.floor(s1), np.floor(s2)
        f1, f2 = s1 - i1, s2 - i2
        over1 = ((i1 + np.floor(i2 * 0.5)) % 2.0) < 1.0
        arch = np.where(over1, np.sin(f1 * np.pi), np.sin(f2 * np.pi))
        tone = 0.80 + 0.25 * arch + 0.08 * np.sin((i1 * 1.7 + i2 * 2.3))
        base = np.array(_hex_to_rgb01("#c7a263"), dtype=np.float32)
        rgb = base[None, None, :] * tone[..., None]
    elif tile_name == "nong_tre_radial":
        wrap_pad = False
        dx, dy = u - 0.5, v - 0.5
        rad = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)
        base = np.array(_hex_to_rgb01("#c8ae74"), dtype=np.float32)
        rib = 0.5 + 0.5 * np.cos(ang * 24.0)
        ring = np.exp(-((np.sin(rad * np.pi * 10.0)) ** 2) / 0.08)
        weave = 0.90 + 0.14 * ((np.floor(u * 16.0) + np.floor(v * 16.0)) % 2.0 - 0.5)
        shade = weave * (1.0 - 0.20 * ring) * (0.94 + 0.10 * rib)
        rgb = base[None, None, :] * shade[..., None]
    elif tile_name == "chieu_coi_checker":
        ix = np.floor(u * 14.0).astype(np.int32)
        iy = np.floor(v * 14.0).astype(np.int32)
        odd = ((ix + iy) % 2) == 0
        c_light = np.array(_hex_to_rgb01("#dccb99"), dtype=np.float32)
        c_dark = np.array(_hex_to_rgb01("#b29659"), dtype=np.float32)
        reed = np.where(odd, 0.92 + 0.10 * np.sin(u * np.pi * 56.0), 0.90 + 0.10 * np.sin(v * np.pi * 56.0))
        rgb = np.where(odd[..., None], c_light, c_dark) * reed[..., None]
    elif tile_name == "tay_dao_brocade_star":
        c_indigo = np.array(_hex_to_rgb01("#293b63"), dtype=np.float32)
        c_crimson = np.array(_hex_to_rgb01("#b83232"), dtype=np.float32)
        c_cream = np.array(_hex_to_rgb01("#f0e2c4"), dtype=np.float32)
        c_gold = np.array(_hex_to_rgb01("#e3b33b"), dtype=np.float32)
        fx = np.abs((u * 2.0) % 1.0 - 0.5) * 2.0
        fy = np.abs((v * 2.0) % 1.0 - 0.5) * 2.0
        manh = fx + fy
        rgb[:] = c_indigo
        rgb[manh < 0.78] = c_crimson
        rgb[(manh >= 0.48) & (manh < 0.58)] = c_cream
        rgb[manh < 0.24] = c_gold
    elif tile_name == "palm_thatch_fronds":
        row_v = (v * 6.0) % 1.0
        row_id = np.floor(v * 6.0)
        frond = np.sin(u * np.pi * 24.0 + row_id * 1.1)
        base = np.array(_hex_to_rgb01("#b89655"), dtype=np.float32)
        shadow = np.where(row_v > 0.80, 0.68, 0.86 + 0.16 * row_v)
        rgb = base[None, None, :] * (shadow * (0.92 + 0.10 * frond))[..., None]
    elif tile_name == "yin_yang_terracotta":
        wave = np.cos(u * np.pi * 12.0)
        course_v = (v * 5.0) % 1.0
        lap_dark = np.where(course_v > 0.84, 0.66, 0.90 + 0.12 * course_v)
        base = np.array(_hex_to_rgb01("#b85c3e"), dtype=np.float32)
        rgb = base[None, None, :] * ((0.88 + 0.20 * wave) * lap_dark)[..., None]
    elif tile_name == "log_endgrain_rings":
        wrap_pad = False
        dx, dy = u - 0.5, v - 0.5
        rad = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)
        warp = 0.015 * np.sin(ang * 5.0) + 0.008 * np.cos(ang * 9.0)
        rings = 0.5 + 0.5 * np.sin((rad + warp) * np.pi * 22.0)
        c_sap = np.array(_hex_to_rgb01("#cfa268"), dtype=np.float32)
        c_heart = np.array(_hex_to_rgb01("#8c562c"), dtype=np.float32)
        c_bark = np.array(_hex_to_rgb01("#4b382a"), dtype=np.float32)
        heart_mix = np.clip((0.38 - rad) * 3.2, 0.0, 1.0)[..., None]
        rgb = c_sap[None, None, :] * (1.0 - heart_mix * 0.55) + c_heart[None, None, :] * (heart_mix * 0.55)
        rgb *= (0.82 + 0.24 * rings)[..., None]
        rgb[rad > 0.44] = c_bark
    elif tile_name == "dao_sun_drumhead":
        wrap_pad = False
        dx, dy = u - 0.5, v - 0.5
        rad = np.sqrt(dx * dx + dy * dy)
        ang = np.arctan2(dy, dx)
        c_bronze = np.array(_hex_to_rgb01("#a87036"), dtype=np.float32)
        c_patina = np.array(_hex_to_rgb01("#5c4228"), dtype=np.float32)
        c_gold = np.array(_hex_to_rgb01("#e3b33b"), dtype=np.float32)
        star_r = 0.14 + 0.06 * np.maximum(0.0, np.cos(ang * 12.0))
        rgb[:] = c_bronze
        rgb[rad < star_r] = c_gold
        band = (np.abs(rad - 0.27) < 0.025) | (np.abs(rad - 0.39) < 0.025)
        rgb[band] = c_gold
        rgb[(rad > 0.30) & (rad < 0.36) & (np.cos(ang * 24.0) > 0.0)] = c_patina
    elif tile_name == "coursed_quarry_riprap":
        row_h = 4.0
        ry = v * row_h
        r_idx = np.floor(ry)
        fy = ry - r_idx
        rx = u * 3.0 + (r_idx % 2.0) * 0.5
        b_idx = np.floor(rx)
        fx = rx - b_idx
        mortar = (fx < 0.08) | (fx > 0.92) | (fy < 0.10) | (fy > 0.90)
        b_hash = np.mod(np.sin(b_idx * 17.3 + r_idx * 31.7) * 4375.5, 1.0)
        c_stone = np.array(_hex_to_rgb01("#94968c"), dtype=np.float32)
        c_mortar = np.array(_hex_to_rgb01("#595b56"), dtype=np.float32)
        c_moss = np.array(_hex_to_rgb01("#4e7642"), dtype=np.float32)
        rgb = c_stone[None, None, :] * (0.84 + 0.26 * b_hash)[..., None]
        rgb[mortar] = c_mortar
        moss_fleck = mortar & (np.sin(u * 29.0 + v * 17.0) > 0.65)
        rgb[moss_fleck] = c_moss
    elif tile_name == "silver_lichen_bark":
        c_bark = np.array(_hex_to_rgb01("#4b382a"), dtype=np.float32)
        c_ridge = np.array(_hex_to_rgb01("#6a5644"), dtype=np.float32)
        c_lichen = np.array(_hex_to_rgb01("#a8b59c"), dtype=np.float32)
        furrow = 0.5 + 0.5 * np.sin(u * np.pi * 16.0 + 0.6 * np.sin(v * np.pi * 6.0))
        rgb = c_bark[None, None, :] * (1.0 - furrow[..., None]) + c_ridge[None, None, :] * furrow[..., None]
        lichen = (np.sin(u * 13.0 + 1.2) * np.cos(v * 11.0 - 0.5)) > 0.55
        rgb[lichen] = c_lichen
    elif tile_name == "hex_honeycomb":
        sc_x = u * 8.0
        sc_y = v * 8.0 / 0.866
        row_h = np.floor(sc_y)
        col_h = np.floor(sc_x + 0.5 * (row_h % 2.0))
        dx = (sc_x + 0.5 * (row_h % 2.0)) - col_h - 0.5
        dy = sc_y - row_h - 0.5
        d_hex = np.maximum(np.abs(dx), 0.5 * np.abs(dx) + 0.866 * np.abs(dy))
        c_comb = np.array(_hex_to_rgb01("#f5c63c"), dtype=np.float32)
        c_wall = np.array(_hex_to_rgb01("#9a5818"), dtype=np.float32)
        rgb = np.where((d_hex > 0.40)[..., None], c_wall, c_comb * (1.05 - 0.30 * d_hex)[..., None])
    elif tile_name == "woven_rattan_gui":
        s1 = np.floor(u * 12.0)
        s2 = np.floor(v * 12.0)
        alt = ((s1 + s2) % 2.0) < 1.0
        fu = (u * 12.0) - s1
        fv = (v * 12.0) - s2
        arch = np.where(alt, np.sin(fu * np.pi), np.sin(fv * np.pi))
        base = np.array(_hex_to_rgb01("#b89254"), dtype=np.float32)
        rgb = base[None, None, :] * (0.72 + 0.36 * arch)[..., None]
    elif tile_name == "terrazzo_sage_tile":
        cx = np.floor(u * 4.0).astype(np.int32)
        cy = np.floor(v * 4.0).astype(np.int32)
        fx = (u * 4.0) - cx
        fy = (v * 4.0) - cy
        grout = (fx < 0.05) | (fx > 0.95) | (fy < 0.05) | (fy > 0.95)
        warm = ((cx + cy) % 2) == 0
        c_cream = np.array(_hex_to_rgb01("#ece3cf"), dtype=np.float32)
        c_sage = np.array(_hex_to_rgb01("#bbc5c1"), dtype=np.float32)
        c_grout = np.array(_hex_to_rgb01("#8b928e"), dtype=np.float32)
        rgb = np.where(warm[..., None], c_cream, c_sage)
        fleck = ((np.sin(u * 97.0) * np.cos(v * 83.0)) > 0.72) & (~grout)
        rgb[fleck] *= 0.84
        rgb[grout] = c_grout
    elif tile_name == "sluice_dark_void":
        wrap_pad = False
        edge = np.minimum(np.minimum(u, 1.0 - u), np.minimum(v, 1.0 - v))
        t_rim = np.clip(edge / 0.14, 0.0, 1.0)[..., None]
        c_void = np.array(_hex_to_rgb01("#162028"), dtype=np.float32)
        c_edge = np.array(_hex_to_rgb01("#2d3e48"), dtype=np.float32)
        rgb = c_edge * (1.0 - t_rim) + c_void * t_rim
    elif tile_name == "ember_glow_core":
        wrap_pad = False
        rad = np.sqrt((u - 0.5) ** 2 + (v - 0.5) ** 2) * 2.0
        t_r = np.clip(rad, 0.0, 1.0)
        c_hot = np.array(_hex_to_rgb01("#ffd875"), dtype=np.float32)
        c_mid = np.array(_hex_to_rgb01("#e85618"), dtype=np.float32)
        c_rim = np.array(_hex_to_rgb01("#4a160c"), dtype=np.float32)
        mix1 = np.clip(t_r / 0.55, 0.0, 1.0)[..., None]
        mix2 = np.clip((t_r - 0.55) / 0.45, 0.0, 1.0)[..., None]
        rgb = np.where(t_r[..., None] < 0.55, c_hot * (1.0 - mix1) + c_mid * mix1, c_mid * (1.0 - mix2) + c_rim * mix2)
    elif tile_name == "window_warm_amber":
        wrap_pad = False
        c_core = np.array(_hex_to_rgb01("#ffe28a"), dtype=np.float32)
        c_edge = np.array(_hex_to_rgb01("#f09b3a"), dtype=np.float32)
        c_mull = np.array(_hex_to_rgb01("#4a3221"), dtype=np.float32)
        rad = np.clip(np.sqrt((u - 0.5) ** 2 + (v - 0.5) ** 2) * 1.6, 0.0, 1.0)[..., None]
        rgb = c_core * (1.0 - rad) + c_edge * rad
        mullion = (np.abs(u - 0.5) < 0.035) | (np.abs(v - 0.5) < 0.035) | (u < 0.04) | (u > 0.96) | (v < 0.04) | (v > 0.96)
        rgb[mullion] = c_mull

    rgb = np.clip(rgb + grain_112[..., None] * 0.45, 0.0, 1.0)
    return rgb, wrap_pad


def _fit_font(draw: ImageDraw.ImageDraw, text: str, max_w: int, max_size: int = 24, min_size: int = 8) -> ImageFont.FreeTypeFont:
    for sz in range(max_size, min_size - 1, -1):
        font = ImageFont.truetype(SIGNBOARD_FONT_PATH, sz)
        bbox = draw.textbbox((0, 0), text, font=font)
        if (bbox[2] - bbox[0]) <= max_w:
            return font
    return ImageFont.truetype(SIGNBOARD_FONT_PATH, min_size)


def _render_signboard_256x128(
    sign_id: str,
    headline: str,
    subline: str,
    bg_hex: str,
    border_hex: str,
    text_hex: str,
) -> np.ndarray:
    """Render a 256x128 Vietnamese calligraphy signboard plaque with 8px edge-clamped mip-safe gutter."""
    inner_w, inner_h = 256 - 2 * GUTTER_PX, CELL_SIZE - 2 * GUTTER_PX  # 240x112
    plaque = Image.new("RGBA", (inner_w, inner_h), _hex_to_rgb255(bg_hex) + (255,))
    draw = ImageDraw.Draw(plaque)

    b_col = _hex_to_rgb255(border_hex)
    t_col = _hex_to_rgb255(text_hex)
    accent_gold = _hex_to_rgb255("#e3b33b")
    crimson = _hex_to_rgb255("#b83232")

    if sign_id == "sign_ruou_jar_diamond":
        draw.polygon(
            [(inner_w * 0.5, 6), (inner_w - 14, inner_h * 0.5), (inner_w * 0.5, inner_h - 6), (14, inner_h * 0.5)],
            fill=crimson,
            outline=accent_gold,
        )
        draw.polygon(
            [(inner_w * 0.5, 11), (inner_w - 22, inner_h * 0.5), (inner_w * 0.5, inner_h - 11), (22, inner_h * 0.5)],
            outline=b_col,
        )
        max_w = inner_w - 72
    else:
        draw.rectangle([4, 4, inner_w - 5, inner_h - 5], outline=b_col, width=3)
        draw.rectangle([9, 9, inner_w - 10, inner_h - 10], outline=accent_gold, width=1)
        for mx in (22, inner_w - 23):
            draw.polygon([(mx, 44), (mx + 9, 56), (mx, 68), (mx - 9, 56)], fill=crimson, outline=accent_gold)
        max_w = inner_w - 64

    font_main = _fit_font(draw, headline, max_w=max_w, max_size=22, min_size=8)
    mb = draw.textbbox((0, 0), headline, font=font_main)
    mw, mh = mb[2] - mb[0], mb[3] - mb[1]
    main_y = (inner_h * 0.40 - mh * 0.5) if subline else (inner_h * 0.5 - mh * 0.5)
    draw.text(((inner_w - mw) * 0.5 - mb[0], main_y - mb[1]), headline, fill=t_col, font=font_main)

    if subline:
        font_sub = _fit_font(draw, subline, max_w=max_w, max_size=13, min_size=7)
        sb = draw.textbbox((0, 0), subline, font=font_sub)
        sw, sh = sb[2] - sb[0], sb[3] - sb[1]
        sub_col = accent_gold if bg_hex != "#f0e2c4" else _hex_to_rgb255("#7d3824")
        draw.text(((inner_w - sw) * 0.5 - sb[0], inner_h * 0.72 - sh * 0.5 - sb[1]), subline, fill=sub_col, font=font_sub)

    arr = np.asarray(plaque, dtype=np.uint8)
    return np.pad(arr, ((GUTTER_PX, GUTTER_PX), (GUTTER_PX, GUTTER_PX), (0, 0)), mode="edge")


def generate_palette_atlas(out_path: Path) -> Path:
    """Render a 1024x1024 RGBA8 8x8 Kazuo Oga gouache, craft weave & signboard atlas with 8px mip-safe gutters."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    size = ATLAS_SIZE
    cell = CELL_SIZE
    xs = np.linspace(0.0, 24.0, size, dtype=np.float32)[None, :]
    ys = np.linspace(0.0, 24.0, size, dtype=np.float32)[:, None]
    rx = 0.8 * xs - 0.6 * ys
    ry = 0.6 * xs + 0.8 * ys
    grain = (
        0.50 * np.sin(rx * 5.3 + np.cos(ry * 4.1))
        + 0.30 * np.cos(ry * 11.7 - rx * 6.9)
        + 0.20 * np.sin((rx + ry) * 23.0)
    )
    grain_variation = grain * 0.042

    img = np.zeros((size, size, 4), dtype=np.uint8)
    img[..., 3] = 255

    def _fill_solid_rect(x0: int, y0: int, x1: int, y1: int, hex_code: str, g_scale: float = 1.0) -> None:
        r0, g0, b0 = _hex_to_rgb01(hex_code)
        patch_grain = grain_variation[y0:y1, x0:x1] * g_scale
        img[y0:y1, x0:x1, 0] = np.clip((r0 + patch_grain) * 255.0, 0, 255).astype(np.uint8)
        img[y0:y1, x0:x1, 1] = np.clip((g0 + patch_grain * 0.9) * 255.0, 0, 255).astype(np.uint8)
        img[y0:y1, x0:x1, 2] = np.clip((b0 - patch_grain * 0.6) * 255.0, 0, 255).astype(np.uint8)

    for idx, (_name, hex_code) in enumerate(PALETTE_SWATCHES):
        col, row = idx % 8, idx // 8
        _fill_solid_rect(col * cell, row * cell, (col + 1) * cell, (row + 1) * cell, hex_code, 1.0)

    for col, (_name, hex_code) in enumerate(EXTENDED_PALETTE_SWATCHES):
        _fill_solid_rect(col * cell, 2 * cell, (col + 1) * cell, 3 * cell, hex_code, 0.9)

    for _sub_name, hex_code, x0, y0, x1, y1 in (*BOTANICAL_SUB_SWATCHES, *M2_CRAFT_SUB_SWATCHES):
        _fill_solid_rect(x0, y0, x1, y1, hex_code, 0.85)

    for t_idx, tile_name in enumerate(CRAFT_TILE_NAMES):
        col = t_idx % 8
        row = 4 + (t_idx // 8)
        x0, y0 = col * cell, row * cell
        x1, y1 = x0 + cell, y0 + cell
        tile_rgb, wrap_pad = _render_craft_tile_112(
            tile_name, grain_variation[y0 + GUTTER_PX : y1 - GUTTER_PX, x0 + GUTTER_PX : x1 - GUTTER_PX]
        )
        tile_u8 = np.clip(tile_rgb * 255.0, 0, 255).astype(np.uint8)
        padded = np.pad(tile_u8, ((GUTTER_PX, GUTTER_PX), (GUTTER_PX, GUTTER_PX), (0, 0)), mode="wrap" if wrap_pad else "edge")
        img[y0:y1, x0:x1, :3] = padded

    for s_idx, (sign_id, headline, subline, bg_hex, border_hex, text_hex) in enumerate(SIGNBOARD_SPECS):
        col = s_idx % 4
        row = 6 + (s_idx // 4)
        x0, y0 = col * 256, row * cell
        img[y0 : y0 + cell, x0 : x0 + 256] = _render_signboard_256x128(sign_id, headline, subline, bg_hex, border_hex, text_hex)

    Image.fromarray(img, mode="RGBA").save(out_path)
    return out_path


def _rotate_vec_quat(v: tuple[float, float, float], q: tuple[float, float, float, float]) -> tuple[float, float, float]:
    qx, qy, qz, qw = q
    vx, vy, vz = v
    tx = 2.0 * (qy * vz - qz * vy)
    ty = 2.0 * (qz * vx - qx * vz)
    tz = 2.0 * (qx * vy - qy * vx)
    return (
        vx + qw * tx + (qy * tz - qz * ty),
        vy + qw * ty + (qz * tx - qx * tz),
        vz + qw * tz + (qx * ty - qy * tx),
    )


@dataclass
class MeshPart:
    positions: list[tuple[float, float, float]] = field(default_factory=list)
    normals: list[tuple[float, float, float]] = field(default_factory=list)
    uvs: list[tuple[float, float]] = field(default_factory=list)
    colors: list[tuple[float, float, float, float]] = field(default_factory=list)
    uv1s: list[tuple[float, float]] = field(default_factory=list)
    indices: list[int] = field(default_factory=list)

    def add_uv_quad(
        self,
        p0: tuple[float, float, float],
        p1: tuple[float, float, float],
        p2: tuple[float, float, float],
        p3: tuple[float, float, float],
        quad_uvs: list[tuple[float, float]] | tuple[tuple[float, float], tuple[float, float], tuple[float, float], tuple[float, float]],
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        e1 = (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
        e2 = (p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2])
        nx = e1[1] * e2[2] - e1[2] * e2[1]
        ny = e1[2] * e2[0] - e1[0] * e2[2]
        nz = e1[0] * e2[1] - e1[1] * e2[0]
        nlen = max(1e-6, math.sqrt(nx * nx + ny * ny + nz * nz))
        n = (nx / nlen, ny / nlen, nz / nlen)
        base = len(self.positions)
        self.positions.extend([p0, p1, p2, p3])
        self.normals.extend([n, n, n, n])
        self.uvs.extend(list(quad_uvs))
        self.colors.extend([vcol, vcol, vcol, vcol])
        self.uv1s.extend([uv1, uv1, uv1, uv1])
        self.indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    def add_uv_rect_quad(
        self,
        p0: tuple[float, float, float],
        p1: tuple[float, float, float],
        p2: tuple[float, float, float],
        p3: tuple[float, float, float],
        u0: float,
        v0: float,
        u1: float,
        v1: float,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
        sub_u: int = 1,
        sub_v: int = 1,
    ) -> None:
        su = max(1, int(sub_u))
        sv = max(1, int(sub_v))
        if su == 1 and sv == 1:
            self.add_uv_quad(p0, p1, p2, p3, [(u0, v1), (u1, v1), (u1, v0), (u0, v0)], vcol=vcol, uv1=uv1)
            return

        def _bilerp(s: float, t: float) -> tuple[float, float, float]:
            oms, omt = 1.0 - s, 1.0 - t
            return (
                omt * (oms * p0[0] + s * p1[0]) + t * (oms * p3[0] + s * p2[0]),
                omt * (oms * p0[1] + s * p1[1]) + t * (oms * p3[1] + s * p2[1]),
                omt * (oms * p0[2] + s * p1[2]) + t * (oms * p3[2] + s * p2[2]),
            )

        for iv in range(sv):
            t0, t1 = iv / sv, (iv + 1) / sv
            for iu in range(su):
                s0, s1 = iu / su, (iu + 1) / su
                self.add_uv_quad(
                    _bilerp(s0, t0),
                    _bilerp(s1, t0),
                    _bilerp(s1, t1),
                    _bilerp(s0, t1),
                    [(u0, v1), (u1, v1), (u1, v0), (u0, v0)],
                    vcol=vcol,
                    uv1=uv1,
                )

    def add_signboard_quad(
        self,
        cx: float,
        cy: float,
        cz: float,
        width: float,
        height: float,
        signboard_name: str,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        """Front-facing (+Z) signboard with glTF->glTFast unmirrored UVs: du/dx > 0, dv/dy < 0, CCW normal (0,0,+1)."""
        u0, v0, u1, v1 = SIGNBOARD_UV_RECTS[signboard_name]
        hw, hh = width * 0.5, height * 0.5
        self.add_uv_quad(
            (cx - hw, cy - hh, cz),
            (cx + hw, cy - hh, cz),
            (cx + hw, cy + hh, cz),
            (cx - hw, cy + hh, cz),
            [(u0, v1), (u1, v1), (u1, v0), (u0, v0)],
            vcol=vcol,
            uv1=uv1,
        )

    def add_quad(
        self,
        p0: tuple[float, float, float],
        p1: tuple[float, float, float],
        p2: tuple[float, float, float],
        p3: tuple[float, float, float],
        swatch: str,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]
        self.add_uv_quad(
            p0,
            p1,
            p2,
            p3,
            [(ux - hu, uy - hv), (ux + hu, uy - hv), (ux + hu, uy + hv), (ux - hu, uy + hv)],
            vcol=vcol,
            uv1=uv1,
        )

    def add_box(
        self,
        cx: float,
        cy: float,
        cz: float,
        sx: float,
        sy: float,
        sz: float,
        swatch: str,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        x0, x1 = cx - hx, cx + hx
        y0, y1 = cy - hy, cy + hy
        z0, z1 = cz - hz, cz + hz
        # +Z front, -Z back, +X right, -X left, +Y top, -Y bottom (CCW outward)
        self.add_quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), swatch, vcol, uv1)
        self.add_quad((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), swatch, vcol, uv1)
        self.add_quad((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), swatch, vcol, uv1)
        self.add_quad((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), swatch, vcol, uv1)
        self.add_quad((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0), swatch, vcol, uv1)
        self.add_quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), swatch, vcol, uv1)

    def add_tile_box(
        self,
        cx: float,
        cy: float,
        cz: float,
        sx: float,
        sy: float,
        sz: float,
        tile_name: str,
        repeat_m: float = 2.0,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        u0, v0, u1, v1 = TILE_UV_RECTS[tile_name]
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        x0, x1 = cx - hx, cx + hx
        y0, y1 = cy - hy, cy + hy
        z0, z1 = cz - hz, cz + hz
        rm = max(0.35, repeat_m)
        nx = max(1, min(8, int(round(sx / rm))))
        ny = max(1, min(8, int(round(sy / rm))))
        nz = max(1, min(8, int(round(sz / rm))))
        self.add_uv_rect_quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), u0, v0, u1, v1, vcol=vcol, uv1=uv1, sub_u=nx, sub_v=ny)
        self.add_uv_rect_quad((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), u0, v0, u1, v1, vcol=vcol, uv1=uv1, sub_u=nx, sub_v=ny)
        self.add_uv_rect_quad((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), u0, v0, u1, v1, vcol=vcol, uv1=uv1, sub_u=nz, sub_v=ny)
        self.add_uv_rect_quad((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), u0, v0, u1, v1, vcol=vcol, uv1=uv1, sub_u=nz, sub_v=ny)
        self.add_uv_rect_quad((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0), u0, v0, u1, v1, vcol=vcol, uv1=uv1, sub_u=nx, sub_v=nz)
        self.add_uv_rect_quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), u0, v0, u1, v1, vcol=vcol, uv1=uv1, sub_u=nx, sub_v=nz)

    def add_oriented_box(
        self,
        center: tuple[float, float, float],
        size: tuple[float, float, float],
        swatch_or_tile: str,
        quat: tuple[float, float, float, float] = (0.0, 0.0, 0.0, 1.0),
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
        is_tile: bool = False,
        repeat_m: float = 2.0,
    ) -> None:
        sx, sy, sz = size
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        cx, cy, cz = center

        def _xf(lx: float, ly: float, lz: float) -> tuple[float, float, float]:
            rx, ry, rz = _rotate_vec_quat((lx, ly, lz), quat)
            return (cx + rx, cy + ry, cz + rz)

        faces = [
            (_xf(-hx, -hy, hz), _xf(hx, -hy, hz), _xf(hx, hy, hz), _xf(-hx, hy, hz), sx, sy),
            (_xf(hx, -hy, -hz), _xf(-hx, -hy, -hz), _xf(-hx, hy, -hz), _xf(hx, hy, -hz), sx, sy),
            (_xf(hx, -hy, hz), _xf(hx, -hy, -hz), _xf(hx, hy, -hz), _xf(hx, hy, hz), sz, sy),
            (_xf(-hx, -hy, -hz), _xf(-hx, -hy, hz), _xf(-hx, hy, hz), _xf(-hx, hy, -hz), sz, sy),
            (_xf(-hx, hy, hz), _xf(hx, hy, hz), _xf(hx, hy, -hz), _xf(-hx, hy, -hz), sx, sz),
            (_xf(-hx, -hy, -hz), _xf(hx, -hy, -hz), _xf(hx, -hy, hz), _xf(-hx, -hy, hz), sx, sz),
        ]
        if is_tile:
            u0, v0, u1, v1 = TILE_UV_RECTS[swatch_or_tile]
            rm = max(0.35, repeat_m)
            for p0, p1, p2, p3, fw, fh in faces:
                su = max(1, min(6, int(round(fw / rm))))
                sv = max(1, min(6, int(round(fh / rm))))
                self.add_uv_rect_quad(p0, p1, p2, p3, u0, v0, u1, v1, vcol=vcol, uv1=uv1, sub_u=su, sub_v=sv)
        else:
            for p0, p1, p2, p3, _fw, _fh in faces:
                self.add_quad(p0, p1, p2, p3, swatch_or_tile, vcol=vcol, uv1=uv1)

    def add_frustum_box(
        self,
        base_center: tuple[float, float, float],
        bot_xz: tuple[float, float],
        top_xz: tuple[float, float],
        height: float,
        swatch_or_tile: str,
        is_tile: bool = False,
        repeat_m: float = 4.0,
        cap_top: bool = True,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        cx, y0, cz = base_center
        y1 = y0 + height
        bw, bd = bot_xz[0] * 0.5, bot_xz[1] * 0.5
        tw, td = top_xz[0] * 0.5, top_xz[1] * 0.5
        bx0, bx1, bz0, bz1 = cx - bw, cx + bw, cz - bd, cz + bd
        tx0, tx1, tz0, tz1 = cx - tw, cx + tw, cz - td, cz + td
        faces = [
            ((bx0, y0, bz1), (bx1, y0, bz1), (tx1, y1, tz1), (tx0, y1, tz1), bot_xz[0], height),
            ((bx1, y0, bz0), (bx0, y0, bz0), (tx0, y1, tz0), (tx1, y1, tz0), bot_xz[0], height),
            ((bx1, y0, bz1), (bx1, y0, bz0), (tx1, y1, tz0), (tx1, y1, tz1), bot_xz[1], height),
            ((bx0, y0, bz0), (bx0, y0, bz1), (tx0, y1, tz1), (tx0, y1, tz0), bot_xz[1], height),
            ((bx0, y0, bz0), (bx1, y0, bz0), (bx1, y0, bz1), (bx0, y0, bz1), bot_xz[0], bot_xz[1]),
        ]
        if cap_top:
            faces.append(((tx0, y1, tz1), (tx1, y1, tz1), (tx1, y1, tz0), (tx0, y1, tz0), top_xz[0], top_xz[1]))
        if is_tile:
            u0, v0, u1, v1 = TILE_UV_RECTS[swatch_or_tile]
            rm = max(0.35, repeat_m)
            for p0, p1, p2, p3, fw, fh in faces:
                su = max(1, min(6, int(round(fw / rm))))
                sv = max(1, min(6, int(round(fh / rm))))
                self.add_uv_rect_quad(p0, p1, p2, p3, u0, v0, u1, v1, vcol=vcol, uv1=uv1, sub_u=su, sub_v=sv)
        else:
            for p0, p1, p2, p3, _fw, _fh in faces:
                self.add_quad(p0, p1, p2, p3, swatch_or_tile, vcol=vcol, uv1=uv1)

    def add_gable_roof(
        self,
        cx: float,
        base_y: float,
        cz: float,
        width_x: float,
        ridge_h: float,
        length_z: float,
        swatch: str,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        hx = width_x * 0.5
        hz = length_z * 0.5
        y_top = base_y + ridge_h
        # Left slope, right slope, front/back triangles via degenerate quad or explicit tris
        self.add_quad(
            (cx - hx, base_y, cz + hz),
            (cx, y_top, cz + hz),
            (cx, y_top, cz - hz),
            (cx - hx, base_y, cz - hz),
            swatch,
            vcol=vcol,
            uv1=uv1,
        )
        self.add_quad(
            (cx, y_top, cz + hz),
            (cx + hx, base_y, cz + hz),
            (cx + hx, base_y, cz - hz),
            (cx, y_top, cz - hz),
            swatch,
            vcol=vcol,
            uv1=uv1,
        )
        # Front & back gable caps
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        for z_sign, z_val in ((1.0, cz + hz), (-1.0, cz - hz)):
            b = len(self.positions)
            if z_sign > 0:
                pts = [(cx - hx, base_y, z_val), (cx + hx, base_y, z_val), (cx, y_top, z_val)]
            else:
                pts = [(cx + hx, base_y, z_val), (cx - hx, base_y, z_val), (cx, y_top, z_val)]
            self.positions.extend(pts)
            self.normals.extend([(0.0, 0.0, z_sign)] * 3)
            self.uvs.extend([(ux, uy)] * 3)
            self.colors.extend([vcol] * 3)
            self.uv1s.extend([uv1] * 3)
            self.indices.extend([b, b + 1, b + 2])

    def add_cylinder_y(
        self,
        cx: float,
        y0: float,
        y1: float,
        cz: float,
        r_bottom: float,
        r_top: float,
        segments: int,
        swatch: str,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        for i in range(segments):
            a0 = (2.0 * math.pi * i) / segments
            a1 = (2.0 * math.pi * (i + 1)) / segments
            p0 = (cx + math.cos(a0) * r_bottom, y0, cz + math.sin(a0) * r_bottom)
            p1 = (cx + math.cos(a1) * r_bottom, y0, cz + math.sin(a1) * r_bottom)
            p2 = (cx + math.cos(a1) * r_top, y1, cz + math.sin(a1) * r_top)
            p3 = (cx + math.cos(a0) * r_top, y1, cz + math.sin(a0) * r_top)
            self.add_quad(p0, p3, p2, p1, swatch, vcol, uv1)

    def add_hollow_cylinder_y(
        self,
        cx: float,
        y0: float,
        y1: float,
        cz: float,
        r_in: float,
        r_out: float,
        segments: int,
        swatch: str,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        for i in range(segments):
            a0 = (2.0 * math.pi * i) / segments
            a1 = (2.0 * math.pi * (i + 1)) / segments
            ca0, sa0 = math.cos(a0), math.sin(a0)
            ca1, sa1 = math.cos(a1), math.sin(a1)
            ob0 = (cx + ca0 * r_out, y0, cz + sa0 * r_out)
            ob1 = (cx + ca1 * r_out, y0, cz + sa1 * r_out)
            ot1 = (cx + ca1 * r_out, y1, cz + sa1 * r_out)
            ot0 = (cx + ca0 * r_out, y1, cz + sa0 * r_out)
            ib0 = (cx + ca0 * r_in, y0, cz + sa0 * r_in)
            ib1 = (cx + ca1 * r_in, y0, cz + sa1 * r_in)
            it1 = (cx + ca1 * r_in, y1, cz + sa1 * r_in)
            it0 = (cx + ca0 * r_in, y1, cz + sa0 * r_in)
            self.add_quad(ob0, ot0, ot1, ob1, swatch, vcol, uv1)
            self.add_quad(ib0, ib1, it1, it0, swatch, vcol, uv1)
            self.add_quad(ot0, it0, it1, ot1, swatch, vcol, uv1)
            self.add_quad(ob0, ob1, ib1, ib0, swatch, vcol, uv1)

    def add_hollow_cylinder_x(
        self,
        x0: float,
        x1: float,
        cy: float,
        cz: float,
        r_in: float,
        r_out: float,
        segments: int,
        swatch: str,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        for i in range(segments):
            a0 = (2.0 * math.pi * i) / segments
            a1 = (2.0 * math.pi * (i + 1)) / segments
            ca0, sa0 = math.cos(a0), math.sin(a0)
            ca1, sa1 = math.cos(a1), math.sin(a1)
            ob0 = (x0, cy + ca0 * r_out, cz + sa0 * r_out)
            ob1 = (x0, cy + ca1 * r_out, cz + sa1 * r_out)
            ot1 = (x1, cy + ca1 * r_out, cz + sa1 * r_out)
            ot0 = (x1, cy + ca0 * r_out, cz + sa0 * r_out)
            ib0 = (x0, cy + ca0 * r_in, cz + sa0 * r_in)
            ib1 = (x0, cy + ca1 * r_in, cz + sa1 * r_in)
            it1 = (x1, cy + ca1 * r_in, cz + sa1 * r_in)
            it0 = (x1, cy + ca0 * r_in, cz + sa0 * r_in)
            self.add_quad(ob0, ob1, ot1, ot0, swatch, vcol, uv1)
            self.add_quad(ib0, it0, it1, ib1, swatch, vcol, uv1)
            self.add_quad(ot0, ot1, it1, it0, swatch, vcol, uv1)
            self.add_quad(ob0, ib0, ib1, ob1, swatch, vcol, uv1)

    def add_lathe_y(
        self,
        cx: float,
        cz: float,
        profile_ry: list[tuple[float, float]],
        segments: int,
        swatch: str,
        scale_x: float = 1.0,
        scale_z: float = 1.0,
        cap_bottom: bool = False,
        cap_top: bool = False,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        """Smooth-normal revolved surface around +Y (ordered from bottom y to top y) with CCW outward winding."""
        if len(profile_ry) < 2 or segments < 3:
            return
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]
        n_rings = len(profile_ry)
        base = len(self.positions)

        ring_slopes: list[tuple[float, float]] = []
        for r_idx in range(n_rings):
            r_prev, y_prev = profile_ry[max(0, r_idx - 1)]
            r_next, y_next = profile_ry[min(n_rings - 1, r_idx + 1)]
            dr = r_next - r_prev
            dy = y_next - y_prev
            # Outward normal in (r, y) plane for upward profile is (+dy, -dr)
            nr = dy if abs(dy) > 1e-6 or abs(dr) > 1e-6 else 1.0
            ny = -dr
            nlen = max(1e-6, math.hypot(nr, ny))
            ring_slopes.append((nr / nlen, ny / nlen))

        for r_idx, (rad, py) in enumerate(profile_ry):
            nr_w, ny_w = ring_slopes[r_idx]
            v_frac = r_idx / max(1, n_rings - 1)
            for s_idx in range(segments + 1):
                u_frac = s_idx / segments
                ang = 2.0 * math.pi * u_frac
                ca = math.cos(ang)
                sa = math.sin(ang)
                px = cx + ca * rad * scale_x
                pz = cz + sa * rad * scale_z
                nx = nr_w * ca / max(0.2, scale_x)
                nz = nr_w * sa / max(0.2, scale_z)
                nlen = max(1e-6, math.sqrt(nx * nx + ny_w * ny_w + nz * nz))
                self.positions.append((px, py, pz))
                self.normals.append((nx / nlen, ny_w / nlen, nz / nlen))
                self.uvs.append((ux + (u_frac - 0.5) * 2.0 * hu, uy + (v_frac - 0.5) * 2.0 * hv))
                self.colors.append(vcol)
                self.uv1s.append(uv1)

        stride = segments + 1
        for r_idx in range(n_rings - 1):
            for s_idx in range(segments):
                i0 = base + r_idx * stride + s_idx
                i1 = i0 + 1
                i2 = i0 + stride + 1
                i3 = i0 + stride
                # Outward CCW winding around +Y: (bottom_a0, top_a0, top_a1) & (bottom_a0, top_a1, bottom_a1)
                self.indices.extend([i0, i3, i2, i0, i2, i1])

        if cap_bottom and profile_ry[0][0] > 1e-4:
            r0, y0 = profile_ry[0]
            c_idx = len(self.positions)
            self.positions.append((cx, y0, cz))
            self.normals.append((0.0, -1.0, 0.0))
            self.uvs.append((ux, uy))
            self.colors.append(vcol)
            self.uv1s.append(uv1)
            ring_start = len(self.positions)
            for s_idx in range(segments + 1):
                ang = 2.0 * math.pi * s_idx / segments
                self.positions.append((cx + math.cos(ang) * r0 * scale_x, y0, cz + math.sin(ang) * r0 * scale_z))
                self.normals.append((0.0, -1.0, 0.0))
                self.uvs.append((ux, uy))
                self.colors.append(vcol)
                self.uv1s.append(uv1)
            for s_idx in range(segments):
                self.indices.extend([c_idx, ring_start + s_idx, ring_start + s_idx + 1])

        if cap_top and profile_ry[-1][0] > 1e-4:
            rt, yt = profile_ry[-1]
            c_idx = len(self.positions)
            self.positions.append((cx, yt, cz))
            self.normals.append((0.0, 1.0, 0.0))
            self.uvs.append((ux, uy))
            self.colors.append(vcol)
            self.uv1s.append(uv1)
            ring_start = len(self.positions)
            for s_idx in range(segments + 1):
                ang = 2.0 * math.pi * s_idx / segments
                self.positions.append((cx + math.cos(ang) * rt * scale_x, yt, cz + math.sin(ang) * rt * scale_z))
                self.normals.append((0.0, 1.0, 0.0))
                self.uvs.append((ux, uy))
                self.colors.append(vcol)
                self.uv1s.append(uv1)
            for s_idx in range(segments):
                self.indices.extend([c_idx, ring_start + s_idx + 1, ring_start + s_idx])

    def add_sculpted_ellipsoid(
        self,
        cx: float,
        cy: float,
        cz: float,
        rx: float,
        ry: float,
        rz: float,
        rings: int,
        sectors: int,
        swatch: str,
        cheek_fullness: float = 0.0,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
    ) -> None:
        """Smooth organic Studio Ghibli ellipsoid (with optional cheek fullness & chin taper) with outward CCW normals."""
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]
        base = len(self.positions)
        for r in range(rings + 1):
            v_ang = math.pi * r / rings
            sin_v = math.sin(v_ang)
            cos_v = math.cos(v_ang)
            # Subtle Ghibli cheek fullness in lower-mid face and gentle chin taper at bottom
            profile_scale = 1.0
            if cheek_fullness > 0.0:
                cheek_band = math.exp(-((cos_v + 0.22) ** 2) / 0.14)
                chin_taper = 0.88 if cos_v < -0.65 else 1.0
                profile_scale = (1.0 + cheek_fullness * cheek_band) * chin_taper
            for s in range(sectors + 1):
                u_ang = 2.0 * math.pi * s / sectors
                dx = sin_v * math.cos(u_ang)
                dy = cos_v
                dz = sin_v * math.sin(u_ang)
                px = cx + dx * rx * profile_scale
                py = cy + dy * ry
                pz = cz + dz * rz * profile_scale
                nx = dx / max(1e-4, rx)
                ny = dy / max(1e-4, ry)
                nz = dz / max(1e-4, rz)
                nlen = max(1e-6, math.sqrt(nx * nx + ny * ny + nz * nz))
                self.positions.append((px, py, pz))
                self.normals.append((nx / nlen, ny / nlen, nz / nlen))
                self.uvs.append((ux + (s / sectors - 0.5) * 2.0 * hu, uy + (r / rings - 0.5) * 2.0 * hv))
                self.colors.append(vcol)
                self.uv1s.append(uv1)

        stride = sectors + 1
        for r in range(rings):
            for s in range(sectors):
                i0 = base + r * stride + s
                i1 = i0 + 1
                i2 = i0 + stride + 1
                i3 = i0 + stride
                self.indices.extend([i0, i1, i2, i0, i2, i3])

    def add_curved_cloth_panel(
        self,
        w_top: float,
        w_bottom: float,
        height: float,
        z_arch: float,
        z_flare: float,
        thickness: float,
        segs_x: int,
        segs_y: int,
        swatch: str,
        trim_swatch: str | None = None,
    ) -> None:
        """Watertight two-sided curved cloth/skirt panel hanging from y = 0 down to y = -height."""
        half_t = thickness * 0.5
        for side_sign in (1.0, -1.0):
            for iy in range(segs_y):
                v0 = iy / segs_y
                v1 = (iy + 1) / segs_y
                use_swatch = trim_swatch if (trim_swatch and iy == segs_y - 1) else swatch
                for ix in range(segs_x):
                    u0 = ix / segs_x - 0.5
                    u1 = (ix + 1) / segs_x - 0.5

                    def _pt(u: float, v: float) -> tuple[float, float, float]:
                        w = w_top + (w_bottom - w_top) * v
                        x = u * w
                        y = -v * height
                        arch = math.cos(u * math.pi) * z_arch
                        flare = (v * v) * z_flare
                        z = arch + flare + side_sign * half_t
                        return (x, y, z)

                    p00 = _pt(u0, v0)
                    p10 = _pt(u1, v0)
                    p11 = _pt(u1, v1)
                    p01 = _pt(u0, v1)
                    if side_sign > 0:
                        self.add_quad(p01, p11, p10, p00, use_swatch)
                    else:
                        self.add_quad(p00, p10, p11, p01, use_swatch)

    def _emit_tri_outward(
        self,
        i0: int,
        i1: int,
        i2: int,
        ref_out: tuple[float, float, float],
    ) -> None:
        p0, p1, p2 = self.positions[i0], self.positions[i1], self.positions[i2]
        e1 = (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
        e2 = (p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2])
        cx = e1[1] * e2[2] - e1[2] * e2[1]
        cy = e1[2] * e2[0] - e1[0] * e2[2]
        cz = e1[0] * e2[1] - e1[1] * e2[0]
        if cx * ref_out[0] + cy * ref_out[1] + cz * ref_out[2] >= 0.0:
            self.indices.extend([i0, i1, i2])
        else:
            self.indices.extend([i0, i2, i1])

    def add_crown_ellipsoid(
        self,
        cx: float,
        cy: float,
        cz: float,
        rx: float,
        ry: float,
        rz: float,
        rings: int,
        sectors: int,
        swatch: str,
        wind_phase: float,
        sss_scale: float = 1.0,
        crown_center: tuple[float, float, float] | None = None,
        flutter_min: float = 0.15,
        flutter_max: float = 1.0,
        craft_mat_id: float = 0.0,
    ) -> None:
        """Foliage cluster with 75/25 normals, COLOR_0 [AO, windWeight, SSS, 0] & TEXCOORD_1 [phase, craftMatId]."""
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]
        ccx, ccy, ccz = crown_center if crown_center is not None else (cx, cy, cz)
        base = len(self.positions)
        for r in range(rings + 1):
            v_ang = math.pi * r / rings
            sin_v = math.sin(v_ang)
            cos_v = math.cos(v_ang)
            for s in range(sectors + 1):
                u_ang = 2.0 * math.pi * s / sectors
                dx = sin_v * math.cos(u_ang)
                dy = cos_v
                dz = sin_v * math.sin(u_ang)
                jitter = 1.0 + 0.12 * math.sin(u_ang * 3.0 + v_ang * 2.0 + wind_phase * 6.28)
                px = cx + dx * rx * jitter
                py = cy + dy * ry * jitter
                pz = cz + dz * rz * jitter
                # 75% spherized outward from crown centroid + 25% upward (+Y) normal transfer
                rx_dir = px - ccx
                ry_dir = py - ccy
                rz_dir = pz - ccz
                rlen = max(1e-6, math.sqrt(rx_dir * rx_dir + ry_dir * ry_dir + rz_dir * rz_dir))
                nx = 0.75 * (rx_dir / rlen)
                ny = 0.75 * (ry_dir / rlen) + 0.25
                nz = 0.75 * (rz_dir / rlen)
                nlen = max(1e-6, math.sqrt(nx * nx + ny * ny + nz * nz))
                ao = max(0.38, min(1.0, 0.55 + 0.45 * dy))
                sss = max(0.0, min(1.0, (0.65 + 0.35 * sin_v) * sss_scale))
                flutter = 0.0 if py <= 0.005 else max(flutter_min, min(flutter_max, flutter_min + (flutter_max - flutter_min) * (0.45 + 0.55 * sin_v)))
                self.positions.append((px, py, pz))
                self.normals.append((nx / nlen, ny / nlen, nz / nlen))
                self.uvs.append((ux + (s / sectors - 0.5) * 2.0 * hu, uy + (r / rings - 0.5) * 2.0 * hv))
                self.colors.append((ao, flutter, sss, 0.0))
                self.uv1s.append((wind_phase, craft_mat_id))

        stride = sectors + 1
        for r in range(rings):
            for s in range(sectors):
                i0 = base + r * stride + s
                i1 = i0 + 1
                i2 = i0 + stride + 1
                i3 = i0 + stride
                self.indices.extend([i0, i1, i2, i0, i2, i3])

    def add_cambered_blade(
        self,
        spine_pts: list[tuple[float, float, float]],
        half_widths: list[float],
        side_dir: tuple[float, float, float],
        swatch: str,
        wind_phase: float,
        flutter_start: float = 0.0,
        flutter_end: float = 0.95,
        ao_start: float = 0.48,
        ao_end: float = 0.98,
        thickness: float = 0.008,
        up_normal_blend: float = 0.60,
        crown_center: tuple[float, float, float] | None = None,
        sss_val: float = 0.55,
        craft_mat_id: float = 0.0,
    ) -> None:
        """Two-sided cambered botanical ribbon/petal/frond tapering to a crisp tip (4*(N-1)-2 tris for N spine_pts)."""
        n_pts = len(spine_pts)
        if n_pts < 3 or len(half_widths) != n_pts:
            return
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]
        sx, sy, sz = side_dir
        slen = max(1e-6, math.sqrt(sx * sx + sy * sy + sz * sz))
        sx, sy, sz = sx / slen, sy / slen, sz / slen

        def _baked_normal(px: float, py: float, pz: float, face_nx: float, face_ny: float, face_nz: float) -> tuple[float, float, float]:
            if crown_center is not None:
                rx_d = px - crown_center[0]
                ry_d = py - crown_center[1]
                rz_d = pz - crown_center[2]
                rl = max(1e-6, math.sqrt(rx_d * rx_d + ry_d * ry_d + rz_d * rz_d))
                bx = 0.75 * (rx_d / rl)
                by = 0.75 * (ry_d / rl) + 0.25
                bz = 0.75 * (rz_d / rl)
            else:
                bx = (1.0 - up_normal_blend) * face_nx
                by = (1.0 - up_normal_blend) * face_ny + up_normal_blend
                bz = (1.0 - up_normal_blend) * face_nz
            bl = max(1e-6, math.sqrt(bx * bx + by * by + bz * bz))
            return (bx / bl, by / bl, bz / bl)

        # Compute spine tangents & local face normal = normalize(side x tangent)
        face_normals: list[tuple[float, float, float]] = []
        for idx in range(n_pts):
            p_prev = spine_pts[max(0, idx - 1)]
            p_next = spine_pts[min(n_pts - 1, idx + 1)]
            tx, ty, tz = p_next[0] - p_prev[0], p_next[1] - p_prev[1], p_next[2] - p_prev[2]
            fnx = sy * tz - sz * ty
            fny = sz * tx - sx * tz
            fnz = sx * ty - sy * tx
            fl = max(1e-6, math.sqrt(fnx * fnx + fny * fny + fnz * fnz))
            fnx, fny, fnz = fnx / fl, fny / fl, fnz / fl
            if fny < 0.0:
                fnx, fny, fnz = -fnx, -fny, -fnz
            face_normals.append((fnx, fny, fnz))

        for side_sign in (1.0, -1.0):
            ring_pairs: list[tuple[int, int]] = []
            for idx in range(n_pts - 1):
                t = idx / (n_pts - 1)
                cx, cy, cz = spine_pts[idx]
                hw = max(0.002, half_widths[idx])
                fnx, fny, fnz = face_normals[idx]
                off = side_sign * thickness * 0.5 * (1.0 - 0.65 * t)
                camber = side_sign * hw * 0.16
                ao = ao_start + (ao_end - ao_start) * t
                flut = 0.0 if cy <= 0.005 else (flutter_start + (flutter_end - flutter_start) * (t**1.35))
                sss_cur = max(0.0, min(1.0, sss_val * (0.55 + 0.45 * t)))
                vcol = (ao, max(0.0, min(1.0, flut)), sss_cur, 0.0)
                uv1_cur = (wind_phase, craft_mat_id)
                n_baked = _baked_normal(cx, cy, cz, fnx * side_sign, fny * side_sign, fnz * side_sign)

                p_left = (
                    cx - sx * hw + fnx * (off - abs(camber) * 0.35),
                    cy - sy * hw + fny * (off - abs(camber) * 0.35),
                    cz - sz * hw + fnz * (off - abs(camber) * 0.35),
                )
                p_right = (
                    cx + sx * hw + fnx * (off - abs(camber) * 0.35),
                    cy + sy * hw + fny * (off - abs(camber) * 0.35),
                    cz + sz * hw + fnz * (off - abs(camber) * 0.35),
                )
                i_l = len(self.positions)
                self.positions.extend([p_left, p_right])
                self.normals.extend([n_baked, n_baked])
                self.uvs.extend(
                    [
                        (ux - hu * 0.8, uy + (t - 0.5) * 1.6 * hv),
                        (ux + hu * 0.8, uy + (t - 0.5) * 1.6 * hv),
                    ]
                )
                self.colors.extend([vcol, vcol])
                self.uv1s.extend([uv1_cur, uv1_cur])
                ring_pairs.append((i_l, i_l + 1))

            # Crisp pointed tip vertex
            tx_p, ty_p, tz_p = spine_pts[-1]
            fnx_t, fny_t, fnz_t = face_normals[-1]
            tip_pos = (
                tx_p + fnx_t * side_sign * thickness * 0.18,
                ty_p + fny_t * side_sign * thickness * 0.18,
                tz_p + fnz_t * side_sign * thickness * 0.18,
            )
            tip_flut = 0.0 if ty_p <= 0.005 else flutter_end
            i_tip = len(self.positions)
            self.positions.append(tip_pos)
            self.normals.append(_baked_normal(tx_p, ty_p, tz_p, fnx_t * side_sign, fny_t * side_sign, fnz_t * side_sign))
            self.uvs.append((ux, uy + 0.8 * hv))
            self.colors.append((ao_end, max(0.0, min(1.0, tip_flut)), max(0.0, min(1.0, sss_val)), 0.0))
            self.uv1s.append((wind_phase, craft_mat_id))

            for seg_i in range(len(ring_pairs) - 1):
                l0, r0 = ring_pairs[seg_i]
                l1, r1 = ring_pairs[seg_i + 1]
                fn = face_normals[seg_i]
                out_ref = (fn[0] * side_sign, fn[1] * side_sign, fn[2] * side_sign)
                self._emit_tri_outward(l0, r0, r1, out_ref)
                self._emit_tri_outward(l0, r1, l1, out_ref)

            l_last, r_last = ring_pairs[-1]
            fn_end = face_normals[-2]
            out_end = (fn_end[0] * side_sign, fn_end[1] * side_sign, fn_end[2] * side_sign)
            self._emit_tri_outward(l_last, r_last, i_tip, out_end)

    def add_wind_torn_banana_frond(
        self,
        collar: tuple[float, float, float],
        azim_rad: float,
        reach_m: float,
        rise_m: float,
        droop_m: float,
        max_half_width: float,
        lamina_swatch: str,
        midrib_swatch: str = "backlit_foliage",
        wind_phase: float = 0.0,
        crown_center: tuple[float, float, float] | None = None,
        sss_val: float = 0.65,
        craft_mat_id: float = 0.0,
    ) -> None:
        """Broad tropical Vietnamese banana paddle frond (tàu lá chuối) with pale-chartreuse midrib & V-notched wind splits."""
        ca, sa = math.cos(azim_rad), math.sin(azim_rad)
        sx, sz = -sa, ca
        ccx, ccy, ccz = crown_center if crown_center is not None else (collar[0], collar[1] + 0.35, collar[2])
        ux, uy = SWATCH_UV_LOOKUP[lamina_swatch]
        hu, hv = SWATCH_UV_HALF_EXTENT[lamina_swatch]

        def _spine_pt(u: float) -> tuple[float, float, float]:
            u_c = max(0.0, min(1.0, u))
            r_u = reach_m * (u_c**0.90)
            y_u = collar[1] + rise_m * math.sin(math.pi * (u_c**0.72)) - droop_m * (u_c**2.12)
            drift = 0.055 * math.sin(wind_phase * 6.28318) * (u_c * u_c)
            return (collar[0] + ca * r_u + sx * drift, y_u, collar[2] + sa * r_u + sz * drift)

        def _crown_normal(px: float, py: float, pz: float) -> tuple[float, float, float]:
            rx_d, ry_d, rz_d = px - ccx, py - ccy, pz - ccz
            rl = max(1e-6, math.sqrt(rx_d * rx_d + ry_d * ry_d + rz_d * rz_d))
            bx = 0.75 * (rx_d / rl)
            by = 0.75 * (ry_d / rl) + 0.25
            bz = 0.75 * (rz_d / rl)
            bl = max(1e-6, math.sqrt(bx * bx + by * by + bz * bz))
            return (bx / bl, by / bl, bz / bl)

        # 1. Stout channelled petiole & pale-chartreuse central midrib (sống lá chuối)
        midrib_us = [0.0, 0.22, 0.50, 0.76, 0.97]
        self.add_curved_tube(
            pts=[_spine_pt(u) for u in midrib_us],
            radii=[0.036, 0.028, 0.020, 0.012, 0.005],
            sides=4,
            swatch=midrib_swatch,
            wind_phase=wind_phase,
            flutter_start=0.14,
            flutter_end=0.98,
            ao_start=0.58,
            ao_end=0.98,
            sss_val=sss_val * 0.65,
            craft_mat_id=craft_mat_id,
        )

        # 2. Broad gull-wing oblong paddle half-laminas split by staggered V-shaped wind-tear clefts
        def _blade_hw(s: float) -> float:
            if s < 0.14:
                return max_half_width * (0.38 + 0.62 * math.sin(0.5 * math.pi * (s / 0.14)))
            if s <= 0.78:
                return max_half_width * (1.0 - 0.08 * ((s - 0.42) ** 2))
            return max_half_width * max(0.20, math.cos(0.5 * math.pi * ((s - 0.78) / 0.22) * 0.86))

        left_strips = [(0.00, 0.34, 0.24), (0.38, 0.71, 0.35), (0.75, 1.00, 0.28)]
        right_strips = [(0.00, 0.28, 0.22), (0.32, 0.66, 0.36), (0.70, 1.00, 0.30)]

        for lat_sign, strips in ((-1.0, left_strips), (1.0, right_strips)):
            for s0, s1, dihedral_rad in strips:
                s_samples = (s0, 0.5 * (s0 + s1), s1)
                cos_d = math.cos(dihedral_rad)
                sin_d = math.sin(dihedral_rad)
                # Local geometric outward upper normal of this gull-wing half-blade strip
                p_a = _spine_pt(0.17 + 0.83 * s0)
                p_b = _spine_pt(0.17 + 0.83 * s1)
                tx, ty, tz = p_b[0] - p_a[0], p_b[1] - p_a[1], p_b[2] - p_a[2]
                tl = max(1e-6, math.sqrt(tx * tx + ty * ty + tz * tz))
                tx, ty, tz = tx / tl, ty / tl, tz / tl
                lx_v, ly_v, lz_v = lat_sign * cos_d * sx, -sin_d, lat_sign * cos_d * sz
                fnx = ty * lz_v - tz * ly_v
                fny = tz * lx_v - tx * lz_v
                fnz = tx * ly_v - ty * lx_v
                fl = max(1e-6, math.sqrt(fnx * fnx + fny * fny + fnz * fnz))
                fnx, fny, fnz = fnx / fl, fny / fl, fnz / fl
                if fny < 0.0:
                    fnx, fny, fnz = -fnx, -fny, -fnz

                for face_sign in (1.0, -1.0):
                    ring_pairs: list[tuple[int, int]] = []
                    out_ref = (fnx * face_sign, fny * face_sign, fnz * face_sign)
                    off = face_sign * 0.0038
                    for idx_s, sm in enumerate(s_samples):
                        s_in = max(0.0, min(1.0, sm + (-0.012 if idx_s == 0 and s0 > 0.0 else (0.012 if idx_s == 2 and s1 < 1.0 else 0.0))))
                        u_in = 0.17 + 0.83 * s_in
                        u_out = 0.17 + 0.83 * sm
                        mx_i, my_i, mz_i = _spine_pt(u_in)
                        mx_o, my_o, mz_o = _spine_pt(u_out)
                        hw = _blade_hw(sm)
                        vein_fwd = 0.16 * hw

                        pin = (
                            mx_i + lat_sign * sx * 0.010 + fnx * off,
                            my_i + fny * off,
                            mz_i + lat_sign * sz * 0.010 + fnz * off,
                        )
                        pout = (
                            mx_o + lat_sign * sx * hw * cos_d + ca * vein_fwd + fnx * off,
                            my_o - hw * sin_d + fny * off,
                            mz_o + lat_sign * sz * hw * cos_d + sa * vein_fwd + fnz * off,
                        )
                        ao_in = 0.56 + 0.36 * u_in
                        ao_out = 0.68 + 0.32 * u_out
                        flut_in = 0.0 if pin[1] <= 0.005 else min(1.0, 0.22 + 0.74 * (u_in**1.20))
                        flut_out = 0.0 if pout[1] <= 0.005 else min(1.0, 0.62 + 0.38 * (min(1.0, u_out / 0.72) ** 0.70))
                        sss_in = max(0.0, min(1.0, sss_val * (0.65 + 0.25 * u_in)))
                        sss_out = max(0.0, min(1.0, sss_val * (0.75 + 0.25 * u_out)))

                        n_in = _crown_normal(*pin)
                        n_out = _crown_normal(*pout)
                        base_v = len(self.positions)
                        self.positions.extend([pin, pout])
                        self.normals.extend([n_in, n_out])
                        self.uvs.extend(
                            [
                                (ux - hu * 0.75, uy + (sm - 0.5) * 1.5 * hv),
                                (ux + hu * 0.75, uy + (sm - 0.5) * 1.5 * hv),
                            ]
                        )
                        self.colors.extend(
                            [
                                (ao_in, flut_in, sss_in, 0.0),
                                (ao_out, flut_out, sss_out, 0.0),
                            ]
                        )
                        self.uv1s.extend(
                            [
                                (wind_phase, craft_mat_id),
                                (wind_phase, craft_mat_id),
                            ]
                        )
                        ring_pairs.append((base_v, base_v + 1))

                    for seg_k in range(len(ring_pairs) - 1):
                        i0, o0 = ring_pairs[seg_k]
                        i1, o1 = ring_pairs[seg_k + 1]
                        self._emit_tri_outward(i0, o0, o1, out_ref)
                        self._emit_tri_outward(i0, o1, i1, out_ref)

    def add_curved_tube(
        self,
        pts: list[tuple[float, float, float]],
        radii: list[float],
        sides: int,
        swatch: str,
        wind_phase: float = 0.0,
        flutter_start: float = 0.0,
        flutter_end: float = 0.0,
        ao_start: float = 0.50,
        ao_end: float = 0.92,
        rib_amp: float = 0.0,
        cap_end: bool = False,
        sss_val: float = 0.0,
        craft_mat_id: float = 0.0,
        night_glow: float = 0.0,
        cap_start: bool = False,
    ) -> None:
        """Smooth parallel-transported 3D tube along curved spine (2*(len(pts)-1)*sides tris)."""
        n_rings = len(pts)
        if n_rings < 2 or len(radii) != n_rings or sides < 3:
            return
        ux, uy = SWATCH_UV_LOOKUP[swatch]
        hu, hv = SWATCH_UV_HALF_EXTENT[swatch]

        tangents: list[tuple[float, float, float]] = []
        for k in range(n_rings):
            p_prev = pts[max(0, k - 1)]
            p_next = pts[min(n_rings - 1, k + 1)]
            tx, ty, tz = p_next[0] - p_prev[0], p_next[1] - p_prev[1], p_next[2] - p_prev[2]
            tl = max(1e-6, math.sqrt(tx * tx + ty * ty + tz * tz))
            tangents.append((tx / tl, ty / tl, tz / tl))

        t0 = tangents[0]
        ref = (0.0, 1.0, 0.0) if abs(t0[1]) < 0.9 else (1.0, 0.0, 0.0)
        dot0 = ref[0] * t0[0] + ref[1] * t0[1] + ref[2] * t0[2]
        nx0, ny0, nz0 = ref[0] - dot0 * t0[0], ref[1] - dot0 * t0[1], ref[2] - dot0 * t0[2]
        nl0 = max(1e-6, math.sqrt(nx0 * nx0 + ny0 * ny0 + nz0 * nz0))
        cur_n = (nx0 / nl0, ny0 / nl0, nz0 / nl0)

        ring_bases: list[int] = []
        for k in range(n_rings):
            tk = tangents[k]
            proj = cur_n[0] * tk[0] + cur_n[1] * tk[1] + cur_n[2] * tk[2]
            nnx, nny, nnz = cur_n[0] - proj * tk[0], cur_n[1] - proj * tk[1], cur_n[2] - proj * tk[2]
            nnl = max(1e-6, math.sqrt(nnx * nnx + nny * nny + nnz * nnz))
            cur_n = (nnx / nnl, nny / nnl, nnz / nnl)
            # B = N x T so radial(a) = cos(a)*N + sin(a)*B has outward normal around +T
            bx = cur_n[1] * tk[2] - cur_n[2] * tk[1]
            by = cur_n[2] * tk[0] - cur_n[0] * tk[2]
            bz = cur_n[0] * tk[1] - cur_n[1] * tk[0]

            v_frac = k / (n_rings - 1)
            cx, cy, cz = pts[k]
            rad_base = radii[k]
            ao = ao_start + (ao_end - ao_start) * v_frac
            flut = 0.0 if cy <= 0.005 else (flutter_start + (flutter_end - flutter_start) * (v_frac**1.4))
            vcol = (ao, max(0.0, min(1.0, flut)), max(0.0, min(1.0, sss_val)), night_glow)
            uv1_cur = (wind_phase, craft_mat_id)

            r_start = len(self.positions)
            ring_bases.append(r_start)
            for s in range(sides):
                ang = 2.0 * math.pi * s / sides
                ca, sa = math.cos(ang), math.sin(ang)
                rx = ca * cur_n[0] + sa * bx
                ry = ca * cur_n[1] + sa * by
                rz = ca * cur_n[2] + sa * bz
                rad = rad_base * (1.0 + rib_amp * math.cos(ang * sides))
                px, py, pz = cx + rx * rad, cy + ry * rad, cz + rz * rad
                # Blend slight +Y softness on botanical stems while keeping crisp cylindrical shading
                gnx, gny, gnz = 0.85 * rx, 0.85 * ry + 0.15, 0.85 * rz
                gnl = max(1e-6, math.sqrt(gnx * gnx + gny * gny + gnz * gnz))
                self.positions.append((px, py, pz))
                self.normals.append((gnx / gnl, gny / gnl, gnz / gnl))
                self.uvs.append((ux + (s / sides - 0.5) * 1.6 * hu, uy + (v_frac - 0.5) * 1.6 * hv))
                self.colors.append(vcol)
                self.uv1s.append(uv1_cur)

        for k in range(n_rings - 1):
            b0 = ring_bases[k]
            b1 = ring_bases[k + 1]
            c_mid = (
                0.5 * (pts[k][0] + pts[k + 1][0]),
                0.5 * (pts[k][1] + pts[k + 1][1]),
                0.5 * (pts[k][2] + pts[k + 1][2]),
            )
            for s in range(sides):
                s_next = (s + 1) % sides
                i0 = b0 + s
                i1 = b0 + s_next
                i2 = b1 + s_next
                i3 = b1 + s
                p_avg = self.positions[i0]
                out_ref = (p_avg[0] - c_mid[0], p_avg[1] - c_mid[1], p_avg[2] - c_mid[2])
                self._emit_tri_outward(i0, i3, i2, out_ref)
                self._emit_tri_outward(i0, i2, i1, out_ref)

        if cap_start and radii[0] > 1e-4:
            cx_s, cy_s, cz_s = pts[0]
            tk_s = (-tangents[0][0], -tangents[0][1], -tangents[0][2])
            flut_s = 0.0 if cy_s <= 0.005 else flutter_start
            c_idx = len(self.positions)
            self.positions.append((cx_s, cy_s, cz_s))
            self.normals.append(tk_s)
            self.uvs.append((ux, uy))
            self.colors.append((ao_start, max(0.0, min(1.0, flut_s)), max(0.0, min(1.0, sss_val)), night_glow))
            self.uv1s.append((wind_phase, craft_mat_id))
            b_first = ring_bases[0]
            for s in range(sides):
                s_next = (s + 1) % sides
                self._emit_tri_outward(c_idx, b_first + s_next, b_first + s, tk_s)

        if cap_end and radii[-1] > 1e-4:
            cx_e, cy_e, cz_e = pts[-1]
            tk_e = tangents[-1]
            flut_e = 0.0 if cy_e <= 0.005 else flutter_end
            c_idx = len(self.positions)
            self.positions.append((cx_e, cy_e, cz_e))
            self.normals.append(tk_e)
            self.uvs.append((ux, uy))
            self.colors.append((ao_end, max(0.0, min(1.0, flut_e)), max(0.0, min(1.0, sss_val)), night_glow))
            self.uv1s.append((wind_phase, craft_mat_id))
            b_last = ring_bases[-1]
            for s in range(sides):
                s_next = (s + 1) % sides
                self._emit_tri_outward(c_idx, b_last + s, b_last + s_next, tk_e)

    def add_tube_along_polyline(
        self,
        pts: list[tuple[float, float, float]],
        r_start: float,
        r_end: float,
        sides: int,
        swatch: str,
        vcol: tuple[float, float, float, float] = (1.0, 0.0, 0.0, 0.0),
        uv1: tuple[float, float] = (0.0, 0.0),
        cap_ends: bool = False,
    ) -> None:
        """Rigid/articulated polyline tube with exact vcol and uv1 propagation and optional end caps."""
        n_pts = len(pts)
        if n_pts < 2 or sides < 3:
            return
        radii = [r_start + (r_end - r_start) * (i / (n_pts - 1)) for i in range(n_pts)]
        self.add_curved_tube(
            pts=pts,
            radii=radii,
            sides=sides,
            swatch=swatch,
            wind_phase=uv1[0],
            flutter_start=vcol[1],
            flutter_end=vcol[1],
            ao_start=vcol[0],
            ao_end=vcol[0],
            cap_end=cap_ends,
            sss_val=vcol[2],
            craft_mat_id=uv1[1],
            night_glow=vcol[3],
            cap_start=cap_ends,
        )


@dataclass
class GlbNodeSpec:
    name: str
    translation: tuple[float, float, float] = (0.0, 0.0, 0.0)
    mesh: MeshPart | None = None
    children: list["GlbNodeSpec"] = field(default_factory=list)


def export_glb(
    root_nodes: list[GlbNodeSpec],
    out_path: Path,
    image_uri: str = "../Textures/KazuoOgaPaletteAtlas.png",
) -> dict[str, Any]:
    """Serialize node tree + meshes into a valid binary glTF 2.0 (.glb) file."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bin_blob = bytearray()
    buffer_views: list[dict[str, Any]] = []
    accessors: list[dict[str, Any]] = []
    meshes_json: list[dict[str, Any]] = []
    nodes_json: list[dict[str, Any]] = []

    total_verts = 0
    total_tris = 0
    named_nodes: list[str] = []

    def _pad4(b: bytearray) -> None:
        while len(b) % 4 != 0:
            b.append(0)

    def _append_accessor(
        arr: np.ndarray,
        component_type: int,
        acc_type: str,
        target: int,
        include_minmax: bool = False,
    ) -> int:
        _pad4(bin_blob)
        byte_offset = len(bin_blob)
        raw = arr.tobytes()
        bin_blob.extend(raw)
        _pad4(bin_blob)
        bv_idx = len(buffer_views)
        buffer_views.append(
            {
                "buffer": 0,
                "byteOffset": byte_offset,
                "byteLength": len(raw),
                "target": target,
            }
        )
        acc: dict[str, Any] = {
            "bufferView": bv_idx,
            "byteOffset": 0,
            "componentType": component_type,
            "count": int(arr.shape[0]),
            "type": acc_type,
        }
        if include_minmax and arr.size > 0:
            acc["min"] = [float(x) for x in arr.min(axis=0)]
            acc["max"] = [float(x) for x in arr.max(axis=0)]
        acc_idx = len(accessors)
        accessors.append(acc)
        return acc_idx

    def _emit_node(spec: GlbNodeSpec) -> int:
        nonlocal total_verts, total_tris
        node_idx = len(nodes_json)
        named_nodes.append(spec.name)
        node_entry: dict[str, Any] = {"name": spec.name}
        if any(abs(c) > 1e-6 for c in spec.translation):
            node_entry["translation"] = [float(c) for c in spec.translation]
        nodes_json.append(node_entry)

        if spec.mesh is not None and spec.mesh.positions and spec.mesh.indices:
            pos_arr = np.asarray(spec.mesh.positions, dtype=np.float32)
            nrm_arr = np.asarray(spec.mesh.normals, dtype=np.float32)
            uv_arr = np.asarray(spec.mesh.uvs, dtype=np.float32)
            col_arr = np.asarray(spec.mesh.colors, dtype=np.float32)
            uv1_list = spec.mesh.uv1s if len(spec.mesh.uv1s) == len(spec.mesh.positions) else [(0.0, 0.0)] * len(spec.mesh.positions)
            uv1_arr = np.asarray(uv1_list, dtype=np.float32)
            n_verts = int(pos_arr.shape[0])
            if not (n_verts == nrm_arr.shape[0] == uv_arr.shape[0] == col_arr.shape[0] == uv1_arr.shape[0]):
                raise ValueError(
                    f"Mesh attribute length mismatch in {out_path.name}:{spec.name}: "
                    f"pos={n_verts}, nrm={nrm_arr.shape[0]}, uv0={uv_arr.shape[0]}, col={col_arr.shape[0]}, uv1={uv1_arr.shape[0]}"
                )
            if n_verts > 65535 or max(spec.mesh.indices) >= 65535:
                idx_arr = np.asarray(spec.mesh.indices, dtype=np.uint32)
                idx_ctype = 5125
            else:
                idx_arr = np.asarray(spec.mesh.indices, dtype=np.uint16)
                idx_ctype = 5123

            total_verts += n_verts
            total_tris += int(idx_arr.shape[0]) // 3

            pos_acc = _append_accessor(pos_arr, 5126, "VEC3", 34962, include_minmax=True)
            nrm_acc = _append_accessor(nrm_arr, 5126, "VEC3", 34962)
            uv_acc = _append_accessor(uv_arr, 5126, "VEC2", 34962)
            uv1_acc = _append_accessor(uv1_arr, 5126, "VEC2", 34962)
            col_acc = _append_accessor(col_arr, 5126, "VEC4", 34962)
            idx_acc = _append_accessor(idx_arr, idx_ctype, "SCALAR", 34963)

            mesh_idx = len(meshes_json)
            meshes_json.append(
                {
                    "name": f"{spec.name}_Mesh",
                    "primitives": [
                        {
                            "attributes": {
                                "POSITION": pos_acc,
                                "NORMAL": nrm_acc,
                                "TEXCOORD_0": uv_acc,
                                "TEXCOORD_1": uv1_acc,
                                "COLOR_0": col_acc,
                            },
                            "indices": idx_acc,
                            "material": 0,
                        }
                    ],
                }
            )
            node_entry["mesh"] = mesh_idx

        if spec.children:
            child_indices = [_emit_node(ch) for ch in spec.children]
            node_entry["children"] = child_indices

        return node_idx

    root_indices = [_emit_node(rn) for rn in root_nodes]

    gltf_dict: dict[str, Any] = {
        "asset": {
            "version": "2.0",
            "generator": "FreeGuy Clean-Slate GLB Builder v2.0 (Kazuo Oga URP)",
        },
        "scene": 0,
        "scenes": [{"name": out_path.stem, "nodes": root_indices}],
        "nodes": nodes_json,
        "materials": [
            {
                "name": "KazuoOgaGouacheMat",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0.02,
                    "roughnessFactor": 0.84,
                },
                "doubleSided": False,
            }
        ],
        "textures": [{"source": 0, "sampler": 0}],
        "samplers": [
            {
                "magFilter": 9729,
                "minFilter": 9987,
                "wrapS": 10497,
                "wrapT": 10497,
            }
        ],
        "images": [{"uri": image_uri}],
        "meshes": meshes_json,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_blob)}],
    }

    json_bytes = json.dumps(gltf_dict, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    with out_path.open("wb") as f:
        # GLB Header: magic "glTF" (0x46546C67), version 2, total byte length
        f.write(struct.pack("<III", 0x46546C67, 2, total_length))
        # Chunk 0: JSON (0x4E4F534A)
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        # Chunk 1: BIN (0x004E4942)
        f.write(struct.pack("<II", len(bin_blob), 0x004E4942))
        f.write(bin_blob)

    return {
        "file": out_path.name,
        "bytes": total_length,
        "vertices": total_verts,
        "triangles": total_tris,
        "nodes": named_nodes,
    }


def _build_all_assets() -> list[tuple[str, str, list[GlbNodeSpec]]]:
    assets: list[tuple[str, str, list[GlbNodeSpec]]] = []

    # 1. CFRD Dam & Ski-Jump Spillway
    dam_mesh = MeshPart()
    dam_mesh.add_box(0.0, 22.0, 0.0, 120.0, 54.0, 38.0, "weathered_concrete")  # extends to -5.0m skirt
    dam_mesh.add_box(0.0, 50.0, 0.0, 122.0, 2.4, 9.0, "karst_limestone")  # crest roadway
    dam_mesh.add_box(0.0, 16.0, 28.0, 36.0, 24.0, 26.0, "weathered_concrete")  # ski-jump chute
    gate_children: list[GlbNodeSpec] = []
    for g in range(4):
        gm = MeshPart()
        gm.add_box(0.0, 0.0, 0.0, 6.2, 7.5, 1.4, "oxide_steel")
        gm.add_box(0.0, 3.8, -2.5, 0.8, 1.2, 5.5, "industrial_ochre")
        gate_children.append(GlbNodeSpec(name=f"RadialGateArm_{g}", translation=(-12.0 + g * 8.0, 44.0, 6.0), mesh=gm))
    assets.append(
        (
            "cfrd_dam_spillway.glb",
            "docs/na_hang_ghibli_refs/cfrd_dam_spillway",
            [GlbNodeSpec(name="CFRDDamSpillwayRoot", mesh=dam_mesh, children=gate_children)],
        )
    )

    # 2. Powerhouse & 220kV Switchyard (-4.5m foundation skirt)
    ph_mesh = MeshPart()
    ph_mesh.add_box(0.0, 5.75, 0.0, 48.0, 20.5, 22.0, "weathered_concrete")  # min_y = -4.5m
    ph_mesh.add_box(0.0, 16.5, 0.0, 50.0, 2.0, 24.0, "oxide_steel")
    gantry = MeshPart()
    gantry.add_box(-10.0, 12.0, 0.0, 1.2, 24.0, 1.2, "oxide_steel")
    gantry.add_box(10.0, 12.0, 0.0, 1.2, 24.0, 1.2, "oxide_steel")
    gantry.add_box(0.0, 23.0, 0.0, 24.0, 1.2, 1.4, "industrial_ochre")
    tbays = [
        GlbNodeSpec(
            name=f"TransformerBay_{i}",
            translation=(-14.0 + i * 14.0, 2.5, -14.0),
            mesh= (lambda m=MeshPart(): (m.add_box(0, 0, 0, 5.0, 5.0, 4.0, "oxide_steel"), m)[1])(),
        )
        for i in range(3)
    ]
    tbays.append(GlbNodeSpec(name="GantryTower", translation=(0.0, 0.0, -18.0), mesh=gantry))
    assets.append(
        (
            "powerhouse_220kv.glb",
            "docs/na_hang_ghibli_refs/powerhouse_220kv",
            [GlbNodeSpec(name="Powerhouse220kVRoot", mesh=ph_mesh, children=tbays)],
        )
    )

    # 3. Sông Gâm Highway Bridge (-4.5m pier skirts)
    br_deck = MeshPart()
    br_deck.add_box(0.0, 8.5, 0.0, 11.0, 1.4, 72.0, "weathered_concrete")
    br_deck.add_box(-5.2, 9.8, 0.0, 0.4, 1.2, 72.0, "industrial_ochre")
    br_deck.add_box(5.2, 9.8, 0.0, 0.4, 1.2, 72.0, "industrial_ochre")
    for z_pier in (-22.0, 0.0, 22.0):
        br_deck.add_box(0.0, 1.75, z_pier, 6.5, 12.5, 3.2, "karst_limestone")  # min_y = -4.5m
    arch = MeshPart()
    arch.add_box(0.0, 6.2, 0.0, 8.0, 1.6, 44.0, "weathered_concrete")
    assets.append(
        (
            "gam_river_bridge.glb",
            "docs/na_hang_ghibli_refs/gam_river_bridge",
            [
                GlbNodeSpec(
                    name="GamRiverBridgeRoot",
                    children=[
                        GlbNodeSpec(name="DeckRoadway", mesh=br_deck),
                        GlbNodeSpec(name="ArchSpan", mesh=arch),
                    ],
                )
            ],
        )
    )

    # 4. Tày Vernacular Stilt House (Nhà Sàn, -4.5m stilts)
    stilt = MeshPart()
    for sx in (-4.2, 0.0, 4.2):
        for sz in (-3.2, 0.0, 3.2):
            stilt.add_box(sx, -1.15, sz, 0.36, 6.7, 0.36, "dark_teak_timber")  # min_y = -4.5m -> +2.2m
    stilt.add_box(0.0, 2.3, 0.0, 9.6, 0.3, 7.6, "warm_bamboo")
    stilt.add_box(0.0, 3.9, 0.0, 8.8, 2.9, 6.8, "dark_teak_timber")
    stilt.add_gable_roof(0.0, 5.3, 0.0, 10.8, 2.8, 8.8, "palm_thatch")
    win_glow = MeshPart()
    win_glow.add_box(0.0, 3.9, 3.45, 2.4, 1.1, 0.12, "lantern_amber", vcol=(1.0, 0.0, 0.0, 0.92))
    stair = MeshPart()
    stair.add_box(3.2, 1.1, 4.6, 1.4, 2.4, 1.8, "warm_bamboo")
    assets.append(
        (
            "tay_stilt_house_nha_san.glb",
            "docs/na_hang_ghibli_refs/tay_vernacular_village",
            [
                GlbNodeSpec(
                    name="TayStiltHouseRoot",
                    mesh=stilt,
                    children=[
                        GlbNodeSpec(name="WindowGlowPane", mesh=win_glow),
                        GlbNodeSpec(name="StairFlight", mesh=stair),
                    ],
                )
            ],
        )
    )

    # 5. Floating Fish Raft (Nhà Bè)
    raft = MeshPart()
    raft.add_box(-2.8, -0.1, 0.0, 1.2, 0.9, 8.4, "oxide_steel")
    raft.add_box(2.8, -0.1, 0.0, 1.2, 0.9, 8.4, "oxide_steel")
    raft.add_box(0.0, 0.45, 0.0, 7.2, 0.25, 8.6, "warm_bamboo")
    raft.add_box(0.0, 1.75, -0.6, 4.6, 2.4, 5.2, "dark_teak_timber")
    raft.add_gable_roof(0.0, 2.95, -0.6, 5.6, 1.3, 6.2, "terracotta_roof")
    lantern = MeshPart()
    lantern.add_box(0.0, 1.4, 0.0, 0.14, 2.4, 0.14, "dark_teak_timber")
    lantern.add_box(0.0, 2.5, 0.25, 0.38, 0.48, 0.38, "lantern_amber", vcol=(1.0, 0.0, 0.0, 0.95))
    assets.append(
        (
            "floating_fish_raft.glb",
            "docs/na_hang_ghibli_refs/floating_village_boats",
            [
                GlbNodeSpec(
                    name="FloatingFishRaftRoot",
                    children=[
                        GlbNodeSpec(name="PontoonDeck", mesh=raft),
                        GlbNodeSpec(name="LanternPost", translation=(2.6, 0.5, 3.6), mesh=lantern),
                    ],
                )
            ],
        )
    )

    # 6. Tày Bamboo Waterwheel Cluster (Cọn Nước)
    ww_frame = MeshPart()
    ww_frame.add_box(-0.8, 0.2, 0.0, 0.4, 5.2, 2.4, "dark_teak_timber")
    ww_frame.add_box(0.8, 0.2, 0.0, 0.4, 5.2, 2.4, "dark_teak_timber")
    rotor = MeshPart()
    for spoke_i in range(8):
        ang = spoke_i * math.pi / 4.0
        cy = math.cos(ang) * 2.6
        cz = math.sin(ang) * 2.6
        rotor.add_box(0.0, cy * 0.5, cz * 0.5, 0.18, 0.18, 5.2, "warm_bamboo")
        rotor.add_box(0.0, cy, cz, 0.9, 0.28, 0.28, "warm_bamboo")
    assets.append(
        (
            "tay_waterwheel_cluster.glb",
            "docs/na_hang_ghibli_refs/tay_dao_cultural_props",
            [
                GlbNodeSpec(
                    name="TayWaterwheelRoot",
                    mesh=ww_frame,
                    children=[GlbNodeSpec(name="WaterwheelRotor", translation=(0.0, 2.8, 0.0), mesh=rotor)],
                )
            ],
        )
    )

    # 7. Cultural Craft Pavilion (Rượu Men Lá & Shan Tuyết Tea, -4.5m skirt)
    pav = MeshPart()
    for sx in (-3.0, 3.0):
        for sz in (-2.5, 2.5):
            pav.add_box(sx, -0.75, sz, 0.34, 7.5, 0.34, "dark_teak_timber")  # min_y = -4.5m -> +3.0m
    pav.add_box(0.0, 0.15, 0.0, 6.8, 0.3, 5.8, "weathered_concrete")
    pav.add_gable_roof(0.0, 3.0, 0.0, 7.8, 1.9, 6.8, "terracotta_roof")
    still = MeshPart()
    still.add_cylinder_y(0.0, 0.3, 1.9, 0.0, 0.65, 0.42, 10, "industrial_ochre")
    roaster = MeshPart()
    roaster.add_cylinder_y(0.0, 0.3, 1.1, 0.0, 0.8, 0.9, 10, "oxide_steel")
    assets.append(
        (
            "cultural_craft_pavilion.glb",
            "docs/na_hang_ghibli_refs/ruou_men_la_distillery",
            [
                GlbNodeSpec(
                    name="CulturalCraftPavilionRoot",
                    mesh=pav,
                    children=[
                        GlbNodeSpec(name="DistilleryStill", translation=(-1.4, 0.0, 0.0), mesh=still),
                        GlbNodeSpec(name="TeaRoaster", translation=(1.5, 0.0, 0.0), mesh=roaster),
                    ],
                )
            ],
        )
    )

    # 8. Foliage Broadleaf Canopy (baked spherized gouache normals + COLOR_0)
    trunk = MeshPart()
    trunk.add_cylinder_y(0.0, -0.6, 4.2, 0.0, 0.42, 0.24, 8, "dark_teak_timber", vcol=(0.55, 0.0, 0.0, 0.0))
    crown = MeshPart()
    crown.add_crown_ellipsoid(0.0, 5.4, 0.0, 2.9, 2.4, 2.8, 7, 10, "spring_meadow", 0.15)
    crown.add_crown_ellipsoid(-1.3, 4.6, 0.8, 1.9, 1.7, 1.9, 6, 8, "deep_viridian", 0.48)
    crown.add_crown_ellipsoid(1.2, 6.1, -0.5, 2.0, 1.8, 2.0, 6, 8, "golden_chartreuse", 0.77)
    assets.append(
        (
            "foliage_broadleaf_canopy.glb",
            "docs/na_hang_ghibli_refs/_area_vibe",
            [
                GlbNodeSpec(
                    name="FoliageBroadleafRoot",
                    children=[
                        GlbNodeSpec(name="Trunk", mesh=trunk),
                        GlbNodeSpec(name="CanopyCrown", mesh=crown),
                    ],
                )
            ],
        )
    )

    # 9. Foliage Bamboo & Ancient Shan Tuyết Tea
    culms = MeshPart()
    for bx, bz, h_top in ((-0.35, -0.2, 6.2), (0.32, -0.15, 6.8), (0.0, 0.35, 5.8)):
        culms.add_curved_tube(
            pts=[(bx, -0.4, bz), (bx, 0.0, bz), (bx, h_top * 0.5, bz), (bx, h_top, bz)],
            radii=[0.11, 0.105, 0.085, 0.06],
            sides=6,
            swatch="warm_bamboo",
            wind_phase=0.30,
            flutter_start=0.0,
            flutter_end=0.35,
            ao_start=0.55,
            ao_end=0.90,
            sss_val=0.18,
            cap_end=True,
        )
    leaves = MeshPart()
    leaves.add_crown_ellipsoid(0.0, 5.8, 0.0, 1.8, 1.6, 1.8, 6, 8, "backlit_foliage", 0.33)
    assets.append(
        (
            "foliage_bamboo_shan_tea.glb",
            "docs/na_hang_ghibli_refs/shan_tuyet_tea_and_bees",
            [
                GlbNodeSpec(
                    name="FoliageBambooRoot",
                    children=[
                        GlbNodeSpec(name="BambooCulms", mesh=culms),
                        GlbNodeSpec(name="LeafClusters", mesh=leaves),
                    ],
                )
            ],
        )
    )

    # 10. Karst Limestone Outcrop / Boulder (-2.0m embed skirt)
    boulder = MeshPart()
    boulder.add_cylinder_y(0.0, -2.0, 2.8, 0.0, 2.4, 1.3, 7, "karst_limestone")
    boulder.add_crown_ellipsoid(0.0, 2.7, 0.0, 1.4, 0.65, 1.3, 4, 7, "spring_meadow", 0.0, sss_scale=0.0, flutter_min=0.0, flutter_max=0.0)
    assets.append(
        (
            "karst_limestone_boulder.glb",
            "docs/na_hang_ghibli_refs/_roi_target",
            [GlbNodeSpec(name="BoulderBody", mesh=boulder)],
        )
    )

    # 11. Vehicle: Wooden Long-Tail Motorboat (+Z forward)
    hull = MeshPart()
    hull.add_box(0.0, 0.15, 0.0, 1.8, 0.7, 7.2, "dark_teak_timber")
    hull.add_box(0.0, 0.35, 4.1, 1.0, 0.55, 1.4, "dark_teak_timber")  # bow
    canopy = MeshPart()
    canopy.add_gable_roof(0.0, 1.55, -0.3, 1.9, 0.45, 4.2, "tay_indigo_cloth")
    prop = MeshPart()
    prop.add_box(0.0, 0.0, -1.2, 0.12, 0.12, 2.4, "oxide_steel")
    assets.append(
        (
            "vehicle_wooden_motorboat.glb",
            "docs/na_hang_ghibli_refs/floating_village_boats",
            [
                GlbNodeSpec(
                    name="WoodenMotorboatRoot",
                    mesh=hull,
                    children=[
                        GlbNodeSpec(name="Canopy", mesh=canopy),
                        GlbNodeSpec(name="PropellerShaft", translation=(0.0, 0.1, -3.6), mesh=prop),
                    ],
                )
            ],
        )
    )

    # 12–15 + M3 Extensions: Villager, Modular Headgear/Props, 7 Articulated Fauna, Scooter & Wake-Free Watercraft
    assets.extend(
        build_m3_assets(
            MeshPart=MeshPart,
            GlbNodeSpec=GlbNodeSpec,
            SWATCH_UV_LOOKUP=SWATCH_UV_LOOKUP,
            SWATCH_UV_HALF_EXTENT=SWATCH_UV_HALF_EXTENT,
            TILE_UV_RECTS=TILE_UV_RECTS,
            SIGNBOARD_UV_RECTS=SIGNBOARD_UV_RECTS,
        )
    )

    assets.extend(_build_shared_ghibli_detail_assets())
    assets.extend(
        build_m2_hero_assets(
            MeshPart=MeshPart,
            GlbNodeSpec=GlbNodeSpec,
            TILE_UV_RECTS=TILE_UV_RECTS,
            SIGNBOARD_UV_RECTS=SIGNBOARD_UV_RECTS,
        )
    )
    return assets


def _build_shared_ghibli_detail_assets() -> list[tuple[str, str, list[GlbNodeSpec]]]:
    """Sculpt 8 Studio Ghibli cross-engine shared .glb botanical & countryside kit assets (Ref 1..Ref 9)."""
    detail_ref = "docs/na_hang_ghibli_refs/ghibli_detail_targets"
    assets: list[tuple[str, str, list[GlbNodeSpec]]] = []

    # 16. ghibli_daylily_clump.glb (Ref 2 Totoro: arching strap-leaf rosette + 5 slender scapes + 6-petal orange-gold trumpets, ~420-680 tris)
    daylily_leaves = MeshPart()
    leaf_swatches = ("emerald_rice_blade", "spring_meadow", "golden_chartreuse")
    for idx in range(18):
        ang = (2.0 * math.pi * idx) / 18.0 + 0.14 * math.sin(idx * 1.9)
        ca, sa = math.cos(ang), math.sin(ang)
        side = (-sa, 0.0, ca)
        span = 0.44 + 0.22 * ((idx * 7) % 5) / 4.0
        peak_h = 0.28 + 0.16 * ((idx * 3) % 4) / 3.0
        droop_y = 0.08 + 0.10 * ((idx + 2) % 3) / 2.0
        phase = ((idx * 0.173) % 1.0)
        daylily_leaves.add_cambered_blade(
            spine_pts=[
                (ca * 0.04, -0.05, sa * 0.04),
                (ca * span * 0.36, peak_h * 0.78, sa * span * 0.36),
                (ca * span * 0.72, peak_h, sa * span * 0.72),
                (ca * span, droop_y, sa * span),
            ],
            half_widths=[0.022, 0.028, 0.020, 0.004],
            side_dir=side,
            swatch=leaf_swatches[idx % 3],
            wind_phase=phase,
            flutter_start=0.0,
            flutter_end=0.82,
            ao_start=0.45,
            ao_end=0.96,
            up_normal_blend=0.62,
            craft_mat_id=0.75,
        )

    daylily_blooms = MeshPart()
    scape_specs = [
        (0.0, 0.0, 0.08, 0.96, 0.12),
        (-0.18, 0.10, -0.06, 0.86, 0.34),
        (0.19, -0.08, 0.12, 0.82, 0.56),
        (-0.10, -0.17, -0.14, 0.76, 0.74),
        (0.14, 0.16, 0.15, 0.71, 0.91),
    ]
    for s_idx, (bx, bz, lean_x, top_y, phase) in enumerate(scape_specs):
        lean_z = 0.14 if s_idx % 2 == 0 else -0.11
        tx = bx + lean_x
        tz = bz + lean_z
        daylily_blooms.add_curved_tube(
            pts=[
                (bx * 0.4, -0.05, bz * 0.4),
                (bx * 0.75 + lean_x * 0.25, top_y * 0.36, bz * 0.75 + lean_z * 0.25),
                (bx + lean_x * 0.68, top_y * 0.72, bz + lean_z * 0.68),
                (tx, top_y, tz),
            ],
            radii=[0.014, 0.011, 0.009, 0.007],
            sides=5,
            swatch="emerald_rice_blade",
            wind_phase=phase,
            flutter_start=0.0,
            flutter_end=0.86,
            ao_start=0.48,
            ao_end=0.92,
            craft_mat_id=0.75,
        )
        # 6-petal curved trumpet orange-gold daylily corolla + golden throat stamen core
        bloom_crown = (tx, top_y + 0.02, tz)
        for p_i in range(6):
            p_ang = (2.0 * math.pi * p_i) / 6.0 + s_idx * 0.35
            pca, psa = math.cos(p_ang), math.sin(p_ang)
            pside = (-psa, 0.0, pca)
            sw = "daylily_orange" if p_i % 2 == 0 else "sunflower_gold"
            daylily_blooms.add_cambered_blade(
                spine_pts=[
                    (tx + pca * 0.010, top_y - 0.005, tz + psa * 0.010),
                    (tx + pca * 0.052, top_y + 0.048, tz + psa * 0.052),
                    (tx + pca * 0.095, top_y + 0.032, tz + psa * 0.095),
                ],
                half_widths=[0.012, 0.026, 0.006],
                side_dir=pside,
                swatch=sw,
                wind_phase=phase,
                flutter_start=0.84,
                flutter_end=0.98,
                ao_start=0.78,
                ao_end=1.0,
                up_normal_blend=0.55,
                crown_center=bloom_crown,
                craft_mat_id=0.75,
            )
        daylily_blooms.add_crown_ellipsoid(
            tx, top_y + 0.028, tz, 0.022, 0.024, 0.022, 2, 3, "sunflower_gold", phase, sss_scale=0.35, flutter_min=0.86, flutter_max=0.96, craft_mat_id=0.75
        )
        if s_idx < 3:
            # Unopened tapered golden-orange daylily bud on side pedicel
            bud_x = tx + (0.055 if s_idx % 2 == 0 else -0.055)
            bud_y = top_y - 0.065
            bud_z = tz + 0.04
            daylily_blooms.add_crown_ellipsoid(
                bud_x, bud_y, bud_z, 0.016, 0.042, 0.016, 2, 4, "daylily_orange", phase, sss_scale=0.35, flutter_min=0.78, flutter_max=0.90, craft_mat_id=0.75
            )

    assets.append(
        (
            "ghibli_daylily_clump.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="DaylilyClumpRoot",
                    children=[
                        GlbNodeSpec(name="StrapLeafRosette", mesh=daylily_leaves),
                        GlbNodeSpec(name="FlowerScapesAndBlooms", mesh=daylily_blooms),
                    ],
                )
            ],
        )
    )

    # 17. ghibli_sunflower_cluster.glb (Ref 3 Summer Clouds: 4 tall ribbed stalks 1.3m-1.85m + heart leaves + golden heads w/ umber centers, ~520-800 tris)
    sf_stalks = MeshPart()
    sf_heads = MeshPart()
    sunflower_specs = [
        (0.0, 0.0, 1.84, 0.06, 0.10, 0.14),
        (-0.28, 0.14, 1.66, -0.05, 0.12, 0.39),
        (0.26, 0.10, 1.50, 0.08, 0.09, 0.64),
        (-0.08, -0.24, 1.34, -0.03, 0.11, 0.87),
    ]
    for idx, (sx, sz, sh, dx, dz, phase) in enumerate(sunflower_specs):
        top_x = sx + dx
        top_z = sz + dz
        sf_stalks.add_curved_tube(
            pts=[
                (sx, -0.10, sz),
                (sx + dx * 0.25, sh * 0.35, sz + dz * 0.25),
                (sx + dx * 0.65, sh * 0.72, sz + dz * 0.65),
                (top_x, sh, top_z),
            ],
            radii=[0.028, 0.024, 0.019, 0.015],
            sides=6,
            swatch="emerald_rice_blade",
            wind_phase=phase,
            flutter_start=0.0,
            flutter_end=0.78,
            ao_start=0.46,
            ao_end=0.90,
            rib_amp=0.08,
            craft_mat_id=0.75,
        )
        # 3 broad curved cordate (heart-shaped) leaves alternating along each stalk
        for l_i in range(3):
            ly = sh * (0.26 + 0.23 * l_i)
            lx = sx + dx * (0.25 + 0.22 * l_i)
            lz = sz + dz * (0.25 + 0.22 * l_i)
            l_ang = idx * 1.4 + l_i * 2.15
            lca, lsa = math.cos(l_ang), math.sin(l_ang)
            lside = (-lsa, 0.0, lca)
            l_len = 0.35 - 0.04 * l_i
            sf_stalks.add_cambered_blade(
                spine_pts=[
                    (lx + lca * 0.018, ly, lz + lsa * 0.018),
                    (lx + lca * l_len * 0.42, ly + 0.058, lz + lsa * l_len * 0.42),
                    (lx + lca * l_len * 0.78, ly + 0.022, lz + lsa * l_len * 0.78),
                    (lx + lca * l_len, ly - 0.055, lz + lsa * l_len),
                ],
                half_widths=[0.032, 0.132, 0.092, 0.010],
                side_dir=lside,
                swatch="spring_meadow" if l_i % 2 == 0 else "emerald_rice_blade",
                wind_phase=phase,
                flutter_start=0.32,
                flutter_end=0.86,
                ao_start=0.55,
                ao_end=0.95,
                up_normal_blend=0.55,
                craft_mat_id=0.75,
            )

        # Tilted sunflower head facing toward +Z/+Y summer sun (pitch ~36 deg)
        tilt_yaw = (idx - 1.5) * 0.24
        fx = math.sin(tilt_yaw) * 0.80
        fy = 0.60
        fz = math.cos(tilt_yaw) * 0.80
        fl = math.sqrt(fx * fx + fy * fy + fz * fz)
        fx, fy, fz = fx / fl, fy / fl, fz / fl
        # Orthonormal frame (rx_v, ux_v, f_v) on the tilted flower disk plane
        rx_v = (math.cos(tilt_yaw), 0.0, -math.sin(tilt_yaw))
        ux_v = (
            fy * rx_v[2] - fz * rx_v[1],
            fz * rx_v[0] - fx * rx_v[2],
            fx * rx_v[1] - fy * rx_v[0],
        )
        head_r = 0.165 - 0.012 * idx
        head_c = (top_x + fx * 0.022, sh + fy * 0.022, top_z + fz * 0.022)

        # Green involucre calyx cup behind head
        sf_heads.add_curved_tube(
            pts=[
                (top_x - fx * 0.025, sh - fy * 0.025, top_z - fz * 0.025),
                (top_x, sh, top_z),
                (head_c[0], head_c[1], head_c[2]),
            ],
            radii=[0.022, head_r * 0.42, head_r * 0.56],
            sides=7,
            swatch="deep_viridian",
            wind_phase=phase,
            flutter_start=0.76,
            flutter_end=0.84,
            ao_start=0.52,
            ao_end=0.84,
            craft_mat_id=0.75,
        )
        # Convex dark roasted-umber seed center
        sf_heads.add_crown_ellipsoid(
            head_c[0] + fx * 0.014,
            head_c[1] + fy * 0.014,
            head_c[2] + fz * 0.014,
            head_r * 0.52,
            head_r * 0.46,
            head_r * 0.52,
            2,
            7,
            "sunflower_umber",
            phase,
            sss_scale=0.0,
            crown_center=head_c,
            flutter_min=0.82,
            flutter_max=0.90,
            craft_mat_id=0.75,
        )
        # 12 golden ray petals radiating around tilted disk rim
        for p_i in range(12):
            pa = (2.0 * math.pi * p_i) / 12.0
            pca, psa = math.cos(pa), math.sin(pa)
            dir_p = (
                pca * rx_v[0] + psa * ux_v[0],
                pca * rx_v[1] + psa * ux_v[1],
                pca * rx_v[2] + psa * ux_v[2],
            )
            tan_p = (
                -psa * rx_v[0] + pca * ux_v[0],
                -psa * rx_v[1] + pca * ux_v[1],
                -psa * rx_v[2] + pca * ux_v[2],
            )
            r0 = head_r * 0.46
            r1 = head_r * 0.82
            r2 = head_r * 1.18
            sf_heads.add_cambered_blade(
                spine_pts=[
                    (head_c[0] + dir_p[0] * r0, head_c[1] + dir_p[1] * r0, head_c[2] + dir_p[2] * r0),
                    (
                        head_c[0] + dir_p[0] * r1 + fx * 0.016,
                        head_c[1] + dir_p[1] * r1 + fy * 0.016,
                        head_c[2] + dir_p[2] * r1 + fz * 0.016,
                    ),
                    (
                        head_c[0] + dir_p[0] * r2 - fx * 0.010,
                        head_c[1] + dir_p[1] * r2 - fy * 0.010,
                        head_c[2] + dir_p[2] * r2 - fz * 0.010,
                    ),
                ],
                half_widths=[0.018, 0.026, 0.005],
                side_dir=tan_p,
                swatch="sunflower_gold" if p_i % 3 != 0 else "lantern_amber",
                wind_phase=phase,
                flutter_start=0.84,
                flutter_end=0.99,
                ao_start=0.82,
                ao_end=1.0,
                up_normal_blend=0.42,
                crown_center=head_c,
                craft_mat_id=0.75,
            )

    assets.append(
        (
            "ghibli_sunflower_cluster.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="SunflowerClusterRoot",
                    children=[
                        GlbNodeSpec(name="SunflowerStalksAndLeaves", mesh=sf_stalks),
                        GlbNodeSpec(name="SunflowerHeads", mesh=sf_heads),
                    ],
                )
            ],
        )
    )

    # 18. ghibli_poppy_cosmos_tapestry.glb (Ref 6 Howl & Ref 7 Kiki: 1.8m multi-species alpine wildflower patch, ~650-950 tris)
    tap_grass = MeshPart()
    for g_i in range(16):
        ga = (2.0 * math.pi * g_i) / 16.0 + 0.25
        gr = 0.18 + 0.66 * ((g_i * 5) % 8) / 7.0
        gx, gz = math.cos(ga) * gr, math.sin(ga) * gr
        b_ang = ga + 0.5 * math.sin(g_i * 2.3)
        bca, bsa = math.cos(b_ang), math.sin(b_ang)
        gh = 0.26 + 0.16 * (g_i % 3) / 2.0
        tap_grass.add_cambered_blade(
            spine_pts=[
                (gx, -0.04, gz),
                (gx + bca * 0.08, gh * 0.65, gz + bsa * 0.08),
                (gx + bca * 0.18, gh, gz + bsa * 0.18),
            ],
            half_widths=[0.018, 0.014, 0.003],
            side_dir=(-bsa, 0.0, bca),
            swatch="emerald_rice_blade" if g_i % 2 == 0 else "spring_meadow",
            wind_phase=(g_i * 0.13) % 1.0,
            flutter_start=0.0,
            flutter_end=0.80,
            ao_start=0.45,
            ao_end=0.94,
            up_normal_blend=0.68,
            craft_mat_id=0.75,
        )

    tap_flowers = MeshPart()

    def _add_cupped_blossom(
        fx: float,
        fz: float,
        stem_h: float,
        n_petals: int,
        petal_len: float,
        petal_w: float,
        cup_up: float,
        petal_swatch: str,
        center_swatch: str,
        phase: float,
    ) -> None:
        lean_x = 0.05 * math.cos(phase * 6.28)
        lean_z = 0.05 * math.sin(phase * 6.28)
        tx, tz = fx + lean_x, fz + lean_z
        tap_flowers.add_curved_tube(
            pts=[(fx, -0.04, fz), (tx, stem_h, tz)],
            radii=[0.008, 0.005],
            sides=3,
            swatch="emerald_rice_blade",
            wind_phase=phase,
            flutter_start=0.0,
            flutter_end=0.85,
            craft_mat_id=0.75,
        )
        cc = (tx, stem_h + 0.01, tz)
        for p_i in range(n_petals):
            pa = (2.0 * math.pi * p_i) / n_petals + phase * 3.1
            pca, psa = math.cos(pa), math.sin(pa)
            tap_flowers.add_cambered_blade(
                spine_pts=[
                    (tx + pca * 0.006, stem_h, tz + psa * 0.006),
                    (tx + pca * petal_len * 0.58, stem_h + cup_up * 0.55, tz + psa * petal_len * 0.58),
                    (tx + pca * petal_len, stem_h + cup_up, tz + psa * petal_len),
                ],
                half_widths=[petal_w * 0.45, petal_w, petal_w * 0.35],
                side_dir=(-psa, 0.0, pca),
                swatch=petal_swatch,
                wind_phase=phase,
                flutter_start=0.84,
                flutter_end=0.98,
                ao_start=0.80,
                ao_end=1.0,
                up_normal_blend=0.58,
                crown_center=cc,
                craft_mat_id=0.75,
            )
        tap_flowers.add_crown_ellipsoid(
            tx, stem_h + 0.012, tz, 0.016, 0.012, 0.016, 1, 3, center_swatch, phase, sss_scale=0.35, flutter_min=0.85, flutter_max=0.94, craft_mat_id=0.75
        )

    # 7 Cupped Scarlet-Vermilion Poppies (Ref 6 Howl & Ref 7 Kiki)
    poppy_coords = [
        (-0.52, 0.34, 0.46),
        (0.48, 0.38, 0.49),
        (-0.14, 0.62, 0.44),
        (0.68, -0.18, 0.42),
        (-0.66, -0.26, 0.45),
        (0.12, -0.56, 0.47),
        (0.04, 0.08, 0.51),
    ]
    for idx, (px, pz, ph) in enumerate(poppy_coords):
        _add_cupped_blossom(px, pz, ph, 4, 0.112, 0.058, 0.048, "poppy_scarlet", "sunflower_umber", (idx * 0.14) % 1.0)

    # 5 Coral-Rose Cosmos (Ref 1, 6, 7)
    cosmos_coords = [
        (-0.34, -0.12, 0.54),
        (0.34, 0.14, 0.56),
        (-0.42, 0.58, 0.50),
        (0.54, -0.52, 0.52),
        (-0.18, -0.68, 0.48),
    ]
    for idx, (cx, cz, ch) in enumerate(cosmos_coords):
        _add_cupped_blossom(cx, cz, ch, 6, 0.104, 0.035, 0.024, "cosmos_coral_pink", "sunflower_gold", (0.21 + idx * 0.17) % 1.0)

    # 4 Tall Violet-Lavender Lupine Spires (Ref 5 & Ref 6)
    lupine_coords = [(-0.28, -0.42, 0.72), (0.26, -0.28, 0.76), (-0.62, 0.06, 0.66), (0.58, 0.24, 0.69)]
    for idx, (lx, lz, lh) in enumerate(lupine_coords):
        ph_l = (0.33 + idx * 0.19) % 1.0
        tap_flowers.add_curved_tube(
            pts=[(lx, -0.04, lz), (lx, lh * 0.46, lz)],
            radii=[0.012, 0.008],
            sides=3,
            swatch="deep_viridian",
            wind_phase=ph_l,
            flutter_start=0.0,
            flutter_end=0.60,
            craft_mat_id=0.75,
        )
        tap_flowers.add_curved_tube(
            pts=[
                (lx, lh * 0.42, lz),
                (lx + 0.008, lh * 0.60, lz),
                (lx + 0.014, lh * 0.78, lz),
                (lx + 0.018, lh, lz),
            ],
            radii=[0.058, 0.046, 0.032, 0.010],
            sides=5,
            swatch="lupine_lavender",
            wind_phase=ph_l,
            flutter_start=0.62,
            flutter_end=0.98,
            ao_start=0.72,
            ao_end=1.0,
            rib_amp=0.18,
            sss_val=0.45,
            craft_mat_id=0.75,
        )

    # 4 Golden Buttercups (Ref 4 & Ref 6)
    buttercup_coords = [(0.18, 0.44, 0.36), (-0.48, -0.52, 0.34), (0.74, 0.04, 0.35), (-0.06, -0.26, 0.38)]
    for idx, (bx, bz, bh) in enumerate(buttercup_coords):
        _add_cupped_blossom(bx, bz, bh, 4, 0.078, 0.040, 0.028, "sunflower_gold", "daylily_orange", (0.47 + idx * 0.21) % 1.0)

    # 3 Lacy White Cow-Parsley Umbels (Ref 1, 2, 6, 7)
    umbel_coords = [(-0.22, 0.24, 0.60), (0.40, -0.10, 0.63), (0.02, 0.74, 0.57)]
    for idx, (ux_p, uz_p, uh) in enumerate(umbel_coords):
        ph_u = (0.11 + idx * 0.29) % 1.0
        tap_flowers.add_curved_tube(
            pts=[(ux_p, -0.04, uz_p), (ux_p, uh, uz_p)],
            radii=[0.009, 0.005],
            sides=3,
            swatch="spring_meadow",
            wind_phase=ph_u,
            flutter_start=0.0,
            flutter_end=0.86,
            craft_mat_id=0.75,
        )
        for u_i in range(3):
            ua = (2.0 * math.pi * u_i) / 3.0 + idx * 0.5
            uca, usa = math.cos(ua), math.sin(ua)
            tap_flowers.add_cambered_blade(
                spine_pts=[
                    (ux_p, uh, uz_p),
                    (ux_p + uca * 0.075, uh + 0.032, uz_p + usa * 0.075),
                    (ux_p + uca * 0.142, uh + 0.020, uz_p + usa * 0.142),
                ],
                half_widths=[0.036, 0.068, 0.028],
                side_dir=(-usa, 0.0, uca),
                swatch="blossom_ivory",
                wind_phase=ph_u,
                flutter_start=0.86,
                flutter_end=0.99,
                ao_start=0.86,
                ao_end=1.0,
                up_normal_blend=0.72,
                craft_mat_id=0.75,
            )

    assets.append(
        (
            "ghibli_poppy_cosmos_tapestry.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="PoppyCosmosTapestryRoot",
                    children=[
                        GlbNodeSpec(name="MeadowFoliageBase", mesh=tap_grass),
                        GlbNodeSpec(name="WildflowerCorollas", mesh=tap_flowers),
                    ],
                )
            ],
        )
    )

    # 19. ghibli_weeping_willow.glb (Ref 5 Village Creek: gnarled trunk + -2.5m roots + 18 cascading chartreuse frond curtains, ~950-1400 tris)
    willow_trunk = MeshPart()
    willow_trunk.add_curved_tube(
        pts=[
            (0.0, -2.50, 0.0),
            (0.02, -0.45, -0.02),
            (0.08, 0.65, 0.04),
            (0.22, 2.15, 0.10),
            (0.14, 3.55, -0.04),
            (0.04, 4.75, 0.02),
        ],
        radii=[0.58, 0.48, 0.39, 0.32, 0.26, 0.19],
        sides=8,
        swatch="weathered_pole_bark",
        flutter_start=0.0,
        flutter_end=0.0,
        ao_start=0.42,
        ao_end=0.78,
        rib_amp=0.07,
    )
    # 4 Flared root buttresses anchored down to y = -2.5m
    for r_i in range(4):
        ra = (2.0 * math.pi * r_i) / 4.0 + 0.38
        rca, rsa = math.cos(ra), math.sin(ra)
        willow_trunk.add_curved_tube(
            pts=[
                (rca * 0.92, -2.50, rsa * 0.92),
                (rca * 0.56, -0.35, rsa * 0.56),
                (rca * 0.24, 0.85, rsa * 0.24),
            ],
            radii=[0.24, 0.18, 0.10],
            sides=5,
            swatch="dark_teak_timber",
            flutter_start=0.0,
            flutter_end=0.0,
            ao_start=0.40,
            ao_end=0.68,
        )
    # 5 Arching upper scaffold boughs
    for b_i in range(5):
        ba = (2.0 * math.pi * b_i) / 5.0 + 0.22
        bca, bsa = math.cos(ba), math.sin(ba)
        willow_trunk.add_curved_tube(
            pts=[
                (0.10, 3.85, 0.0),
                (bca * 0.95, 5.15, bsa * 0.95),
                (bca * 1.95, 6.25, bsa * 1.95),
                (bca * 2.65, 5.85, bsa * 2.65),
            ],
            radii=[0.16, 0.12, 0.08, 0.04],
            sides=5,
            swatch="weathered_pole_bark",
            wind_phase=(b_i * 0.2) % 1.0,
            flutter_start=0.0,
            flutter_end=0.18,
            ao_start=0.52,
            ao_end=0.80,
        )

    willow_crown = MeshPart()
    willow_center = (0.0, 5.9, 0.0)
    dome_puffs = [
        (0.0, 6.75, 0.0, 2.75, 1.85, 2.65, "willow_chartreuse", 0.12),
        (-1.55, 6.05, 0.95, 2.05, 1.55, 1.95, "golden_chartreuse", 0.29),
        (1.62, 6.15, 0.82, 2.00, 1.50, 1.95, "willow_chartreuse", 0.46),
        (-1.15, 6.10, -1.45, 1.95, 1.48, 1.90, "spring_meadow", 0.63),
        (1.25, 6.20, -1.35, 2.00, 1.52, 1.92, "backlit_foliage", 0.79),
        (0.15, 7.35, 0.10, 2.15, 1.35, 2.10, "backlit_foliage", 0.93),
    ]
    for px, py, pz, rx, ry, rz, sw, ph in dome_puffs:
        willow_crown.add_crown_ellipsoid(
            px, py, pz, rx, ry, rz, 5, 8, sw, ph, sss_scale=0.0, crown_center=willow_center, flutter_min=0.22, flutter_max=0.62
        )

    # 18 Cascading golden-chartreuse weeping willow frond curtains with high pendulum COLOR_0.a sway weight
    curtain_swatches = ("willow_chartreuse", "backlit_foliage", "golden_chartreuse", "spring_meadow")
    for c_i in range(18):
        ca_ang = (2.0 * math.pi * c_i) / 18.0 + 0.08 * math.sin(c_i * 2.1)
        cca, csa = math.cos(ca_ang), math.sin(ca_ang)
        tan_side = (-csa, 0.0, cca)
        r_attach = 2.48 + 0.52 * ((c_i * 5) % 4) / 3.0
        y_top = 6.75 + 0.48 * ((c_i * 3) % 3) / 2.0
        y_tip = 1.15 + 0.85 * ((c_i * 7) % 5) / 4.0
        ph_c = (c_i * 0.137) % 1.0
        sw_c = curtain_swatches[c_i % 4]
        willow_crown.add_cambered_blade(
            spine_pts=[
                (cca * (r_attach * 0.82), y_top, csa * (r_attach * 0.82)),
                (cca * (r_attach * 1.02), y_top - (y_top - y_tip) * 0.25, csa * (r_attach * 1.02)),
                (cca * (r_attach * 1.08), y_top - (y_top - y_tip) * 0.55, csa * (r_attach * 1.08)),
                (cca * (r_attach * 1.09), y_top - (y_top - y_tip) * 0.80, csa * (r_attach * 1.09)),
                (cca * (r_attach * 1.04), y_tip, csa * (r_attach * 1.04)),
            ],
            half_widths=[0.26, 0.34, 0.28, 0.17, 0.03],
            side_dir=tan_side,
            swatch=sw_c,
            wind_phase=ph_c,
            flutter_start=0.28,
            flutter_end=1.0,
            ao_start=0.58,
            ao_end=0.98,
            thickness=0.018,
            crown_center=willow_center,
        )
        # Secondary inner staggered frond ribbon for lush layered curtain silhouette
        r_in = r_attach * 0.72
        willow_crown.add_cambered_blade(
            spine_pts=[
                (cca * r_in, y_top - 0.30, csa * r_in),
                (cca * (r_in * 1.06), 0.5 * (y_top + y_tip), csa * (r_in * 1.06)),
                (cca * (r_in * 1.03), y_tip + 0.38, csa * (r_in * 1.03)),
            ],
            half_widths=[0.20, 0.24, 0.04],
            side_dir=tan_side,
            swatch="golden_chartreuse" if c_i % 2 == 0 else "willow_chartreuse",
            wind_phase=(ph_c + 0.37) % 1.0,
            flutter_start=0.32,
            flutter_end=0.98,
            ao_start=0.46,
            ao_end=0.92,
            thickness=0.014,
            crown_center=willow_center,
        )

    assets.append(
        (
            "ghibli_weeping_willow.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="WeepingWillowRoot",
                    children=[
                        GlbNodeSpec(name="GnarledTrunkAndRoots", mesh=willow_trunk),
                        GlbNodeSpec(name="WillowCrownAndCurtains", mesh=willow_crown),
                    ],
                )
            ],
        )
    )

    # 20. ghibli_slender_cypress.glb (Replaced in-place with Authentic Vietnamese Cây Cau — Areca catechu Betel-Nut Palm, 9.68m tall + -2.0m skirt, ~786 tris)
    assets.append(
        (
            "ghibli_slender_cypress.glb",
            detail_ref,
            _build_areca_betel_palm_nodes(
                root_name="SlenderCypressRoot",
                trunk_node_name="TrunkSkirt",
                crown_node_name="ArecaCrownshaftAndFronds",
                fruit_node_name="BetelNutClusters",
            ),
        )
    )

    # 21. ghibli_rice_seedling_row.glb (Ref 4 Totoro Rice Paddies: row of 8 multi-blade emerald mạ non clumps 0.38m tall, ~360-520 tris)
    rice_mesh = MeshPart()
    for clump_i in range(8):
        cx = -1.26 + clump_i * 0.36 + 0.018 * math.sin(clump_i * 2.7)
        cz = 0.022 * math.cos(clump_i * 1.9)
        ph_r = (clump_i * 0.163) % 1.0
        for b_i in range(5):
            ba = (2.0 * math.pi * b_i) / 5.0 + clump_i * 0.42
            bca, bsa = math.cos(ba), math.sin(ba)
            bh = 0.35 + 0.05 * ((clump_i + b_i) % 3) / 2.0
            spread = 0.11 + 0.04 * (b_i % 2)
            rice_mesh.add_cambered_blade(
                spine_pts=[
                    (cx + bca * 0.012, -0.09, cz + bsa * 0.012),
                    (cx + bca * spread * 0.32, bh * 0.45, cz + bsa * spread * 0.32),
                    (cx + bca * spread * 0.72, bh * 0.88, cz + bsa * spread * 0.72),
                    (cx + bca * spread, bh, cz + bsa * spread),
                ],
                half_widths=[0.014, 0.017, 0.012, 0.002],
                side_dir=(-bsa, 0.0, bca),
                swatch="emerald_rice_blade" if (b_i + clump_i) % 3 != 0 else "spring_meadow",
                wind_phase=ph_r,
                flutter_start=0.0,
                flutter_end=0.95,
                ao_start=0.52,
                ao_end=0.98,
                up_normal_blend=0.76,
                craft_mat_id=0.75,
            )
        # Central tender sunlit chartreuse mạ non shoot (~0.38m tall)
        rice_mesh.add_cambered_blade(
            spine_pts=[
                (cx, -0.08, cz),
                (cx + 0.015, 0.22, cz + 0.010),
                (cx + 0.032, 0.385, cz + 0.018),
            ],
            half_widths=[0.012, 0.014, 0.002],
            side_dir=(0.0, 0.0, 1.0),
            swatch="golden_chartreuse",
            wind_phase=ph_r,
            flutter_start=0.0,
            flutter_end=0.98,
            ao_start=0.62,
            ao_end=1.0,
            up_normal_blend=0.80,
            craft_mat_id=0.75,
        )

    assets.append(
        (
            "ghibli_rice_seedling_row.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="RiceSeedlingRowRoot",
                    children=[GlbNodeSpec(name="SeedlingClumps", mesh=rice_mesh)],
                )
            ],
        )
    )

    # 22. ghibli_countryside_utility_pole.glb (Ref 5 Village: 7.8m dark-teak pole, -2.5m embed, dual cross-arms, 6 white ceramic insulators, WireSocket_0..2, ~420-620 tris)
    pole_shaft = MeshPart()
    pole_shaft.add_lathe_y(
        0.0,
        0.0,
        [
            (0.160, -2.50),
            (0.150, -0.20),
            (0.144, 0.25),
            (0.126, 3.20),
            (0.106, 6.20),
            (0.094, 7.72),
            (0.020, 7.80),
        ],
        10,
        "weathered_pole_bark",
        cap_top=True,
        vcol=(0.82, 0.0, 0.0, 0.0),
    )
    # Stone/concrete ground foundation sleeve + forged iron mounting bands
    pole_shaft.add_lathe_y(
        0.0,
        0.0,
        [(0.215, -0.45), (0.205, 0.18), (0.158, 0.30)],
        8,
        "karst_limestone",
        vcol=(0.74, 0.0, 0.0, 0.0),
    )
    for band_y in (6.32, 7.12):
        pole_shaft.add_lathe_y(
            0.0,
            0.0,
            [(0.114, band_y - 0.055), (0.114, band_y + 0.055)],
            8,
            "oxide_steel",
            vcol=(0.78, 0.0, 0.0, 0.0),
            uv1=(0.0, 0.50),
        )

    pole_arms = MeshPart()
    for arm_y, half_span, z_off in ((7.12, 0.88, -0.11), (6.32, 0.76, 0.11)):
        pole_arms.add_curved_tube(
            pts=[(-half_span, arm_y, z_off), (half_span, arm_y, z_off)],
            radii=[0.048, 0.048],
            sides=6,
            swatch="dark_teak_timber",
            ao_start=0.78,
            ao_end=0.88,
            cap_end=True,
        )
        # Bilateral angled iron V-stay braces
        for s_sign in (-1.0, 1.0):
            pole_arms.add_curved_tube(
                pts=[(s_sign * 0.06, arm_y - 0.44, z_off * 0.5), (s_sign * (half_span * 0.58), arm_y - 0.02, z_off)],
                radii=[0.016, 0.016],
                sides=4,
                swatch="oxide_steel",
                ao_start=0.68,
                ao_end=0.82,
                craft_mat_id=0.50,
            )

    # 6 Glazed white ceramic double-shed pin insulators across upper & lower cross-arms
    insulator_coords = [
        (-0.72, 7.16, -0.11),
        (0.0, 7.16, -0.11),
        (0.72, 7.16, -0.11),
        (-0.60, 6.36, 0.11),
        (0.0, 6.36, 0.11),
        (0.60, 6.36, 0.11),
    ]
    for ix, iy, iz in insulator_coords:
        # Steel pin + double-shed glazed porcelain bell
        pole_arms.add_lathe_y(
            ix,
            iz,
            [
                (0.014, iy),
                (0.044, iy + 0.045),
                (0.024, iy + 0.085),
                (0.040, iy + 0.125),
                (0.018, iy + 0.165),
            ],
            6,
            "blossom_ivory",
            cap_top=True,
            vcol=(0.96, 0.0, 0.0, 0.0),
        )

    assets.append(
        (
            "ghibli_countryside_utility_pole.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="CountrysideUtilityPoleRoot",
                    mesh=pole_shaft,
                    children=[
                        GlbNodeSpec(name="CrossArmsAndInsulators", mesh=pole_arms),
                        GlbNodeSpec(name="WireSocket_0", translation=(-0.72, 7.32, 0.0)),
                        GlbNodeSpec(name="WireSocket_1", translation=(0.72, 7.32, 0.0)),
                        GlbNodeSpec(name="WireSocket_2", translation=(0.0, 6.52, 0.14)),
                    ],
                )
            ],
        )
    )

    # 23. ghibli_flower_pond_islet_and_steps.glb (Ref 5, Ref 6 Howl & Ref 8/9: mossy stone landing steps + river cobbles + flower-crowned turf cushion, -2.0m skirt, ~580-850 tris)
    pond_stone = MeshPart()
    # Submerged battered limestone & mossy shoreline plinth down to y = -2.0m
    pond_stone.add_lathe_y(
        0.0,
        -0.12,
        [(1.38, -2.00), (1.28, -0.65), (1.16, 0.02), (1.02, 0.12)],
        10,
        "karst_limestone",
        scale_x=1.08,
        scale_z=0.96,
        cap_top=True,
        vcol=(0.68, 0.0, 0.0, 0.0),
    )
    # 3 Weathered mossy limestone waterfront landing steps descending toward +Z pond/stream edge
    step_specs = [
        (0.0, 0.30, -0.46, 0.56, 0.34, "mossy_cobble_ochre"),
        (0.04, 0.18, 0.04, 0.62, 0.36, "karst_limestone"),
        (-0.03, 0.06, 0.54, 0.66, 0.38, "mossy_cobble_ochre"),
    ]
    for sx, sy, sz, rx_s, rz_s, sw_s in step_specs:
        pond_stone.add_lathe_y(
            sx,
            sz,
            [(rx_s * 1.04, sy - 0.14), (rx_s, sy + 0.04), (rx_s * 0.90, sy + 0.08)],
            8,
            sw_s,
            scale_x=1.0,
            scale_z=rz_s / rx_s,
            cap_top=True,
            vcol=(0.86, 0.0, 0.0, 0.0),
        )
    # 8 Rounded shoreline & shallow stream-bed cobbles (Ref 5, 8, 9)
    cobble_specs = [
        (-0.88, 0.08, 0.42, 0.30, 0.19, 0.26, "mossy_cobble_ochre"),
        (0.86, 0.06, 0.48, 0.28, 0.18, 0.25, "karst_limestone"),
        (-1.05, 0.14, -0.18, 0.34, 0.22, 0.30, "karst_limestone"),
        (0.98, 0.15, -0.14, 0.32, 0.21, 0.28, "mossy_cobble_ochre"),
        (-0.68, 0.02, 0.86, 0.24, 0.14, 0.22, "deep_viridian"),
        (0.64, 0.01, 0.90, 0.25, 0.15, 0.21, "mossy_cobble_ochre"),
        (0.18, -0.02, 1.02, 0.22, 0.12, 0.19, "karst_limestone"),
        (-0.26, -0.01, 0.98, 0.20, 0.11, 0.18, "deep_viridian"),
    ]
    for cx, cy, cz, rx, ry, rz, sw_c in cobble_specs:
        pond_stone.add_sculpted_ellipsoid(cx, cy, cz, rx, ry, rz, 3, 6, sw_c, vcol=(0.82, 0.0, 0.0, 0.0))

    pond_turf = MeshPart()
    turf_center = (-0.18, 0.20, -0.32)
    pond_turf.add_crown_ellipsoid(
        -0.38, 0.24, -0.28, 0.68, 0.22, 0.58, 4, 8, "spring_meadow", 0.18, sss_scale=0.15, crown_center=turf_center, flutter_min=0.0, flutter_max=0.18, craft_mat_id=0.75
    )
    pond_turf.add_crown_ellipsoid(
        0.42, 0.22, -0.34, 0.56, 0.20, 0.50, 3, 7, "golden_chartreuse", 0.52, sss_scale=0.15, crown_center=turf_center, flutter_min=0.0, flutter_max=0.18, craft_mat_id=0.75
    )
    # 10 Arching sedge/grass blades hugging the mossy stones
    for s_i in range(10):
        sa_ang = (2.0 * math.pi * s_i) / 10.0
        sca, ssa = math.cos(sa_ang), math.sin(sa_ang)
        bx, bz = sca * 0.72, -0.22 + ssa * 0.54
        pond_turf.add_cambered_blade(
            spine_pts=[
                (bx, 0.10, bz),
                (bx + sca * 0.10, 0.32, bz + ssa * 0.10),
                (bx + sca * 0.20, 0.42, bz + ssa * 0.20),
            ],
            half_widths=[0.018, 0.014, 0.003],
            side_dir=(-ssa, 0.0, sca),
            swatch="emerald_rice_blade" if s_i % 2 == 0 else "spring_meadow",
            wind_phase=(s_i * 0.17) % 1.0,
            flutter_start=0.15,
            flutter_end=0.86,
            ao_start=0.55,
            ao_end=0.96,
            up_normal_blend=0.68,
            craft_mat_id=0.75,
        )
    # 6 Multi-color Howl pond-islet blossoms crowning the emerald turf cushion
    islet_flowers = [
        (-0.54, 0.45, -0.22, "poppy_scarlet", "sunflower_umber"),
        (-0.20, 0.48, -0.44, "cosmos_coral_pink", "sunflower_gold"),
        (0.40, 0.44, -0.26, "poppy_scarlet", "sunflower_umber"),
        (0.56, 0.42, -0.46, "cosmos_coral_pink", "sunflower_gold"),
        (-0.34, 0.47, -0.02, "sunflower_gold", "daylily_orange"),
        (0.22, 0.46, -0.10, "blossom_ivory", "sunflower_gold"),
    ]
    for f_idx, (fx, fy, fz, p_sw, c_sw) in enumerate(islet_flowers):
        ph_f = (f_idx * 0.21) % 1.0
        for p_i in range(4):
            pa = (2.0 * math.pi * p_i) / 4.0 + f_idx * 0.4
            pca, psa = math.cos(pa), math.sin(pa)
            pond_turf.add_cambered_blade(
                spine_pts=[
                    (fx + pca * 0.010, fy, fz + psa * 0.010),
                    (fx + pca * 0.078, fy + 0.036, fz + psa * 0.078),
                    (fx + pca * 0.138, fy + 0.048, fz + psa * 0.138),
                ],
                half_widths=[0.028, 0.062, 0.020],
                side_dir=(-psa, 0.0, pca),
                swatch=p_sw,
                wind_phase=ph_f,
                flutter_start=0.72,
                flutter_end=0.96,
                ao_start=0.84,
                ao_end=1.0,
                up_normal_blend=0.66,
                crown_center=(fx, fy, fz),
                craft_mat_id=0.75,
            )
        pond_turf.add_crown_ellipsoid(
            fx, fy + 0.028, fz, 0.032, 0.020, 0.032, 1, 3, c_sw, ph_f, sss_scale=0.35, flutter_min=0.78, flutter_max=0.88, craft_mat_id=0.75
        )

    assets.append(
        (
            "ghibli_flower_pond_islet_and_steps.glb",
            detail_ref,
            [
                GlbNodeSpec(
                    name="FlowerPondIsletAndStepsRoot",
                    children=[
                        GlbNodeSpec(name="MossyStoneStepsAndCobbles", mesh=pond_stone),
                        GlbNodeSpec(name="FlowerTurfCushion", mesh=pond_turf),
                    ],
                )
            ],
        )
    )

    assets.extend(_build_vn_tropical_botanical_assets())
    return assets


def _build_areca_betel_palm_nodes(
    root_name: str = "VnArecaBetelPalmRoot",
    trunk_node_name: str = "RingedTrunkSkirt",
    crown_node_name: str = "ArecaCrownshaftAndFronds",
    fruit_node_name: str = "BetelNutClusters",
) -> list[GlbNodeSpec]:
    """Authentic Vietnamese Cây Cau (Areca catechu Betel-Nut Palm): ~9.68m tall, -2.0m skirt, jade mo cau, arched pinnate fronds & orange-gold buồng cau."""
    areca_trunk = MeshPart()
    # Slender ringed Vietnamese Areca trunk with subtle tropical S-lean & nodal scar undulations (-2.0m skirt -> 7.26m)
    trunk_ys = [-2.00, -0.02, 0.45, 1.35, 2.30, 3.25, 4.15, 4.95, 5.65, 6.22, 6.72, 7.05, 7.26]
    trunk_pts: list[tuple[float, float, float]] = []
    trunk_radii: list[float] = []
    for k, ty in enumerate(trunk_ys):
        h_frac = max(0.0, min(1.0, ty / 7.26))
        lean_x = 0.14 * math.sin(h_frac * math.pi * 0.82)
        lean_z = 0.09 * math.sin(h_frac * math.pi * 0.68)
        trunk_pts.append((lean_x, ty, lean_z))
        if ty < 0.0:
            r_val = 0.22 if k == 0 else 0.185
        elif ty < 0.50:
            r_val = 0.156
        else:
            ring_swell = 1.0 + (0.065 if k % 2 == 1 else -0.025)
            r_val = (0.128 - 0.040 * h_frac) * ring_swell
        trunk_radii.append(r_val)

    areca_trunk.add_curved_tube(
        pts=trunk_pts,
        radii=trunk_radii,
        sides=6,
        swatch="mossy_cobble_ochre",
        wind_phase=0.11,
        flutter_start=0.0,
        flutter_end=0.28,
        ao_start=0.44,
        ao_end=0.84,
    )
    # Crisp pale silver-ash nodal leaf-scar rings (đốt cau) along upper shaft below mo cau
    for ny in (4.55, 5.15, 5.72, 6.24, 6.70, 7.08):
        hf = ny / 7.26
        nx_c = 0.14 * math.sin(hf * math.pi * 0.82)
        nz_c = 0.09 * math.sin(hf * math.pi * 0.68)
        nr = (0.128 - 0.040 * hf) * 1.07
        areca_trunk.add_curved_tube(
            pts=[(nx_c, ny - 0.036, nz_c), (nx_c, ny + 0.036, nz_c)],
            radii=[nr, nr * 0.99],
            sides=6,
            swatch="weathered_concrete",
            wind_phase=0.11,
            flutter_start=0.16,
            flutter_end=0.26,
            ao_start=0.78,
            ao_end=0.90,
        )

    top_x = trunk_pts[-1][0]
    top_z = trunk_pts[-1][2]
    areca_crown = MeshPart()
    # Smooth swollen jade-green tubular crownshaft (mo cau: y = 7.20m -> 8.52m)
    areca_crown.add_curved_tube(
        pts=[
            (top_x, 7.20, top_z),
            (top_x + 0.006, 7.52, top_z + 0.004),
            (top_x + 0.010, 7.90, top_z + 0.008),
            (top_x + 0.014, 8.24, top_z + 0.010),
            (top_x + 0.016, 8.52, top_z + 0.012),
        ],
        radii=[0.096, 0.138, 0.132, 0.112, 0.088],
        sides=7,
        swatch="emerald_rice_blade",
        wind_phase=0.11,
        flutter_start=0.28,
        flutter_end=0.44,
        ao_start=0.62,
        ao_end=0.92,
    )
    # Upright central tender chartreuse spear leaf (đọt cau non: y = 8.46m -> 9.88m)
    crown_hub = (top_x + 0.016, 8.54, top_z + 0.012)
    areca_crown.add_cambered_blade(
        spine_pts=[
            (crown_hub[0], 8.46, crown_hub[2]),
            (crown_hub[0] + 0.03, 9.20, crown_hub[2] + 0.02),
            (crown_hub[0] + 0.06, 9.88, crown_hub[2] + 0.04),
        ],
        half_widths=[0.056, 0.068, 0.010],
        side_dir=(1.0, 0.0, 0.0),
        swatch="backlit_foliage",
        wind_phase=0.19,
        flutter_start=0.46,
        flutter_end=0.98,
        ao_start=0.76,
        ao_end=1.0,
        crown_center=crown_hub,
    )

    # Graceful fountain rosette of 10 arched V-folded pinnate fronds (tàu lá cau, ~2.55m fountain span)
    frond_swatches = ("spring_meadow", "emerald_rice_blade", "golden_chartreuse", "backlit_foliage")
    for f_i in range(10):
        is_upper = f_i >= 6
        az = (
            (2.0 * math.pi * f_i) / 6.0 + 0.18
            if not is_upper
            else (2.0 * math.pi * (f_i - 6)) / 4.0 + 0.62
        )
        ca, sa = math.cos(az), math.sin(az)
        sx_f, sz_f = -sa, ca
        reach = 2.48 + 0.22 * (f_i % 2) if not is_upper else 2.02 + 0.18 * (f_i % 2)
        y_start = 8.40 if not is_upper else 8.50
        y_peak = 9.24 + 0.14 * (f_i % 2) if not is_upper else 9.68 + 0.12 * (f_i % 2)
        y_tip = 7.78 + 0.18 * (f_i % 3) if not is_upper else 8.72 + 0.16 * (f_i % 2)
        ph_f = (0.14 + f_i * 0.137) % 1.0

        p0 = (crown_hub[0] + ca * 0.06, y_start, crown_hub[2] + sa * 0.06)
        p1 = (crown_hub[0] + ca * (reach * 0.36), y_peak - 0.06, crown_hub[2] + sa * (reach * 0.36))
        p2 = (crown_hub[0] + ca * (reach * 0.70), y_peak, crown_hub[2] + sa * (reach * 0.70))
        p3 = (crown_hub[0] + ca * reach, y_tip, crown_hub[2] + sa * reach)

        # Arched central rachis + terminal pinnate plume
        areca_crown.add_cambered_blade(
            spine_pts=[p0, p1, p2, p3],
            half_widths=[0.055, 0.21, 0.24, 0.032],
            side_dir=(sx_f, 0.0, sz_f),
            swatch="golden_chartreuse" if is_upper else "spring_meadow",
            wind_phase=ph_f,
            flutter_start=0.42,
            flutter_end=1.0,
            ao_start=0.62,
            ao_end=0.99,
            crown_center=crown_hub,
        )
        # 4 Angled V-folded pinnate feather-leaflet wings (lá chét cau) sweeping outward & downward
        for pair_idx, (anchor_pt, u_f) in enumerate(((p1, 0.42), (p2, 0.74))):
            sw_pin = frond_swatches[(f_i + pair_idx) % 4]
            pin_len = 0.78 if pair_idx == 0 else 0.66
            for lat_s in (-1.0, 1.0):
                dx_p = ca * 0.58 + lat_s * sx_f * 0.81
                dz_p = sa * 0.58 + lat_s * sz_f * 0.81
                areca_crown.add_cambered_blade(
                    spine_pts=[
                        (anchor_pt[0], anchor_pt[1], anchor_pt[2]),
                        (anchor_pt[0] + dx_p * pin_len * 0.55, anchor_pt[1] - 0.14, anchor_pt[2] + dz_p * pin_len * 0.55),
                        (anchor_pt[0] + dx_p * pin_len, anchor_pt[1] - 0.38, anchor_pt[2] + dz_p * pin_len),
                    ],
                    half_widths=[0.15, 0.22, 0.024],
                    side_dir=(-dz_p, 0.0, dx_p),
                    swatch=sw_pin,
                    wind_phase=ph_f,
                    flutter_start=0.45 + 0.25 * u_f,
                    flutter_end=1.0,
                    ao_start=0.66,
                    ao_end=0.99,
                    crown_center=crown_hub,
                )

    # 2 Hanging branched spadices laden with ripe orange-gold & jade betel nuts (buồng cau)
    areca_fruit = MeshPart()
    nut_swatches = ("daylily_orange", "lantern_amber", "industrial_ochre", "daylily_orange", "spring_meadow")
    for b_idx, b_az in enumerate((0.52, 3.66)):
        bca, bsa = math.cos(b_az), math.sin(b_az)
        bsx, bsz = -bsa, bca
        ph_b = 0.27 + 0.38 * b_idx
        sp_pts = [
            (top_x + bca * 0.09, 7.22, top_z + bsa * 0.09),
            (top_x + bca * 0.34, 7.02, top_z + bsa * 0.34),
            (top_x + bca * 0.42, 6.40, top_z + bsa * 0.42),
        ]
        areca_fruit.add_curved_tube(
            pts=sp_pts,
            radii=[0.030, 0.024, 0.014],
            sides=4,
            swatch="warm_bamboo",
            wind_phase=ph_b,
            flutter_start=0.30,
            flutter_end=0.58,
            ao_start=0.58,
            ao_end=0.88,
        )
        nut_offsets = [
            (0.30, 6.94, -0.12),
            (0.35, 6.86, 0.13),
            (0.42, 6.72, -0.09),
            (0.43, 6.62, 0.11),
            (0.40, 6.45, 0.00),
        ]
        for n_i, (r_off, ny_p, lat_off) in enumerate(nut_offsets):
            nx_p = top_x + bca * r_off + bsx * lat_off
            nz_p = top_z + bsa * r_off + bsz * lat_off
            areca_fruit.add_crown_ellipsoid(
                nx_p,
                ny_p,
                nz_p,
                0.105,
                0.132,
                0.105,
                2,
                4,
                nut_swatches[n_i],
                ph_b,
                sss_scale=0.0,
                crown_center=(top_x + bca * 0.36, 6.78, top_z + bsa * 0.36),
                flutter_min=0.42,
                flutter_max=0.62,
            )

    return [
        GlbNodeSpec(
            name=root_name,
            children=[
                GlbNodeSpec(name=trunk_node_name, mesh=areca_trunk),
                GlbNodeSpec(name=crown_node_name, mesh=areca_crown),
                GlbNodeSpec(name=fruit_node_name, mesh=areca_fruit),
            ],
        )
    ]


def _build_vn_tropical_botanical_assets() -> list[tuple[str, str, list[GlbNodeSpec]]]:
    """Sculpt 4 iconic Vietnamese tropical tree & banana grove .glb assets mirrored 1:1 to Unity 6 & Three.js."""
    village_ref = "docs/na_hang_ghibli_refs/tay_vernacular_village"
    foothill_ref = "docs/na_hang_ghibli_refs/_area_vibe"
    assets: list[tuple[str, str, list[GlbNodeSpec]]] = []

    # 24. vn_areca_betel_palm.glb (Cây Cau Việt Nam — Areca catechu, ~9.68m tall, -2.0m skirt, ~786 tris)
    assets.append(
        (
            "vn_areca_betel_palm.glb",
            village_ref,
            _build_areca_betel_palm_nodes(
                root_name="VnArecaBetelPalmRoot",
                trunk_node_name="RingedTrunkSkirt",
                crown_node_name="ArecaCrownshaftAndFronds",
                fruit_node_name="BetelNutClusters",
            ),
        )
    )

    # 25. vn_banana_grove_fruiting.glb (Bụi Chuối Việt Nam — Musa balbisiana / Chuối Tiêu:
    # 3 staggered pseudostems 2.3m / 3.4m / 4.4m + 1 chuối con sucker + -1.88m skirt,
    # 12 broad wind-torn paddle fronds w/ pale-chartreuse midribs, stacked buồng chuối hands & dao_crimson_trim bắp chuối!)
    banana_stems = MeshPart()
    stem_specs = [
        # (bx, bz, cx, cz, collar_y, r_skirt, r_ground, r_top, swatch, phase)
        (0.04, 0.04, 0.20, 0.16, 4.40, 0.25, 0.215, 0.128, "emerald_rice_blade", 0.12),
        (-0.44, -0.24, -0.66, -0.38, 3.40, 0.21, 0.178, 0.110, "spring_meadow", 0.41),
        (0.40, -0.32, 0.58, -0.48, 2.30, 0.175, 0.148, 0.092, "emerald_rice_blade", 0.69),
    ]
    for s_idx, (bx, bz, cx_t, cz_t, col_y, r_sk, r_g, r_top, sw_st, ph_st) in enumerate(stem_specs):
        dx = cx_t - bx
        dz = cz_t - bz
        banana_stems.add_curved_tube(
            pts=[
                (bx, -1.88, bz),
                (bx, -0.02, bz),
                (bx + dx * 0.15, 0.55, bz + dz * 0.15),
                (bx + dx * 0.52, col_y * 0.52, bz + dz * 0.52),
                (cx_t, col_y, cz_t),
            ],
            radii=[r_sk, r_g, r_g * 0.90, 0.5 * (r_g + r_top), r_top],
            sides=7 if s_idx == 0 else 6,
            swatch=sw_st,
            wind_phase=ph_st,
            flutter_start=0.0,
            flutter_end=0.22,
            ao_start=0.42,
            ao_end=0.82,
        )
        # Overlapping weathered ochre-tan outer sheath wrap (bẹ chuối khô) hugging lower-mid pseudostem
        sh_ang = 0.8 + s_idx * 2.1
        sca, ssa = math.cos(sh_ang), math.sin(sh_ang)
        banana_stems.add_cambered_blade(
            spine_pts=[
                (bx + sca * r_g * 0.96, 0.35, bz + ssa * r_g * 0.96),
                (bx + dx * 0.34 + sca * (r_g * 0.88), col_y * 0.34, bz + dz * 0.34 + ssa * (r_g * 0.88)),
                (bx + dx * 0.56 + sca * (r_g * 0.96), col_y * 0.56, bz + dz * 0.56 + ssa * (r_g * 0.96)),
            ],
            half_widths=[r_g * 0.72, r_g * 0.82, r_g * 0.24],
            side_dir=(-ssa, 0.0, sca),
            swatch="palm_thatch" if s_idx % 2 == 0 else "warm_bamboo",
            wind_phase=ph_st,
            flutter_start=0.04,
            flutter_end=0.26,
            ao_start=0.48,
            ao_end=0.78,
        )

    # Young sword-sucker shoot (chuối con: collar 0.78m, leaf tip 1.48m, anchored into corm skirt)
    banana_stems.add_curved_tube(
        pts=[(-0.22, -1.25, 0.46), (-0.22, -0.02, 0.46), (-0.26, 0.38, 0.52), (-0.30, 0.78, 0.58)],
        radii=[0.105, 0.088, 0.072, 0.052],
        sides=5,
        swatch="spring_meadow",
        wind_phase=0.83,
        flutter_start=0.0,
        flutter_end=0.18,
        ao_start=0.45,
        ao_end=0.84,
    )
    for k_leaf, k_az in enumerate((1.15, 2.75)):
        kca, ksa = math.cos(k_az), math.sin(k_az)
        banana_stems.add_cambered_blade(
            spine_pts=[
                (-0.30, 0.76, 0.58),
                (-0.30 + kca * 0.34, 1.18 + 0.08 * k_leaf, 0.58 + ksa * 0.34),
                (-0.30 + kca * 0.68, 1.32 - 0.06 * k_leaf, 0.58 + ksa * 0.68),
            ],
            half_widths=[0.045, 0.115, 0.018],
            side_dir=(-ksa, 0.0, kca),
            swatch="golden_chartreuse" if k_leaf == 0 else "spring_meadow",
            wind_phase=0.83,
            flutter_start=0.20,
            flutter_end=0.92,
            ao_start=0.62,
            ao_end=0.98,
            crown_center=(-0.25, 1.15, 0.55),
        )
    # Upright furled pale-chartreuse cigar spear shoots (lá nõn chuối cuốn) on chuối con & 3.4m sister stem
    for c_base, c_top, c_hw, c_ph in (
        ((-0.30, 0.78, 0.58), (-0.33, 1.48, 0.63), 0.036, 0.85),
        ((-0.66, 3.38, -0.38), (-0.76, 4.46, -0.46), 0.068, 0.44),
    ):
        banana_stems.add_cambered_blade(
            spine_pts=[
                c_base,
                (0.5 * (c_base[0] + c_top[0]), 0.5 * (c_base[1] + c_top[1]), 0.5 * (c_base[2] + c_top[2])),
                c_top,
            ],
            half_widths=[c_hw * 0.82, c_hw, 0.008],
            side_dir=(0.7, 0.0, -0.7),
            swatch="backlit_foliage",
            wind_phase=c_ph,
            flutter_start=0.28,
            flutter_end=0.98,
            ao_start=0.72,
            ao_end=1.0,
            crown_center=(0.0, 3.6, 0.0),
        )

    # 12 Broad arching paddle fronds (tàu lá chuối) with wind-torn V-notches & pale-chartreuse central midribs
    banana_fronds = MeshPart()
    grove_crown_center = (0.0, 3.85, -0.08)
    # 5 grand fronds on 4.40m mother stem (framing the +X/+Z hanging buồng chuối cleanly!),
    # 4 fronds on 3.40m sister stem, 3 fronds on 2.30m junior stem = 12 paddle fronds
    frond_defs = [
        # Mother stem (collar: 0.20, 4.40, 0.16)
        ((0.20, 4.40, 0.16), 0.12, 2.52, 1.06, 0.34, 0.36, "golden_chartreuse", "backlit_foliage", 0.07),
        ((0.20, 4.40, 0.16), 1.42, 2.62, 1.12, 0.30, 0.37, "spring_meadow", "backlit_foliage", 0.19),
        ((0.20, 4.40, 0.16), 2.58, 2.48, 0.96, 0.46, 0.35, "emerald_rice_blade", "golden_chartreuse", 0.31),
        ((0.20, 4.40, 0.16), 3.82, 2.42, 0.88, 0.56, 0.34, "spring_meadow", "backlit_foliage", 0.43),
        ((0.20, 4.40, 0.16), 5.22, 2.56, 1.04, 0.38, 0.36, "golden_chartreuse", "backlit_foliage", 0.55),
        # Sister stem (collar: -0.66, 3.40, -0.38)
        ((-0.66, 3.40, -0.38), 0.78, 2.12, 0.90, 0.30, 0.32, "spring_meadow", "backlit_foliage", 0.24),
        ((-0.66, 3.40, -0.38), 2.18, 2.24, 0.96, 0.34, 0.33, "golden_chartreuse", "backlit_foliage", 0.48),
        ((-0.66, 3.40, -0.38), 3.48, 2.16, 0.84, 0.46, 0.32, "emerald_rice_blade", "golden_chartreuse", 0.66),
        ((-0.66, 3.40, -0.38), 4.86, 2.06, 0.80, 0.42, 0.31, "deep_viridian", "golden_chartreuse", 0.82),
        # Junior stem (collar: 0.58, 2.30, -0.48)
        ((0.58, 2.30, -0.48), 0.05, 1.84, 0.76, 0.28, 0.29, "spring_meadow", "backlit_foliage", 0.35),
        ((0.58, 2.30, -0.48), 1.92, 1.76, 0.72, 0.32, 0.28, "golden_chartreuse", "backlit_foliage", 0.61),
        ((0.58, 2.30, -0.48), 5.36, 1.88, 0.78, 0.30, 0.29, "emerald_rice_blade", "golden_chartreuse", 0.89),
    ]
    for col_pt, f_az, f_reach, f_rise, f_droop, f_hw, f_sw, f_mid_sw, f_ph in frond_defs:
        banana_fronds.add_wind_torn_banana_frond(
            collar=col_pt,
            azim_rad=f_az,
            reach_m=f_reach,
            rise_m=f_rise,
            droop_m=f_droop,
            max_half_width=f_hw,
            lamina_swatch=f_sw,
            midrib_swatch=f_mid_sw,
            wind_phase=f_ph,
            crown_center=grove_crown_center,
        )

    # Curved fruiting stalk (cuống buồng) + 4 stacked hands of curved green/golden bananas (buồng chuối)
    # + hanging crimson-burgundy tear-drop banana flower bell (bắp chuối / hoa chuối using dao_crimson_trim!)
    banana_bunch = MeshPart()
    bunch_phase = 0.37
    bunch_x, bunch_z = 0.72, 0.58
    banana_bunch.add_curved_tube(
        pts=[
            (0.20, 4.34, 0.16),
            (0.50, 4.44, 0.40),
            (0.68, 4.18, 0.55),
            (bunch_x, 3.38, bunch_z),
            (bunch_x, 2.74, bunch_z),
        ],
        radii=[0.048, 0.042, 0.036, 0.028, 0.018],
        sides=5,
        swatch="emerald_rice_blade",
        wind_phase=bunch_phase,
        flutter_start=0.24,
        flutter_end=0.78,
        ao_start=0.56,
        ao_end=0.90,
    )
    # 4 Stacked crescent hands (nải chuối: upper 2 ripe golden-yellow, lower 2 plump chartreuse-green)
    hand_specs = [
        (4.02, 0.72, "sunflower_gold", 1.12),
        (3.74, 0.98, "lantern_amber", 1.06),
        (3.46, 0.62, "golden_chartreuse", 1.00),
        (3.18, 0.88, "spring_meadow", 0.94),
    ]
    for h_idx, (hy, yaw_c, h_sw, h_sc) in enumerate(hand_specs):
        # 5 upward-curving plump banana fingers per hand (quả chuối tiêu cong)
        for f_k in range(5):
            ang_f = yaw_c + (f_k - 2.0) * 0.48
            fca, fsa = math.cos(ang_f), math.sin(ang_f)
            r0_b = 0.036
            r1_b = 0.175 * h_sc
            r2_b = 0.255 * h_sc
            banana_bunch.add_curved_tube(
                pts=[
                    (bunch_x + fca * r0_b, hy, bunch_z + fsa * r0_b),
                    (bunch_x + fca * r1_b, hy - 0.055 * h_sc, bunch_z + fsa * r1_b),
                    (bunch_x + fca * r2_b, hy + 0.105 * h_sc, bunch_z + fsa * r2_b),
                ],
                radii=[0.022 * h_sc, 0.044 * h_sc, 0.014 * h_sc],
                sides=4,
                swatch=h_sw,
                wind_phase=bunch_phase,
                flutter_start=0.52 + 0.05 * h_idx,
                flutter_end=0.68 + 0.05 * h_idx,
                ao_start=0.64,
                ao_end=0.98,
                cap_end=True,
            )

    # Hanging crimson-burgundy tear-drop banana flower bell (bắp chuối / hoa chuối -> dao_crimson_trim!)
    banana_bunch.add_lathe_y(
        bunch_x,
        bunch_z,
        [
            (0.012, 2.22),
            (0.058, 2.33),
            (0.118, 2.47),
            (0.144, 2.61),
            (0.120, 2.71),
            (0.048, 2.78),
        ],
        8,
        "dao_crimson_trim",
        cap_top=True,
        vcol=(0.90, 0.45, 0.55, 0.0),
        uv1=(bunch_phase, 0.0),
    )
    # 2 Curled lifting outer crimson bracts (mo bắp chuối cong mở) + ivory-amber floret cluster
    for br_az in (0.65, 3.80):
        brca, brsa = math.cos(br_az), math.sin(br_az)
        banana_bunch.add_cambered_blade(
            spine_pts=[
                (bunch_x + brca * 0.07, 2.73, bunch_z + brsa * 0.07),
                (bunch_x + brca * 0.19, 2.66, bunch_z + brsa * 0.19),
                (bunch_x + brca * 0.26, 2.78, bunch_z + brsa * 0.26),
            ],
            half_widths=[0.065, 0.088, 0.020],
            side_dir=(-brsa, 0.0, brca),
            swatch="dao_crimson_trim",
            wind_phase=bunch_phase,
            flutter_start=0.76,
            flutter_end=0.92,
            ao_start=0.78,
            ao_end=0.98,
            crown_center=(bunch_x, 2.64, bunch_z),
        )
    banana_bunch.add_crown_ellipsoid(
        bunch_x + 0.11,
        2.69,
        bunch_z + 0.08,
        0.050,
        0.032,
        0.050,
        2,
        4,
        "lantern_amber",
        bunch_phase,
        sss_scale=0.0,
        flutter_min=0.78,
        flutter_max=0.86,
    )

    assets.append(
        (
            "vn_banana_grove_fruiting.glb",
            village_ref,
            [
                GlbNodeSpec(
                    name="VnBananaGroveFruitingRoot",
                    children=[
                        GlbNodeSpec(name="ClumpingPseudostemsAndSucker", mesh=banana_stems),
                        GlbNodeSpec(name="ArchingWindTornPaddleFronds", mesh=banana_fronds),
                        GlbNodeSpec(name="BananaBunchAndCrimsonBell", mesh=banana_bunch),
                    ],
                )
            ],
        )
    )

    # 26. vn_livistona_fan_palm.glb (Cây Cọ Tuyên Quang / Bắc Bộ — Livistona saribus:
    # cross-hatched dark-teak trunk 5.5m-8.0m (~7.35m crown top) + -2.0m skirt + 16 pleated circular fan fronds w/ drooping tips!)
    co_trunk = MeshPart()
    co_trunk.add_curved_tube(
        pts=[
            (0.0, -2.00, 0.0),
            (0.0, -0.02, 0.0),
            (0.01, 0.55, 0.0),
            (0.03, 1.65, 0.02),
            (0.06, 2.85, 0.04),
            (0.09, 4.05, 0.05),
            (0.11, 5.05, 0.06),
            (0.12, 5.76, 0.06),
        ],
        radii=[0.34, 0.285, 0.255, 0.228, 0.208, 0.194, 0.188, 0.215],
        sides=7,
        swatch="dark_teak_timber",
        wind_phase=0.23,
        flutter_start=0.0,
        flutter_end=0.20,
        ao_start=0.40,
        ao_end=0.78,
        rib_amp=0.08,
    )
    # Cross-hatched persistent leaf-base collars (bẹ cọ & xơ cọ đan chéo) hugging upper trunk cleanly
    for st_i in range(6):
        st_y = 3.65 + st_i * 0.34
        hf_c = st_y / 5.76
        st_cx = 0.12 * hf_c
        st_cz = 0.06 * hf_c
        co_trunk.add_curved_tube(
            pts=[(st_cx, st_y - 0.11, st_cz), (st_cx, st_y + 0.02, st_cz), (st_cx, st_y + 0.13, st_cz)],
            radii=[0.205, 0.258 + 0.012 * (st_i % 2), 0.212],
            sides=6,
            swatch="palm_thatch" if st_i % 2 == 0 else "weathered_pole_bark",
            wind_phase=0.23,
            flutter_start=0.08,
            flutter_end=0.18,
            ao_start=0.46,
            ao_end=0.80,
            rib_amp=0.16,
        )
    co_hub = (0.12, 5.82, 0.06)
    co_trunk.add_crown_ellipsoid(
        co_hub[0], co_hub[1], co_hub[2], 0.36, 0.30, 0.36, 3, 6, "palm_thatch", 0.23, sss_scale=0.0, flutter_min=0.16, flutter_max=0.26
    )

    co_crown = MeshPart()
    co_crown_center = (0.12, 6.25, 0.06)
    # 2 Hanging clusters of Tuyên Quang olive-slate quả cọ beneath crown petioles
    for q_idx, q_az in enumerate((1.05, 4.20)):
        qca, qsa = math.cos(q_az), math.sin(q_az)
        co_crown.add_curved_tube(
            pts=[
                (co_hub[0] + qca * 0.22, 5.68, co_hub[2] + qsa * 0.22),
                (co_hub[0] + qca * 0.56, 5.42, co_hub[2] + qsa * 0.56),
                (co_hub[0] + qca * 0.68, 4.96, co_hub[2] + qsa * 0.68),
            ],
            radii=[0.024, 0.018, 0.010],
            sides=4,
            swatch="warm_bamboo",
            wind_phase=0.31 + 0.35 * q_idx,
            flutter_start=0.22,
            flutter_end=0.54,
            ao_start=0.52,
            ao_end=0.86,
        )
        for qb_y, qb_r in ((5.34, 0.58), (5.04, 0.68)):
            co_crown.add_crown_ellipsoid(
                co_hub[0] + qca * qb_r,
                qb_y,
                co_hub[2] + qsa * qb_r,
                0.13,
                0.12,
                0.13,
                2,
                4,
                "tay_indigo_cloth" if q_idx == 0 else "oxide_steel",
                0.31 + 0.35 * q_idx,
                sss_scale=0.0,
                flutter_min=0.36,
                flutter_max=0.56,
            )

    # Full lush spherical rosette of 16 giant pleated fan-shaped fronds (16 tàu lá cọ xòe tròn to bản):
    # 7 lower spreading/skirt fronds + 6 mid-crown fronds + 3 upper dome fronds = 16 fan fronds (~7.45m top)
    fan_tier_specs: list[tuple[float, float, float, float, str]] = []
    for i in range(7):
        sw_l = "palm_thatch" if i in (1, 5) else ("deep_viridian" if i % 2 == 0 else "emerald_rice_blade")
        fan_tier_specs.append(((2.0 * math.pi * i) / 7.0 + 0.12, 1.08, -0.18, 0.98, sw_l))
    for i in range(6):
        sw_m = "spring_meadow" if i % 2 == 0 else "emerald_rice_blade"
        fan_tier_specs.append(((2.0 * math.pi * i) / 6.0 + 0.44, 1.02, 0.44, 1.04, sw_m))
    for i in range(3):
        sw_u = "golden_chartreuse" if i % 2 == 0 else "backlit_foliage"
        fan_tier_specs.append(((2.0 * math.pi * i) / 3.0 + 0.82, 0.78, 0.96, 0.94, sw_u))

    for f_idx, (f_az, pet_len, pet_rise, fan_rad, fan_sw) in enumerate(fan_tier_specs):
        fca, fsa = math.cos(f_az), math.sin(f_az)
        ph_fan = (f_idx * 0.139) % 1.0
        hastula = (
            co_hub[0] + fca * pet_len,
            co_hub[1] + pet_rise,
            co_hub[2] + fsa * pet_len,
        )
        # Spiny golden-ochre/green palm petiole (cuống cọ)
        co_crown.add_curved_tube(
            pts=[
                (co_hub[0] + fca * 0.18, co_hub[1] + 0.04, co_hub[2] + fsa * 0.18),
                (co_hub[0] + fca * (pet_len * 0.58), co_hub[1] + pet_rise * 0.68 + 0.08, co_hub[2] + fsa * (pet_len * 0.58)),
                hastula,
            ],
            radii=[0.036, 0.026, 0.018],
            sides=3,
            swatch="warm_bamboo" if pet_rise < 0.2 else "emerald_rice_blade",
            wind_phase=ph_fan,
            flutter_start=0.22,
            flutter_end=0.62,
            ao_start=0.52,
            ao_end=0.88,
        )
        # 7 Wide pleated circular costapalmate fan rays (lá cọ xòe tròn xếp nếp ~1.4m wide) with gently drooping tips!
        for r_i in range(7):
            spread_ang = (r_i - 3.0) * 0.31  # ~215 deg full circular palm fan spread around hastula
            ray_az = f_az + spread_ang
            rca, rsa = math.cos(ray_az), math.sin(ray_az)
            pleat_crest = 0.052 if r_i % 2 == 0 else -0.032
            ray_len = fan_rad * (1.0 - 0.12 * abs(r_i - 3.0) / 3.0)
            tip_droop = 0.28 + 0.06 * (r_i % 2) if pet_rise < 0.7 else 0.10 + 0.04 * (r_i % 2)
            co_crown.add_cambered_blade(
                spine_pts=[
                    (hastula[0] + rca * 0.02, hastula[1], hastula[2] + rsa * 0.02),
                    (
                        hastula[0] + rca * (ray_len * 0.60),
                        hastula[1] + (0.18 if pet_rise < 0.7 else 0.34) + pleat_crest,
                        hastula[2] + rsa * (ray_len * 0.60),
                    ),
                    (
                        hastula[0] + rca * ray_len,
                        hastula[1] - tip_droop + (0.28 if pet_rise >= 0.7 else 0.0),
                        hastula[2] + rsa * ray_len,
                    ),
                ],
                half_widths=[0.095, 0.215, 0.018],
                side_dir=(-rsa, 0.0, rca),
                swatch=fan_sw,
                wind_phase=ph_fan,
                flutter_start=0.58,
                flutter_end=1.0,
                ao_start=0.66,
                ao_end=0.99,
                crown_center=co_crown_center,
            )

    assets.append(
        (
            "vn_livistona_fan_palm.glb",
            foothill_ref,
            [
                GlbNodeSpec(
                    name="VnLivistonaFanPalmRoot",
                    children=[
                        GlbNodeSpec(name="CrossHatchedTrunkSkirt", mesh=co_trunk),
                        GlbNodeSpec(name="PleatedFanFrondRosette", mesh=co_crown),
                    ],
                )
            ],
        )
    )

    # 27. vn_papaya_fruiting_tree.glb (Cây Đu Đủ Vườn Nhà — Carica papaya:
    # 3.6m-4.8m (~4.45m crown top) tapered ringed trunk + -1.85m skirt,
    # star-like umbrella of 11 deeply palmate 7-lobed tropical leaves on long petioles,
    # and tight cluster of 7 green & ripe golden-amber papayas nestled right beneath the crown!)
    papaya_trunk = MeshPart()
    papaya_trunk.add_curved_tube(
        pts=[
            (0.0, -1.85, 0.0),
            (0.0, -0.02, 0.0),
            (0.01, 0.48, 0.0),
            (0.03, 1.35, 0.02),
            (0.05, 2.25, 0.03),
            (0.07, 3.05, 0.04),
            (0.08, 3.62, 0.04),
        ],
        radii=[0.205, 0.172, 0.148, 0.122, 0.102, 0.086, 0.074],
        sides=7,
        swatch="mossy_cobble_ochre",
        wind_phase=0.17,
        flutter_start=0.0,
        flutter_end=0.22,
        ao_start=0.44,
        ao_end=0.84,
    )
    # Tender green upper stem apex (y = 3.56m -> 4.12m) + 4 raised petiole-scar rings
    papaya_trunk.add_curved_tube(
        pts=[(0.08, 3.56, 0.04), (0.085, 3.86, 0.042), (0.09, 4.12, 0.045)],
        radii=[0.074, 0.062, 0.044],
        sides=6,
        swatch="spring_meadow",
        wind_phase=0.17,
        flutter_start=0.22,
        flutter_end=0.34,
        ao_start=0.72,
        ao_end=0.92,
    )
    for py_ring in (1.75, 2.25, 2.68, 3.02):
        hf_p = py_ring / 3.62
        rx_p = 0.08 * hf_p
        rz_p = 0.04 * hf_p
        rr_p = (0.155 - 0.072 * hf_p) * 1.07
        papaya_trunk.add_curved_tube(
            pts=[(rx_p, py_ring - 0.028, rz_p), (rx_p, py_ring + 0.028, rz_p)],
            radii=[rr_p, rr_p * 0.98],
            sides=6,
            swatch="karst_limestone",
            wind_phase=0.17,
            flutter_start=0.08,
            flutter_end=0.18,
            ao_start=0.72,
            ao_end=0.88,
        )

    # Tight cauliflorous cluster of 7 pyriform 5-ribbed green & ripe golden-amber papayas nestled right against trunk
    papaya_fruits = MeshPart()
    fruit_specs = [
        # (y_attach, azim, scale_f, swatch) — lower ripe golden-amber -> upper plump green!
        (3.16, 0.25, 1.12, "lantern_amber"),
        (3.22, 2.15, 1.10, "industrial_ochre"),
        (3.28, 4.18, 1.08, "lantern_amber"),
        (3.36, 1.18, 1.04, "industrial_ochre"),
        (3.43, 3.16, 1.00, "sunflower_gold"),
        (3.50, 5.12, 0.96, "spring_meadow"),
        (3.56, 0.82, 0.92, "emerald_rice_blade"),
    ]
    for fy, faz, fsc, fsw in fruit_specs:
        fca, fsa = math.cos(faz), math.sin(faz)
        stem_x, stem_z = 0.08, 0.04
        # Pyriform (pear-shaped) 5-ribbed papaya hugging upper trunk beneath petiole umbrella
        papaya_fruits.add_curved_tube(
            pts=[
                (stem_x + fca * 0.048, fy, stem_z + fsa * 0.048),
                (stem_x + fca * (0.098 * fsc), fy - 0.045 * fsc, stem_z + fsa * (0.098 * fsc)),
                (stem_x + fca * (0.168 * fsc), fy - 0.165 * fsc, stem_z + fsa * (0.168 * fsc)),
                (stem_x + fca * (0.195 * fsc), fy - 0.285 * fsc, stem_z + fsa * (0.195 * fsc)),
            ],
            radii=[0.018 * fsc, 0.056 * fsc, 0.098 * fsc, 0.030 * fsc],
            sides=5,
            swatch=fsw,
            wind_phase=0.17,
            flutter_start=0.20,
            flutter_end=0.34,
            ao_start=0.62,
            ao_end=0.98,
            rib_amp=0.09,
            cap_end=True,
        )
    # 3 Creamy blossom_ivory axillary papaya flower buds above fruit cluster
    for b_i in range(3):
        baz = 1.65 + b_i * 2.09
        papaya_fruits.add_crown_ellipsoid(
            0.085 + math.cos(baz) * 0.095,
            3.68 + 0.06 * b_i,
            0.042 + math.sin(baz) * 0.095,
            0.030,
            0.038,
            0.030,
            2,
            4,
            "blossom_ivory",
            0.17,
            sss_scale=0.0,
            flutter_min=0.28,
            flutter_max=0.38,
        )

    # Star-like umbrella of 11 deeply palmate 7-lobed tropical leaves on long hollow petioles
    papaya_canopy = MeshPart()
    papaya_crown_center = (0.09, 3.92, 0.045)
    # 7 lower-mid wide horizontal umbrella leaves + 4 upper ascending crown leaves = 11 7-lobed leaves
    leaf_umbrella_specs: list[tuple[float, float, float, float, float, str]] = []
    for i in range(7):
        sw_pl = "emerald_rice_blade" if i % 2 == 0 else ("deep_viridian" if i == 3 else "spring_meadow")
        leaf_umbrella_specs.append(((2.0 * math.pi * i) / 7.0 + 0.16, 3.60 + 0.04 * (i % 3), 0.96, 0.04, 0.52, sw_pl))
    for i in range(4):
        sw_pu = "spring_meadow" if i % 2 == 0 else "golden_chartreuse"
        leaf_umbrella_specs.append(((2.0 * math.pi * i) / 4.0 + 0.58, 3.90 + 0.04 * (i % 2), 0.74, 0.30, 0.45, sw_pu))

    lobe_rel_angles = (-1.88, -1.26, -0.63, 0.0, 0.63, 1.26, 1.88)
    lobe_len_scales = (0.54, 0.76, 0.92, 1.00, 0.92, 0.76, 0.54)

    for l_idx, (laz, y_att, pet_r, pet_dy, palm_len, l_sw) in enumerate(leaf_umbrella_specs):
        lca, lsa = math.cos(laz), math.sin(laz)
        ph_p = (0.12 + l_idx * 0.157) % 1.0
        palm_hub = (0.085 + lca * pet_r, y_att + pet_dy, 0.042 + lsa * pet_r)
        # Long slender hollow pale-chartreuse papaya petiole (cuống lá đu đủ)
        papaya_canopy.add_curved_tube(
            pts=[
                (0.085 + lca * 0.06, y_att, 0.042 + lsa * 0.06),
                (0.085 + lca * (pet_r * 0.54), y_att + pet_dy * 0.65 + 0.08, 0.042 + lsa * (pet_r * 0.54)),
                palm_hub,
            ],
            radii=[0.022, 0.017, 0.013],
            sides=3,
            swatch="golden_chartreuse",
            wind_phase=ph_p,
            flutter_start=0.26,
            flutter_end=0.72,
            ao_start=0.58,
            ao_end=0.92,
        )
        # Deeply palmate 7-lobed tropical star leaf blade at petiole tip
        for lb_ang_off, lb_sc in zip(lobe_rel_angles, lobe_len_scales):
            lb_az = laz + lb_ang_off
            lb_ca, lb_sa = math.cos(lb_az), math.sin(lb_az)
            lb_len = palm_len * lb_sc
            papaya_canopy.add_cambered_blade(
                spine_pts=[
                    (palm_hub[0] + lb_ca * 0.015, palm_hub[1], palm_hub[2] + lb_sa * 0.015),
                    (palm_hub[0] + lb_ca * (lb_len * 0.56), palm_hub[1] + 0.042, palm_hub[2] + lb_sa * (lb_len * 0.56)),
                    (palm_hub[0] + lb_ca * lb_len, palm_hub[1] - 0.105 * lb_sc, palm_hub[2] + lb_sa * lb_len),
                ],
                half_widths=[0.032, 0.088 * lb_sc, 0.008],
                side_dir=(-lb_sa, 0.0, lb_ca),
                swatch=l_sw,
                wind_phase=ph_p,
                flutter_start=0.70,
                flutter_end=1.0,
                ao_start=0.72,
                ao_end=1.0,
                crown_center=papaya_crown_center,
            )

    # 2 Tender sunlit apical crown-tip shoot leaves (~4.45m crown height)
    for ap_i in range(2):
        ap_az = 0.4 + ap_i * 3.14
        ap_ca, ap_sa = math.cos(ap_az), math.sin(ap_az)
        for sub_off in (-0.55, 0.0, 0.55):
            sa_z = ap_az + sub_off
            sca_p, ssa_p = math.cos(sa_z), math.sin(sa_z)
            papaya_canopy.add_cambered_blade(
                spine_pts=[
                    (0.09 + ap_ca * 0.04, 4.12, 0.045 + ap_sa * 0.04),
                    (0.09 + sca_p * 0.20, 4.35, 0.045 + ssa_p * 0.20),
                    (0.09 + sca_p * 0.34, 4.45, 0.045 + ssa_p * 0.34),
                ],
                half_widths=[0.022, 0.052, 0.008],
                side_dir=(-ssa_p, 0.0, sca_p),
                swatch="backlit_foliage",
                wind_phase=0.52 + 0.25 * ap_i,
                flutter_start=0.65,
                flutter_end=1.0,
                ao_start=0.82,
                ao_end=1.0,
                crown_center=papaya_crown_center,
            )

    assets.append(
        (
            "vn_papaya_fruiting_tree.glb",
            village_ref,
            [
                GlbNodeSpec(
                    name="VnPapayaFruitingTreeRoot",
                    children=[
                        GlbNodeSpec(name="RingedPapayaTrunkSkirt", mesh=papaya_trunk),
                        GlbNodeSpec(name="CauliflorousPapayaCluster", mesh=papaya_fruits),
                        GlbNodeSpec(name="PalmateUmbrellaCanopy", mesh=papaya_canopy),
                    ],
                )
            ],
        )
    )

    return assets


def main() -> int:
    atlas_path = generate_palette_atlas(TEXTURES_DIR / "KazuoOgaPaletteAtlas.png")
    WEB_KIT_DIR.mkdir(parents=True, exist_ok=True)
    web_atlas_path = WEB_KIT_DIR / "KazuoOgaPaletteAtlas.png"
    shutil.copyfile(atlas_path, web_atlas_path)

    records: list[dict[str, Any]] = []
    for filename, ref_dir, roots in _build_all_assets():
        meta = export_glb(
            roots,
            MODELS_DIR / filename,
            image_uri="../Textures/KazuoOgaPaletteAtlas.png",
        )
        export_glb(
            roots,
            WEB_KIT_DIR / filename,
            image_uri="KazuoOgaPaletteAtlas.png",
        )
        meta["reference_photo_dir"] = ref_dir
        records.append(meta)

    manifest = {
        "schema_version": "2.0.0",
        "palette_atlas": str(atlas_path.relative_to(REPO_ROOT)),
        "web_kit_dir": str(WEB_KIT_DIR.relative_to(REPO_ROOT)),
        "material_law": {"roughness_min": 0.74, "metallic_max": 0.08},
        "assets": records,
    }
    manifest_json = json.dumps(manifest, indent=2)
    (MODELS_DIR / "asset_kit_manifest.json").write_text(manifest_json, encoding="utf-8")
    (WEB_KIT_DIR / "asset_kit_manifest.json").write_text(manifest_json, encoding="utf-8")

    total_bytes = sum(r["bytes"] for r in records)
    print(
        f"Generated {len(records)} shared glTF 2.0 (.glb) assets "
        f"({total_bytes / 1024:.1f} KB per engine) + KazuoOgaPaletteAtlas.png "
        f"into Unity ({MODELS_DIR.relative_to(REPO_ROOT)}) & Web ({WEB_KIT_DIR.relative_to(REPO_ROOT)})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
