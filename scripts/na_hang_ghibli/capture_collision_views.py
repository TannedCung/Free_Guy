#!/usr/bin/env python3
"""Multi-Angle Close-Up Forensic Junction & Collision Capture Harness for Na Hang Ghibli 3D.

Navigates headless Chrome (via CDP) to `/map3d?capture=1&stage=full`, locks clear daylight
(`day` + `clear`), and captures 18 close-up eye-level / side-profile / oblique camera angles
stitched into 3 high-resolution `3x2` contact sheets (`1920x1080` each):
  1. `docs/na_hang_ghibli_captures/<prefix>_roads_bridge_dam.png`        (Views 01-06)
  2. `docs/na_hang_ghibli_captures/<prefix>_dam_powerhouse_cove.png`     (Views 07-12)
  3. `docs/na_hang_ghibli_captures/<prefix>_village_waterwheels_cafe.png`(Views 13-18)

Usage:
  scripts/na_hang_v2/.venv/bin/python scripts/na_hang_ghibli/capture_collision_views.py --out-prefix collision_check
  scripts/na_hang_v2/.venv/bin/python scripts/na_hang_ghibli/capture_collision_views.py --base-url http://localhost:3001 --out-prefix post_fix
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
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VENV_PY = ROOT / "scripts/na_hang_v2/.venv/bin/python"

try:
    import websocket
    from PIL import Image, ImageDraw, ImageFont, ImageOps
except ImportError:
    if VENV_PY.exists() and Path(sys.executable).resolve() != VENV_PY.resolve():
        os.execv(str(VENV_PY), [str(VENV_PY), *sys.argv])
    raise

FRONTEND = ROOT / "frontend"
DEFAULT_OUT_DIR = ROOT / "docs/na_hang_ghibli_captures"
CHROME = shutil.which("google-chrome") or "/usr/bin/google-chrome"


@dataclass(frozen=True)
class DiagnosticViewSpec:
    idx: int
    slug: str
    title: str
    audit_focus: str
    cam_pos: tuple[float, float, float]
    cam_target: tuple[float, float, float]
    sim_time: float = 6.0


SHEET_SPECS: list[tuple[str, str, list[DiagnosticViewSpec]]] = [
    (
        "roads_bridge_dam",
        "Sheet 1/3 — Roads, Sông Gâm Bridge Portals, CFRD Dam Crest & Shoreline Freeboard",
        [
            DiagnosticViewSpec(
                1,
                "01_bridge_west_portal",
                "#01 Cầu Sông Gâm — West Bridgehead Portal",
                "West QL279 road-to-bridge deck junction (y=50.2m) & wingwalls",
                (-644.0, 59.0, 396.0),
                (-669.0, 53.5, 388.0),
            ),
            DiagnosticViewSpec(
                2,
                "02_bridge_east_portal",
                "#02 Cầu Sông Gâm — East Bridgehead Portal",
                "East QL279 road-to-bridge deck junction (y=50.2m) & wingwalls",
                (-614.0, 54.5, 458.0),
                (-637.4, 49.5, 473.3),
            ),
            DiagnosticViewSpec(
                3,
                "03_dam_crest_nw_to_se",
                "#03 Dam Crest Road (NW -> SE Eye-Level y=99.5m)",
                "Asphalt crest road (96.5m), parapets & zero grass intrusion",
                (248.0, 99.5, 119.5),
                (354.0, 96.8, 290.0),
            ),
            DiagnosticViewSpec(
                4,
                "04_dam_se_abutment_knee",
                "#04 Dam SE Abutment, Cove Bend & Rockfill Toe",
                "SE viewpoint road junction, CFRD rockfill toe & dogleg axis",
                (312.0, 112.0, 296.0),
                (366.0, 95.0, 294.0),
            ),
            DiagnosticViewSpec(
                5,
                "05_pier_access_cove_bend",
                "#05 Pier Access Road — Shoreline Cove Bend",
                "Hào Nam / Làng Chài road freeboard above 92.0m waterline",
                (-38.0, 99.5, -482.0),
                (-64.2, 93.2, -443.2),
            ),
            DiagnosticViewSpec(
                6,
                "06_powerhouse_road_pylons",
                "#06 Powerhouse Road, Tailrace Bank & 220kV Pylons",
                "DL 279 bank freeboard above 42.0m & zero trees inside pylons",
                (-64.0, 58.0, 168.0),
                (-18.0, 47.0, 198.0),
            ),
        ],
    ),
    (
        "dam_powerhouse_cove",
        "Sheet 2/3 — Spillway-Powerhouse Saddle, CFRD Rockfill Berms, 220kV Grid & Reservoir Cove",
        [
            DiagnosticViewSpec(
                7,
                "07_spillway_powerhouse_saddle",
                "#07 Spillway-to-Powerhouse Saddle Close-Up",
                "Spillway SE training wall to Powerhouse 3-tier intake headwall",
                (-96.0, 72.0, -24.0),
                (-62.0, 62.0, -82.0),
            ),
            DiagnosticViewSpec(
                8,
                "08_powerhouse_se_rockfill_toe",
                "#08 Powerhouse SE Flank & CFRD Rockfill Toe",
                "Zero grass triangles poking through 1:1.45 rockfill berms",
                (26.0, 78.0, 22.0),
                (44.0, 70.0, -48.0),
            ),
            DiagnosticViewSpec(
                9,
                "09_substation_220kv_pylons",
                "#09 220kV Substation & Lattice Pylons Close-Up",
                "Switchyard retaining wall, stone plinths & HV lattice pylons",
                (-78.0, 78.0, 286.0),
                (-166.0, 73.5, 388.0),
            ),
            DiagnosticViewSpec(
                10,
                "10_hao_nam_pier_cruisers",
                "#10 Hào Nam Pier Ramp & Moored Cruisers",
                "Shoreline concrete slipway & moored Hào Nam cruiser + sampan",
                (-232.0, 99.0, -282.0),
                (-258.5, 92.8, -301.5),
            ),
            DiagnosticViewSpec(
                11,
                "11_lang_chai_be_ca_cove",
                "#11 Làng Chài & Bè Cá Cove Surface Close-Up",
                "Floating rafts & fish cages on jade water (zero mud sandbars)",
                (136.0, 101.5, -472.0),
                (92.5, 92.5, -503.0),
            ),
            DiagnosticViewSpec(
                12,
                "12_diem_cau_ca_se_pavilions",
                "#12 Điểm Câu Cá & SE Shoreline Jetty",
                "Angling pavilion shoreline boardwalk & timber jetty over 92.0m reservoir",
                (504.0, 99.5, 482.0),
                (528.5, 92.8, 467.8),
            ),
        ],
    ),
    (
        "village_waterwheels_cafe",
        "Sheet 3/3 — Tày Craft Village, Shan Tuyết Tea Hillside, Waterwheels, La Cà Quán & Camping",
        [
            DiagnosticViewSpec(
                13,
                "13_tay_craft_village_plaza",
                "#13 Tày Craft Village — Eye-Level Plaza View",
                "Stepping stones, Cây Nêu, Rượu men lá & Thổ cẩm level seating",
                (-616.0, 69.6, 266.0),
                (-592.0, 66.8, 256.0),
            ),
            DiagnosticViewSpec(
                14,
                "14_shan_tuyet_tea_bees",
                "#14 Shan Tuyết Tea Grove & Forest Bees Hillside",
                "Hillside seating check (zero diagonal grass burial on roaster/hives)",
                (-598.0, 73.5, 252.0),
                (-574.5, 68.5, 246.0),
            ),
            DiagnosticViewSpec(
                15,
                "15_dao_courtyard_west_stilt",
                "#15 Dao Bell/Drum Courtyard & West Stilt Houses",
                "Dao ceremonial courtyard & Tày West stilt plinths/stairs",
                (-596.0, 71.5, 258.0),
                (-622.5, 66.8, 258.0),
            ),
            DiagnosticViewSpec(
                16,
                "16_waterwheel_nw_bank",
                "#16 Cọn Nước NW Bank — Waterwheel & Flume",
                "Riverbed depth in 42.0m Sông Gâm + bamboo flume bank landing",
                (-576.0, 46.8, 381.0),
                (-595.0, 44.0, 370.5),
            ),
            DiagnosticViewSpec(
                17,
                "17_la_ca_quan_se_waterwheel",
                "#17 La Cà Quán, Men Lá Jars & SE Waterwheel",
                "Stone terrace collar, Men Lá jars & spinning SE Cọn nước",
                (-528.0, 52.5, 396.0),
                (-566.0, 44.8, 411.5),
            ),
            DiagnosticViewSpec(
                18,
                "18_na_hang_camping_south_tay",
                "#18 Na Hang Camping & South Tày Homesteads",
                "Glamping lawn, riverside Cây Nêu, beehive & South stilt house",
                (-592.0, 56.5, 452.0),
                (-622.0, 48.2, 496.0),
            ),
        ],
    ),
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


def wait_ready(cdp: CDPClient, flag_expr: str = "window.__naHangMapReady === true", timeout: float = 240.0) -> None:
    t0 = time.time()
    while not cdp.eval_js(flag_expr):
        if time.time() - t0 > timeout:
            raise TimeoutError(f"Timeout waiting for {flag_expr}; console={cdp.console_logs[-10:]}")
        time.sleep(0.5)


def load_font(size: int, bold: bool = False, mono: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        [
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
            if bold
            else "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
        ]
        if mono
        else [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
            if bold
            else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        ]
    )
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def build_contact_sheet_1920x1080(
    sheet_title: str,
    prefix: str,
    rendered_tiles: list[tuple[DiagnosticViewSpec, Path]],
    out_path: Path,
) -> None:
    """Composites 6 diagnostic views into an exact `1920x1080` `3x2` contact sheet."""
    sheet_w, sheet_h = 1920, 1080
    header_h = 48
    cols, rows = 3, 2
    tile_w = sheet_w // cols  # 640px
    tile_h = (sheet_h - header_h) // rows  # 516px
    label_h = 44
    img_h = tile_h - label_h  # 472px

    sheet = Image.new("RGB", (sheet_w, sheet_h), (16, 20, 26))
    draw = ImageDraw.Draw(sheet)

    font_header = load_font(18, bold=True)
    font_meta = load_font(13, mono=True)
    font_title = load_font(14, bold=True)
    font_sub = load_font(11, mono=True)

    draw.rectangle([0, 0, sheet_w, header_h], fill=(22, 27, 35))
    draw.text((16, 13), f"Na Hang Ghibli 3D Forensic Audit [{prefix}] — {sheet_title}", fill=(248, 214, 138), font=font_header)
    draw.text((sheet_w - 295, 16), "1920x1080 • 3x2 Grid • Day/Clear", fill=(158, 178, 202), font=font_meta)

    for idx, (spec, img_path) in enumerate(rendered_tiles[: cols * rows]):
        r, c = divmod(idx, cols)
        x0 = c * tile_w
        y0 = header_h + r * tile_h

        src = Image.open(img_path).convert("RGB")
        fitted = ImageOps.fit(src, (tile_w - 4, img_h - 2), method=Image.Resampling.LANCZOS)
        sheet.paste(fitted, (x0 + 2, y0 + 2))

        # Crisp 2-line forensic caption strip at bottom of each 640px tile
        bar_y0 = y0 + img_h
        draw.rectangle([x0, bar_y0, x0 + tile_w, y0 + tile_h], fill=(14, 18, 24))
        draw.line([(x0, bar_y0), (x0 + tile_w, bar_y0)], fill=(54, 68, 86), width=1)
        draw.text((x0 + 8, bar_y0 + 4), spec.title[:54], fill=(244, 238, 224), font=font_title)

        px, py, pz = spec.cam_pos
        tx, ty, tz = spec.cam_target
        sub_txt = f"cam({px:.0f},{py:.1f},{pz:.0f})->tgt({tx:.0f},{ty:.1f},{tz:.0f}) | {spec.audit_focus}"
        draw.text((x0 + 8, bar_y0 + 24), sub_txt[:74], fill=(154, 188, 214), font=font_sub)

        # Subtle tile border
        draw.rectangle([x0, y0, x0 + tile_w - 1, y0 + tile_h - 1], outline=(38, 46, 58), width=1)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="PNG", optimize=True)


def main() -> int:
    ap = argparse.ArgumentParser(description="Capture 18 close-up collision & elevation audit views into 3 1920x1080 sheets.")
    ap.add_argument("--base-url", default="", help="Running Vite base URL (e.g. http://localhost:3001); starts temp Vite if omitted")
    ap.add_argument("--out-prefix", default="collision_check", help="Output filename prefix (default: collision_check)")
    ap.add_argument("--out-dir", default=str(DEFAULT_OUT_DIR), help="Output directory for contact sheets")
    ap.add_argument("--sheets", default="1,2,3", help="Comma-separated sheet indices to render (default: 1,2,3)")
    ap.add_argument("--save-tiles", action="store_true", help="Also persist individual 1280x944 PNG tiles under <prefix>_tiles/")
    args = ap.parse_args()

    selected_sheets = {int(s.strip()) for s in args.sheets.split(",") if s.strip().isdigit()}
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    # Render each tile at 2x supersampled resolution matching exact tile aspect (1280x944 -> 640x472)
    render_w, render_h = 1280, 944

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
    profile_dir = tempfile.mkdtemp(prefix="nahang-collision-cdp-")
    tmp_tiles_dir = (
        out_dir / f"{args.out_prefix}_tiles"
        if args.save_tiles
        else Path(tempfile.mkdtemp(prefix="nahang-collision-tiles-"))
    )
    tmp_tiles_dir.mkdir(parents=True, exist_ok=True)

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
                f"--window-size={render_w},{render_h}",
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
            {"width": render_w, "height": render_h, "deviceScaleFactor": 1, "mobile": False},
        )

        url = f"{base_url}/map3d?capture=1&stage=full"
        cdp.call("Page.navigate", {"url": url})
        wait_ready(cdp)

        # Lock clear midday illumination so zero fog/mist hides elevation or grass-intrusion seams
        cdp.eval_js(
            "window.__naHangSetStageMode('full'); "
            "window.__naHangSetTimePreset('day'); "
            "window.__naHangSetWeather('clear'); "
            "window.__naHangRenderAt(5.5); true"
        )
        time.sleep(0.25)

        for sheet_idx, (sheet_suffix, sheet_title, view_specs) in enumerate(SHEET_SPECS, start=1):
            if sheet_idx not in selected_sheets:
                continue
            rendered: list[tuple[DiagnosticViewSpec, Path]] = []
            for spec in view_specs:
                px, py, pz = spec.cam_pos
                tx, ty, tz = spec.cam_target
                cdp.eval_js(
                    f"window.__naHangSetCamera({px:.3f}, {py:.3f}, {pz:.3f}, {tx:.3f}, {ty:.3f}, {tz:.3f}); "
                    f"window.__naHangRenderAt({spec.sim_time:.3f}); true"
                )
                time.sleep(0.2)
                tile_path = tmp_tiles_dir / f"{args.out_prefix}_{spec.slug}.png"
                cdp.screenshot(tile_path)
                rendered.append((spec, tile_path))
                print(f"  Captured [{spec.idx:02d}/18] {spec.slug}")

            out_sheet = out_dir / f"{args.out_prefix}_{sheet_suffix}.png"
            build_contact_sheet_1920x1080(sheet_title, args.out_prefix, rendered, out_sheet)
            rel_out = out_sheet.relative_to(ROOT) if out_sheet.is_relative_to(ROOT) else out_sheet
            print(f"Saved 1920x1080 3x2 sheet -> {rel_out}")

        if cdp.errors:
            print("Runtime/Console ERRORS detected:")
            for err in cdp.errors[:20]:
                print(" ", err)
            return 1

        print("All collision diagnostic sheets captured cleanly (0 console/WebGL errors).")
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
        if not args.save_tiles:
            shutil.rmtree(tmp_tiles_dir, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
