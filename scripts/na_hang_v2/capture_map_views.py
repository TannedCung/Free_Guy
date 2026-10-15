#!/usr/bin/env python3
"""Na Hang V2 — automated visual verification (6 diagnostic presets + 30 FPS video).

* Binds an exclusive free port (socket.bind(("127.0.0.1", 0))) and launches Vite with --strictPort.
* Drives headless Chrome (ANGLE/SwiftShader WebGL) over the DevTools protocol so frames are captured only
  after `window.__naHangV2MapReady === true`, at exact simulation times via `__naHangV2RenderAt(t)`.
* Video: 48 WebGL keyframes at simTime = 1.5 + f * 0.22 s, interpolated to 30 FPS with ffmpeg minterpolate.

Usage:
  scripts/na_hang_v2/.venv/bin/python scripts/na_hang_v2/capture_map_views.py --stage phase2_1 [--video] \
      [--presets overview,dam] [--query "weather=rain&time=sunset"] [--size 1360x768]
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

ROOT = Path(__file__).resolve().parents[2]
FRONTEND = ROOT / "frontend"
OUT_DIR = ROOT / "docs/na_hang_v2_captures"
PRESETS = ["overview", "dam", "village", "spillway", "lakeside", "valley"]
CHROME = shutil.which("google-chrome") or "/usr/bin/google-chrome"


def free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def wait_http(url: str, timeout: float) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            urllib.request.urlopen(url, timeout=2)
            return
        except Exception:
            time.sleep(0.4)
    raise TimeoutError(url)


class CDP:
    def __init__(self, ws_url: str):
        self.ws = websocket.create_connection(ws_url, timeout=600, suppress_origin=True)
        self.i = 0
        self.console: list[str] = []

    def call(self, method: str, params: dict | None = None) -> dict:
        self.i += 1
        my = self.i
        self.ws.send(json.dumps({"id": my, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("method") == "Runtime.consoleAPICalled":
                args = msg["params"].get("args", [])
                self.console.append(f"[{msg['params'].get('type')}] " + " ".join(str(a.get("value", a.get("description", ""))) for a in args))
            elif msg.get("method") == "Runtime.exceptionThrown":
                self.console.append("[exception] " + json.dumps(msg["params"]["exceptionDetails"].get("exception", {}).get("description", msg["params"]))[:600])
            if msg.get("id") == my:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})

    def eval(self, expr: str, await_promise: bool = False):
        r = self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": await_promise})
        if "exceptionDetails" in r:
            raise RuntimeError(r["exceptionDetails"])
        return r.get("result", {}).get("value")

    def screenshot(self, path: Path) -> None:
        r = self.call("Page.captureScreenshot", {"format": "png"})
        path.write_bytes(base64.b64decode(r["data"]))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stage", required=True)
    ap.add_argument("--presets", default=",".join(PRESETS))
    ap.add_argument("--video", action="store_true")
    ap.add_argument("--video-preset", default="overview")
    ap.add_argument("--video-frames", type=int, default=48)
    ap.add_argument("--query", default="")
    ap.add_argument("--size", default="1360x768")
    ap.add_argument("--t", type=float, default=1.5)
    ap.add_argument("--eval", default="", help="JS evaluated after ready, before captures")
    ap.add_argument("--cams", default="", help="extra named shots: name:px,py,pz,tx,ty,tz;name2:...")
    args = ap.parse_args()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    w, h = (int(v) for v in args.size.split("x"))

    vite_port = free_port()
    vite = subprocess.Popen(["npx", "vite", "--port", str(vite_port), "--strictPort", "--host", "127.0.0.1"], cwd=FRONTEND,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, preexec_fn=os.setsid)
    chrome = None
    profile = tempfile.mkdtemp(prefix="nahangv2-chrome-")
    errors = 0
    try:
        wait_http(f"http://127.0.0.1:{vite_port}/", 60)
        dbg_port = free_port()
        chrome = subprocess.Popen([CHROME, "--headless=new", "--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader",
                                   "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader", f"--window-size={w},{h}",
                                   f"--remote-debugging-port={dbg_port}", f"--user-data-dir={profile}", "about:blank"],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        wait_http(f"http://127.0.0.1:{dbg_port}/json/version", 30)
        targets = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{dbg_port}/json").read())
        page = next(t for t in targets if t["type"] == "page")
        cdp = CDP(page["webSocketDebuggerUrl"])
        cdp.call("Runtime.enable")
        cdp.call("Page.enable")
        cdp.call("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": False})
        q = f"&{args.query}" if args.query else ""
        url = f"http://127.0.0.1:{vite_port}/map3d-v2?capture=1&t={args.t}&preset=overview{q}"
        cdp.call("Page.navigate", {"url": url})
        t0 = time.time()
        while not cdp.eval("window.__naHangV2MapReady === true"):
            if time.time() - t0 > 420:
                raise TimeoutError("map never became ready")
            time.sleep(1.0)
        print(f"ready in {time.time() - t0:.1f}s")
        if args.eval:
            print("eval ->", cdp.eval(args.eval, await_promise=True))
        for preset in [p for p in args.presets.split(",") if p]:
            cdp.eval(f"window.__setNaHangV2CameraPreset('{preset}'); window.__naHangV2RenderAt({args.t}); true")
            time.sleep(0.3)
            path = OUT_DIR / f"{args.stage}_{preset}.png"
            cdp.screenshot(path)
            print("captured", path.relative_to(ROOT))
        for shot in [c for c in args.cams.split(";") if c]:
            nm, vals = shot.split(":")
            cdp.eval(f"window.__naHangV2SetCamera({vals}); window.__naHangV2RenderAt({args.t}); true")
            time.sleep(0.3)
            path = OUT_DIR / f"{args.stage}_{nm}.png"
            cdp.screenshot(path)
            print("captured", path.relative_to(ROOT))
        if args.video:
            frames_dir = Path(tempfile.mkdtemp(prefix="nahangv2-frames-"))
            cdp.eval(f"window.__setNaHangV2CameraPreset('{args.video_preset}'); true")
            for f in range(args.video_frames):
                sim = 1.5 + f * 0.22
                cdp.eval(f"window.__naHangV2RenderAt({sim}); true")
                cdp.screenshot(frames_dir / f"f{f:03d}.png")
            mp4 = OUT_DIR / f"{args.stage}_video.mp4"
            subprocess.run(["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-framerate", str(1 / 0.22 * 1.0), "-i", str(frames_dir / "f%03d.png"),
                            "-vf", "minterpolate=fps=30:mi_mode=blend,format=yuv420p", str(mp4)], stdin=subprocess.DEVNULL, check=True)
            # keep a contact sheet of keyframes for read_file inspection
            sheet = OUT_DIR / f"{args.stage}_video_contact.png"
            subprocess.run(["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-i", str(mp4), "-vf", "select='not(mod(n\\,24))',scale=453:-1,tile=3x3", "-frames:v", "1", str(sheet)], stdin=subprocess.DEVNULL, check=True)
            print("video", mp4.relative_to(ROOT), "contact", sheet.relative_to(ROOT))
            shutil.rmtree(frames_dir, ignore_errors=True)
        bad = [c for c in cdp.console if c.startswith("[error]") or c.startswith("[exception]")]
        for c in cdp.console:
            print("console:", c[:400])
        errors = len(bad)
        print(f"console errors: {errors}")
    finally:
        if chrome:
            chrome.terminate()
        os.killpg(os.getpgid(vite.pid), signal.SIGTERM)
        shutil.rmtree(profile, ignore_errors=True)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
