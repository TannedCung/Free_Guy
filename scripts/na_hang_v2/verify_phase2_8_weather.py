#!/usr/bin/env python3
"""Na Hang V2 — Phase 2.6/2.7 close-ups, Phase 2.8 diurnal/12-weather/transition + tour video,
and Phase 2.11 final 6-preset + 30 FPS video verification harness.

Runs against a single exclusive Vite + headless Chrome WebGL session so all stages are captured
deterministically with 0 console/page/WebGL errors.
"""
from __future__ import annotations

import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from capture_map_views import CDP, CHROME, FRONTEND, OUT_DIR, PRESETS, ROOT, free_port, wait_http  # noqa: E402


def make_contact_sheet(paths: list[Path], out_path: Path, cols: int = 4, thumb_w: int = 440, thumb_h: int = 248) -> None:
    rows = (len(paths) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * thumb_w, rows * thumb_h), (15, 23, 42))
    for idx, p in enumerate(paths):
        if not p.exists():
            continue
        im = Image.open(p).convert("RGB").resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
        r = idx // cols
        c = idx % cols
        sheet.paste(im, (c * thumb_w, r * thumb_h))
    sheet.save(out_path)


def encode_video(frames_dir: Path, mp4_path: Path, sheet_path: Path, num_frames: int) -> None:
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-y",
            "-loglevel",
            "error",
            "-framerate",
            str(1 / 0.22),
            "-i",
            str(frames_dir / "f%03d.png"),
            "-vf",
            "minterpolate=fps=30:mi_mode=blend,format=yuv420p",
            str(mp4_path),
        ],
        stdin=subprocess.DEVNULL,
        check=True,
    )
    step = max(1, (num_frames * 6) // 9)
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


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    w, h = 1360, 768
    vite_port = free_port()
    vite = subprocess.Popen(
        ["npx", "vite", "--port", str(vite_port), "--strictPort", "--host", "127.0.0.1"],
        cwd=FRONTEND,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        preexec_fn=os.setsid,
    )
    chrome = None
    profile = tempfile.mkdtemp(prefix="nahangv2-chrome-")
    try:
        wait_http(f"http://127.0.0.1:{vite_port}/", 60)
        dbg_port = free_port()
        chrome = subprocess.Popen(
            [
                CHROME,
                "--headless=new",
                "--no-sandbox",
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-webgl",
                "--ignore-gpu-blocklist",
                "--enable-unsafe-swiftshader",
                f"--window-size={w},{h}",
                f"--remote-debugging-port={dbg_port}",
                f"--user-data-dir={profile}",
                "about:blank",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        wait_http(f"http://127.0.0.1:{dbg_port}/json/version", 30)
        targets = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{dbg_port}/json").read())
        page = next(t for t in targets if t["type"] == "page")
        cdp = CDP(page["webSocketDebuggerUrl"])
        cdp.call("Runtime.enable")
        cdp.call("Page.enable")
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": False})
        url = f"http://127.0.0.1:{vite_port}/map3d-v2?capture=1&t=1.5&preset=overview"
        cdp.call("Page.navigate", {"url": url})
        t0 = time.time()
        while not cdp.eval("window.__naHangV2MapReady === true"):
            if time.time() - t0 > 420:
                raise TimeoutError("map never became ready")
            time.sleep(1.0)
        print(f"ready in {time.time() - t0:.1f}s", flush=True)

        # ------------------------------------------------------------------
        # 1. Phase 2.6 turnaround + Phase 2.7 8-persona close-ups
        # ------------------------------------------------------------------
        cdp.eval("(() => { const t = window.__naHangV2World.turnarounds[0]; const dx = t.endX - t.x, dz = t.endZ - t.z; window.__naHangV2SetCamera(t.endX + dx * 2.2, t.y + 15, t.endZ + dz * 2.2, t.x, t.y + 0.5, t.z); window.__naHangV2RenderAt(1.5); })(); true")
        p_turn = OUT_DIR / "phase2_6_turnaround.png"
        cdp.screenshot(p_turn)
        print("captured", p_turn.relative_to(ROOT), flush=True)

        persona_shots: list[Path] = []
        for idx in range(8):
            cdp.eval(f"window.__naHangV2FocusPersona({idx}, 11.5); true")
            p_shot = OUT_DIR / f"phase2_7_persona_{idx}.png"
            cdp.screenshot(p_shot)
            persona_shots.append(p_shot)
            print("captured", p_shot.relative_to(ROOT), flush=True)
        p_sheet = OUT_DIR / "phase2_7_persona_sheet.png"
        make_contact_sheet(persona_shots, p_sheet, cols=4)
        print("contact", p_sheet.relative_to(ROOT), flush=True)

        # ------------------------------------------------------------------
        # 2. Phase 2.8: 8 diurnal / weather / mid-transition captures
        # ------------------------------------------------------------------
        weather_cases = [
            ("phase2_8_shiny_day", "overview", "day", "shiny", None),
            ("phase2_8_sunset_misty", "lakeside", "sunset", "misty", None),
            ("phase2_8_night_clear", "village", "night", "clear", None),
            ("phase2_8_rain_day", "dam", "day", "rain", None),
            ("phase2_8_showering_rainbow", "overview", "day", "showering", None),
            ("phase2_8_thunderstorm", "spillway", "day", "thunderstorm", None),
            ("phase2_8_blizzard", "valley", "day", "blizzard", None),
            ("phase2_8_transition_mid", "overview", "day", "thunderstorm", ("clear", "thunderstorm", 0.5)),
        ]
        weather_shots: list[Path] = []
        for name, preset, diur, weath, trans in weather_cases:
            out_p = OUT_DIR / f"{name}.png"
            if out_p.exists():
                weather_shots.append(out_p)
                continue
            cdp.eval(f"window.__setNaHangV2CameraPreset('{preset}'); window.__setNaHangV2TimePreset('{diur}'); true")
            if trans:
                cdp.eval(f"window.__setNaHangV2WeatherTransition('{trans[0]}', '{trans[1]}', {trans[2]}); true")
            else:
                cdp.eval(f"window.__setNaHangV2Weather('{weath}'); true")
            cdp.eval("window.__naHangV2RenderAt(1.5); true")
            cdp.screenshot(out_p)
            weather_shots.append(out_p)
            print("captured", out_p.relative_to(ROOT), flush=True)

        w_sheet = OUT_DIR / "phase2_8_weather_sheet.png"
        if not w_sheet.exists():
            make_contact_sheet(weather_shots, w_sheet, cols=4)
        print("contact", w_sheet.relative_to(ROOT), flush=True)

        # Phase 2.8 weather-tour video (18 keyframes across diurnal & weather transitions -> 30 FPS MP4)
        tour_dir = Path(tempfile.mkdtemp(prefix="nahangv2-wtour-"))
        cdp.eval("window.__setNaHangV2CameraPreset('overview'); true")
        tour_seq: list[tuple[str, str, str, float]] = [
            ("dawn", "clear", "shiny", 0.5),
            ("day", "shiny", "showering", 0.6),
            ("day", "showering", "rain", 0.7),
            ("day", "rain", "thunderstorm", 0.8),
            ("sunset", "thunderstorm", "misty", 0.7),
            ("night", "snowy", "clear", 0.9),
        ]
        for f in range(18):
            seg = tour_seq[min(len(tour_seq) - 1, f // 3)]
            u = (f % 3) / 2.0
            sim = 1.5 + f * 0.22
            cdp.eval(
                f"window.__setNaHangV2TimePreset('{seg[0]}');"
                f"window.__setNaHangV2WeatherTransition('{seg[1]}', '{seg[2]}', {u:.2f});"
                f"window.__naHangV2RenderAt({sim}); true"
            )
            cdp.screenshot(tour_dir / f"f{f:03d}.png")
        w_mp4 = OUT_DIR / "phase2_8_weather_tour.mp4"
        w_contact = OUT_DIR / "phase2_8_weather_tour_contact.png"
        encode_video(tour_dir, w_mp4, w_contact, 18)
        shutil.rmtree(tour_dir, ignore_errors=True)
        print("video", w_mp4.relative_to(ROOT), "contact", w_contact.relative_to(ROOT), flush=True)

        # ------------------------------------------------------------------
        # 3. Phase 2.11 Final 6 Presets + 30 FPS Video (golden-day clear/shiny polish)
        # ------------------------------------------------------------------
        cdp.eval("window.__setNaHangV2TimePreset('day'); window.__setNaHangV2Weather('clear'); true")
        final_shots: list[Path] = []
        for preset in PRESETS:
            cdp.eval(f"window.__setNaHangV2CameraPreset('{preset}'); window.__naHangV2RenderAt(1.5); true")
            p_out = OUT_DIR / f"phase2_11_{preset}.png"
            cdp.screenshot(p_out)
            final_shots.append(p_out)
            print("captured", p_out.relative_to(ROOT), flush=True)
        f_sheet = OUT_DIR / "phase2_11_presets_sheet.png"
        make_contact_sheet(final_shots, f_sheet, cols=3)
        print("contact", f_sheet.relative_to(ROOT), flush=True)

        vid_dir = Path(tempfile.mkdtemp(prefix="nahangv2-final-"))
        cdp.eval("window.__setNaHangV2CameraPreset('overview'); true")
        for f in range(18):
            sim = 1.5 + f * 0.22
            cdp.eval(f"window.__naHangV2RenderAt({sim}); true")
            cdp.screenshot(vid_dir / f"f{f:03d}.png")
        f_mp4 = OUT_DIR / "phase2_11_video.mp4"
        f_contact = OUT_DIR / "phase2_11_video_contact.png"
        encode_video(vid_dir, f_mp4, f_contact, 18)
        shutil.rmtree(vid_dir, ignore_errors=True)
        print("video", f_mp4.relative_to(ROOT), "contact", f_contact.relative_to(ROOT), flush=True)

        bad = [c for c in cdp.console if c.startswith("[error]") or c.startswith("[exception]")]
        for c in cdp.console:
            print("console:", c[:400])
        print(f"console errors: {len(bad)}", flush=True)
        return 1 if bad else 0
    finally:
        if chrome:
            chrome.terminate()
        os.killpg(os.getpgid(vite.pid), signal.SIGTERM)
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
