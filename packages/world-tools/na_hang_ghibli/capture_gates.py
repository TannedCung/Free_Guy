#!/usr/bin/env python3
"""Headless Chrome visual gate, 4-angle img2threejs turntable compositor,
and native 30 FPS (dt = 1/30s, zero minterpolate) video capture harness for Na Hang Ghibli 3D.

Usage examples:
  scripts/na_hang_v2/.venv/bin/python scripts/na_hang_ghibli/capture_gates.py --mode style_gate
  scripts/na_hang_v2/.venv/bin/python scripts/na_hang_ghibli/capture_gates.py --mode turntables
  scripts/na_hang_v2/.venv/bin/python scripts/na_hang_ghibli/capture_gates.py --mode presets
  scripts/na_hang_v2/.venv/bin/python scripts/na_hang_ghibli/capture_gates.py --mode video --frames 150
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import websocket
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parents[3]
FRONTEND = ROOT / "apps/web"
REF_ROOT = ROOT / "docs/na_hang_ghibli_refs"
OUT_DIR = ROOT / "docs/na_hang_ghibli_captures"
CHROME = shutil.which("google-chrome") or "/usr/bin/google-chrome"

HERO_TURNTABLE_CONFIGS = [
    ("cfrd_dam_spillway", "cfrd_dam_spillway", "Tuyen Quang / Na Hang CFRD Dam & Ski-Jump Spillway"),
    ("powerhouse", "powerhouse_220kv", "Tuyen Quang 342MW Hydro Powerhouse"),
    ("substation_220kv", "powerhouse_220kv", "220kV Switchyard & Takeoff Gantries"),
    ("gam_river_bridge", "gam_river_bridge", "QL279 / Song Gam Haunched Box-Girder Bridge"),
    ("tay_stilt_house", "tay_vernacular_village", "Tay Vernacular Stilt House (Nha San Tay)"),
    ("la_ca_quan_cafe", "tay_vernacular_village", "La Ca Quan Riverside Cafe & Na Hang Camping"),
    ("floating_fish_cages", "floating_village_boats", "Be Ca & Am Thuc Lang Chai Floating Village"),
    ("na_hang_tour_boat", "floating_village_boats", "Thuyen Du Lich Hao Nam Reservoir Cruiser"),
    ("ruou_men_la_distillery", "ruou_men_la_distillery", "Lo Nau Ruou Ngo Men La Na Hang (Yeast Wine Distillery)"),
    ("tay_waterwheel", "tay_dao_cultural_props", "Con Nuoc Nguoi Tay (Giant Bamboo River Waterwheel)"),
    ("cay_neu_ceremonial_pole", "tay_dao_cultural_props", "Cay Neu Le Hoi Long Tong (Ceremonial Bamboo Pole)"),
    ("tho_cam_brocade_workshop", "tay_dao_cultural_props", "Khung Cui & Gian Phoi Vai Tho Cam Tay-Dao"),
    ("dao_festival_bell_drum", "tay_dao_cultural_props", "Chuong & Trong Le Hoi Nguoi Dao Na Hang"),
    ("shan_tuyet_ancient_tea", "shan_tuyet_tea_and_bees", "Che Shan Tuyet Co Thu & Lo Sao Che Gang"),
    ("forest_beehive_and_swarm", "shan_tuyet_tea_and_bees", "To Ong Khoai Rung & Do Ong Nguoi Tay Na Hang"),
    ("ghibli_tay_dao_characters", "ghibli_tay_dao_characters", "Nhan Vat & Nghe Nhan Van Hoa Tay - Dao Do Na Hang"),
    ("nahang_water_buffalo_dog", "nahang_water_buffalo_dog", "Dan Trau Ban Tay, Nghe Con, Co Dau Lung & Cho Bac Ha"),
    ("nahang_poultry_egret_fauna", "nahang_poultry_egret_fauna", "Dan Ga Ban, Vit Bau, Co Trang, Ca Lang & Buom Phuong Xanh"),
]

PRESET_IDS = [
    "overview",
    "dam_spillway",
    "powerhouse_grid",
    "riverside_bridge_cafe",
    "floating_village_cove",
    "tay_foothill_terraces",
]


def free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def wait_http(url: str, timeout: float = 60.0) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            urllib.request.urlopen(url, timeout=2)
            return
        except Exception:
            time.sleep(0.35)
    raise TimeoutError(f"Timed out waiting for {url}")


class CDPClient:
    def __init__(self, ws_url: str):
        self.ws = websocket.create_connection(ws_url, timeout=600, suppress_origin=True)
        self.req_id = 0
        self.console_logs: list[str] = []
        self.errors: list[str] = []

    def call(self, method: str, params: dict | None = None) -> dict:
        self.req_id += 1
        cid = self.req_id
        self.ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            mtype = msg.get("method")
            if mtype == "Runtime.consoleAPICalled":
                level = msg["params"].get("type", "log")
                args = msg["params"].get("args", [])
                txt = " ".join(str(a.get("value", a.get("description", ""))) for a in args)
                entry = f"[{level}] {txt}"
                self.console_logs.append(entry)
                if level == "error":
                    self.errors.append(entry)
            elif mtype == "Runtime.exceptionThrown":
                detail = msg["params"].get("exceptionDetails", {})
                exc = detail.get("exception", {}).get("description") or detail.get("text") or str(detail)
                entry = f"[exception] {exc}"
                self.console_logs.append(entry)
                self.errors.append(entry)
            if msg.get("id") == cid:
                if "error" in msg:
                    raise RuntimeError(f"CDP {method} failed: {msg['error']}")
                return msg.get("result", {})

    def eval_js(self, expr: str, await_promise: bool = False):
        res = self.call(
            "Runtime.evaluate",
            {"expression": expr, "returnByValue": True, "awaitPromise": await_promise},
        )
        if "exceptionDetails" in res:
            raise RuntimeError(f"JS eval error: {res['exceptionDetails']}")
        return res.get("result", {}).get("value")

    def screenshot(self, out_path: Path) -> None:
        res = self.call("Page.captureScreenshot", {"format": "png"})
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(base64.b64decode(res["data"]))


def make_labeled_tile(img: Image.Image, size: tuple[int, int], label: str) -> Image.Image:
    tile = ImageOps.contain(img.convert("RGB"), size)
    canvas = Image.new("RGB", size, (24, 28, 34))
    ox = (size[0] - tile.width) // 2
    oy = (size[1] - tile.height) // 2
    canvas.paste(tile, (ox, oy))
    draw = ImageDraw.Draw(canvas)
    draw.rectangle([0, size[1] - 26, size[0], size[1]], fill=(16, 20, 26))
    draw.text((8, size[1] - 20), label[:58], fill=(242, 236, 222))
    return canvas


def build_turntable_sheet(
    object_id: str,
    ref_folder: str,
    title: str,
    render_paths: list[tuple[str, Path]],
    out_path: Path,
) -> None:
    ref_dir = REF_ROOT / ref_folder
    ref_imgs: list[tuple[str, Image.Image]] = []
    if ref_dir.exists():
        for p in sorted(ref_dir.iterdir()):
            if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp") and len(ref_imgs) < 5:
                try:
                    ref_imgs.append((f"REF: {p.name}", Image.open(p).copy()))
                except Exception:
                    pass

    tile_w, tile_h = 380, 260
    cols = max(5, len(render_paths), len(ref_imgs))
    header_h = 40
    sheet = Image.new("RGB", (cols * tile_w, header_h + 2 * tile_h), (18, 22, 27))
    draw = ImageDraw.Draw(sheet)
    draw.text((14, 11), f"Phase 3 img2threejs 4-Angle Gate — {title} ({object_id})", fill=(248, 214, 138))

    for i, (lbl, im) in enumerate(ref_imgs[:cols]):
        sheet.paste(make_labeled_tile(im, (tile_w, tile_h), lbl), (i * tile_w, header_h))
    for i, (lbl, rpath) in enumerate(render_paths[:cols]):
        im = Image.open(rpath)
        sheet.paste(make_labeled_tile(im, (tile_w, tile_h), lbl), (i * tile_w, header_h + tile_h))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, quality=92)


def build_grid_sheet(items: list[tuple[str, Path]], cols: int, title: str, out_path: Path) -> None:
    tile_w, tile_h = 480, 270
    rows = (len(items) + cols - 1) // cols
    header_h = 38
    sheet = Image.new("RGB", (cols * tile_w, header_h + rows * tile_h), (18, 22, 27))
    draw = ImageDraw.Draw(sheet)
    draw.text((14, 10), title, fill=(248, 214, 138))
    for idx, (lbl, p) in enumerate(items):
        r, c = divmod(idx, cols)
        im = Image.open(p)
        sheet.paste(make_labeled_tile(im, (tile_w, tile_h), lbl), (c * tile_w, header_h + r * tile_h))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)


def wait_ready(cdp: CDPClient, flag_expr: str = "window.__naHangMapReady === true", timeout: float = 240.0) -> None:
    t0 = time.time()
    while not cdp.eval_js(flag_expr):
        if time.time() - t0 > timeout:
            raise TimeoutError(f"Timeout waiting for {flag_expr}; console={cdp.console_logs[-10:]}")
        time.sleep(0.5)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["style_gate", "turntables", "presets", "video"], required=True)
    ap.add_argument("--objects", default="", help="Comma-separated subset of hero object IDs for turntables")
    ap.add_argument("--size", default="1360x768")
    ap.add_argument("--frames", type=int, default=150, help="Native 30 FPS frame count (150 = 5.0s)")
    ap.add_argument("--video-preset", default="overview")
    ap.add_argument("--base-url", default="", help="Optional running Vite base URL (e.g. http://localhost:3001)")
    args = ap.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    w, h = (int(v) for v in args.size.split("x"))

    vite = None
    if args.base_url:
        base_url = args.base_url.rstrip("/")
    else:
        vite_port = free_port()
        vite = subprocess.Popen(
            ["npx", "vite", "--port", str(vite_port), "--strictPort", "--host", "127.0.0.1"],
            cwd=FRONTEND,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            preexec_fn=os.setsid,
        )
        base_url = f"http://127.0.0.1:{vite_port}"
    chrome = None
    profile_dir = tempfile.mkdtemp(prefix="nahang-ghibli-cdp-")
    try:
        wait_http(f"{base_url}/", 60.0)
        dbg_port = free_port()
        chrome = subprocess.Popen(
            [
                CHROME,
                "--headless=new",
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-webgl",
                "--ignore-gpu-blocklist",
                "--enable-unsafe-swiftshader",
                f"--window-size={w},{h}",
                f"--remote-debugging-port={dbg_port}",
                f"--user-data-dir={profile_dir}",
                "about:blank",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        wait_http(f"http://127.0.0.1:{dbg_port}/json/version", 30.0)
        targets = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{dbg_port}/json").read())
        page = next(t for t in targets if t.get("type") == "page")
        cdp = CDPClient(page["webSocketDebuggerUrl"])
        cdp.call("Runtime.enable")
        cdp.call("Page.enable")
        cdp.call(
            "Emulation.setDeviceMetricsOverride",
            {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": False},
        )

        if args.mode == "style_gate":
            url = f"{base_url}/map3d?capture=1&stage=style_gate"
            cdp.call("Page.navigate", {"url": url})
            wait_ready(cdp)

            # 1. Phase 1 bare terrain + water blockout (top-down & oblique)
            cdp.eval_js("window.__naHangSetStageMode('terrain_blockout'); window.__naHangSetCamera(0, 980, 120, 0, 55, 0); window.__naHangRenderAt(2.0); true")
            time.sleep(0.25)
            p_top = OUT_DIR / "terrain_blockout_topdown.png"
            cdp.screenshot(p_top)

            cdp.eval_js("window.__naHangSetCamera(-420, 310, 460, 20, 62, -20); window.__naHangRenderAt(2.0); true")
            time.sleep(0.25)
            p_obl = OUT_DIR / "terrain_blockout_oblique.png"
            cdp.screenshot(p_obl)
            build_grid_sheet(
                [("Top-Down Bare DEM + Reservoir/Tailrace Water", p_top), ("SW Oblique Gorge, Dam Axis & Islands", p_obl)],
                2,
                "Phase 1 Hard Gate — 3D Bare Terrain & Water Blockout",
                OUT_DIR / "terrain_blockout.png",
            )

            # 2. Phase 2 Ghibli Style Gate (bare terrain + water + sky + 1 test grove & meadow)
            cdp.eval_js("window.__naHangSetStageMode('style_gate'); window.__naHangSetTimePreset('day'); window.__naHangSetWeather('sunny_breeze'); window.__naHangSetCamera(-230, 112, 265, -40, 56, 40); window.__naHangRenderAt(3.5); true")
            time.sleep(0.3)
            p_day = OUT_DIR / "style_gate_daylight.png"
            cdp.screenshot(p_day)

            cdp.eval_js("window.__naHangSetCamera(-145, 58, 225, -95, 48, 155); window.__naHangRenderAt(3.5); true")
            time.sleep(0.3)
            p_grove = OUT_DIR / "style_gate_grove_closeup.png"
            cdp.screenshot(p_grove)

            cdp.eval_js("window.__naHangSetTimePreset('golden_sunset'); window.__naHangSetCamera(-230, 112, 265, -40, 56, 40); window.__naHangRenderAt(3.5); true")
            time.sleep(0.3)
            p_sunset = OUT_DIR / "style_gate_golden_hour.png"
            cdp.screenshot(p_sunset)

            shutil.copyfile(p_day, OUT_DIR / "style_gate_proof.png")
            build_grid_sheet(
                [
                    ("Daylight Kazuo Oga Palette & Beer-Lambert Water", p_day),
                    ("Normal-Transferred Canopy Grove & Blended Ribbon Grass", p_grove),
                    ("Golden Sunset Halftone Terminator & Mie Mist", p_sunset),
                ],
                3,
                "Phase 2 Hard Gate — Studio Ghibli Style Gate Proof (Bare Landscape + Water + 1 Test Grove)",
                OUT_DIR / "style_gate_sheet.png",
            )
            print("Saved terrain_blockout.png, style_gate_proof.png, style_gate_sheet.png")

        elif args.mode == "turntables":
            selected = set(x.strip() for x in args.objects.split(",") if x.strip())
            url = f"{base_url}/map3d?capture=1&stage=turntable"
            cdp.call("Page.navigate", {"url": url})
            wait_ready(cdp, "window.__naHangTurntableReady === true")

            tmp_renders = Path(tempfile.mkdtemp(prefix="nahang-tt-"))
            try:
                for obj_id, ref_folder, title in HERO_TURNTABLE_CONFIGS:
                    if selected and obj_id not in selected:
                        continue
                    angles = [
                        ("3D 0 deg (Front)", 0, 20),
                        ("3D 90 deg (Right)", 90, 20),
                        ("3D 180 deg (Rear)", 180, 20),
                        ("3D 270 deg (Left)", 270, 20),
                        ("3D Hero Match Angle", -38, 26),
                    ]
                    rpaths: list[tuple[str, Path]] = []
                    for lbl, az, el in angles:
                        cdp.eval_js(f"window.__naHangRenderTurntable('{obj_id}', {az}, {el}); true")
                        time.sleep(0.2)
                        rp = tmp_renders / f"{obj_id}_{az}.png"
                        cdp.screenshot(rp)
                        rpaths.append((lbl, rp))
                    cmp_out = OUT_DIR / f"cmp_{obj_id}.png"
                    build_turntable_sheet(obj_id, ref_folder, title, rpaths, cmp_out)
                    print(f"Saved {cmp_out.relative_to(ROOT)}")
            finally:
                shutil.rmtree(tmp_renders, ignore_errors=True)

        elif args.mode == "presets":
            url = f"{base_url}/map3d?capture=1&stage=full"
            cdp.call("Page.navigate", {"url": url})
            wait_ready(cdp)

            preset_items: list[tuple[str, Path]] = []
            cdp.eval_js("window.__naHangSetTimePreset('day'); window.__naHangSetWeather('sunny_breeze'); true")
            for pid in PRESET_IDS:
                cdp.eval_js(f"window.__naHangSetPreset('{pid}'); window.__naHangRenderAt(6.0); true")
                time.sleep(0.25)
                p = OUT_DIR / f"final_preset_{pid}.png"
                cdp.screenshot(p)
                preset_items.append((f"Preset: {pid}", p))
                print(f"Saved {p.relative_to(ROOT)}")

            build_grid_sheet(
                preset_items,
                3,
                "Studio Ghibli Na Hang Dam — 6 Camera Presets (Daylight)",
                OUT_DIR / "final_presets_sheet.png",
            )

            atm_configs = [
                ("Dawn + Morning Valley Mist", "dawn", "morning_valley_mist", "overview"),
                ("Sunny Breeze (Midday)", "day", "sunny_breeze", "dam_spillway"),
                ("Sun-Shower & Gorge Rainbow", "day", "sun_shower_rainbow", "overview"),
                ("Golden Sunset over Reservoir", "golden_sunset", "clear", "floating_village_cove"),
                ("Tropical Rain & Wet Slate", "day", "tropical_rain", "riverside_bridge_cafe"),
                ("Nocturnal Lanterns, Powerhouse & Fireflies", "night", "clear", "powerhouse_grid"),
            ]
            atm_items: list[tuple[str, Path]] = []
            for lbl, tod, wth, pr in atm_configs:
                cdp.eval_js(
                    f"window.__naHangSetPreset('{pr}'); window.__naHangSetTimePreset('{tod}'); window.__naHangSetWeather('{wth}'); window.__naHangRenderAt(8.5); true"
                )
                time.sleep(0.25)
                p = OUT_DIR / f"atm_{tod}_{wth}.png"
                cdp.screenshot(p)
                atm_items.append((lbl, p))
            build_grid_sheet(
                atm_items,
                3,
                "Northern Vietnam Climate-Authentic Diurnal & Weather States",
                OUT_DIR / "final_atmosphere_sheet.png",
            )
            print("Saved final_presets_sheet.png & final_atmosphere_sheet.png")

        elif args.mode == "video":
            url = f"{base_url}/map3d?capture=1&stage=full"
            cdp.call("Page.navigate", {"url": url})
            wait_ready(cdp)

            frames_dir = Path(tempfile.mkdtemp(prefix="nahang-30fps-"))
            try:
                dt = 1.0 / 30.0
                total = args.frames
                # Capture multi-corridor tour or single preset natively at exact dt = 1/30s
                corridors = [
                    ("dam_spillway", 0, total // 3),
                    ("riverside_bridge_cafe", total // 3, (2 * total) // 3),
                    ("floating_village_cove", (2 * total) // 3, total),
                ] if args.video_preset == "tour" else [(args.video_preset, 0, total)]

                for pr, f_start, f_end in corridors:
                    cdp.eval_js(f"window.__naHangSetPreset('{pr}'); window.__naHangSetTimePreset('day'); window.__naHangSetWeather('sunny_breeze'); true")
                    for f in range(f_start, f_end):
                        sim_t = 4.0 + f * dt
                        cdp.eval_js(f"window.__naHangRenderAt({sim_t:.6f}); true")
                        cdp.screenshot(frames_dir / f"f{f:04d}.png")

                mp4_path = OUT_DIR / f"na_hang_ghibli_{args.video_preset}_30fps.mp4"
                subprocess.run(
                    [
                        "ffmpeg",
                        "-nostdin",
                        "-y",
                        "-loglevel",
                        "error",
                        "-framerate",
                        "30",
                        "-i",
                        str(frames_dir / "f%04d.png"),
                        "-c:v",
                        "libx264",
                        "-crf",
                        "18",
                        "-pix_fmt",
                        "yuv420p",
                        str(mp4_path),
                    ],
                    stdin=subprocess.DEVNULL,
                    check=True,
                )
                sheet_path = OUT_DIR / f"na_hang_ghibli_{args.video_preset}_30fps_contact.png"
                step = max(1, total // 9)
                subprocess.run(
                    [
                        "ffmpeg",
                        "-nostdin",
                        "-y",
                        "-loglevel",
                        "error",
                        "-i",
                        str(mp4_path),
                        "-vf",
                        f"select='not(mod(n\\,{step}))',scale=453:-1,tile=3x3",
                        "-frames:v",
                        "1",
                        str(sheet_path),
                    ],
                    stdin=subprocess.DEVNULL,
                    check=True,
                )
                print(f"Saved native 30 FPS video: {mp4_path.relative_to(ROOT)} and {sheet_path.relative_to(ROOT)}")
            finally:
                shutil.rmtree(frames_dir, ignore_errors=True)

        if cdp.errors:
            print("Runtime/Console ERRORS detected:")
            for err in cdp.errors[:20]:
                print(" ", err)
            return 1
        print("0 console/WebGL errors.")
        return 0
    finally:
        if chrome:
            chrome.terminate()
        if vite is not None:
            try:
                os.killpg(os.getpgid(vite.pid), signal.SIGTERM)
            except Exception:
                pass
        shutil.rmtree(profile_dir, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
