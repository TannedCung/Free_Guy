#!/usr/bin/env python3
"""Phase 6 Live WebAudio + Spatial HUD Verification Harness for Na Hang 3D Map."""
from __future__ import annotations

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

ROOT = Path(__file__).resolve().parents[2]
VENV_PY = ROOT / "scripts/na_hang_v2/.venv/bin/python"

try:
    import websocket
except ImportError:
    if VENV_PY.exists() and Path(sys.executable).resolve() != VENV_PY.resolve():
        os.execv(str(VENV_PY), [str(VENV_PY), *sys.argv])
    raise

FRONTEND = ROOT / "frontend"
CHROME = shutil.which("google-chrome") or "/usr/bin/google-chrome"
OUT_PNG = ROOT / "docs/na_hang_ghibli_captures/phase6_audio_hud_proof.png"


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def wait_http(url: str, timeout: float = 60.0) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(url, timeout=2.0) as r:
                if r.status < 500:
                    return
        except Exception:
            time.sleep(0.25)
    raise TimeoutError(f"Timed out waiting for {url}")


class CDP:
    def __init__(self, ws_url: str) -> None:
        self.ws = websocket.create_connection(ws_url, timeout=60)
        self.req_id = 0
        self.errors: list[str] = []

    def call(self, method: str, params: dict | None = None) -> dict:
        self.req_id += 1
        cid = self.req_id
        self.ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            mtype = msg.get("method")
            if mtype == "Runtime.consoleAPICalled" and msg["params"].get("type") == "error":
                txt = " ".join(
                    str(a.get("value", a.get("description", "")))
                    for a in msg["params"].get("args", [])
                )
                if "favicon" not in txt.lower() and "/api/" not in txt.lower():
                    self.errors.append(txt)
            elif mtype == "Runtime.exceptionThrown":
                self.errors.append(str(msg["params"].get("exceptionDetails")))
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


def main() -> int:
    vite_port = free_port()
    vite_js = (
        "import('vite').then(async ({createServer}) => {"
        f"const s = await createServer({{ server: {{ port: {vite_port}, host: '127.0.0.1', strictPort: true, watch: {{ usePolling: true, interval: 10000 }} }} }});"
        "await s.listen();"
        "})"
    )
    vite = subprocess.Popen(
        ["node", "-e", vite_js],
        cwd=FRONTEND,
        stdin=subprocess.PIPE,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        preexec_fn=os.setsid,
    )
    profile_dir = tempfile.mkdtemp(prefix="nahang-audio-cdp-")
    chrome = None

    try:
        base_url = f"http://127.0.0.1:{vite_port}"
        wait_http(f"{base_url}/")
        dbg_port = free_port()
        chrome = subprocess.Popen(
            [
                CHROME,
                "--headless=new",
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--autoplay-policy=no-user-gesture-required",
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-webgl",
                "--ignore-gpu-blocklist",
                "--enable-unsafe-swiftshader",
                "--window-size=1360,768",
                "--remote-allow-origins=*",
                f"--remote-debugging-port={dbg_port}",
                f"--user-data-dir={profile_dir}",
                f"{base_url}/map3d?renderer=three",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            preexec_fn=os.setsid,
        )
        wait_http(f"http://127.0.0.1:{dbg_port}/json/version", 30.0)
        targets = json.loads(
            urllib.request.urlopen(f"http://127.0.0.1:{dbg_port}/json/list", timeout=5.0).read()
        )
        ws_url = next(t["webSocketDebuggerUrl"] for t in targets if t.get("type") == "page")
        cdp = CDP(ws_url)
        cdp.call("Page.enable")
        cdp.call("Runtime.enable")
        cdp.call(
            "Emulation.setDeviceMetricsOverride",
            {"width": 1360, "height": 768, "deviceScaleFactor": 1, "mobile": False},
        )

        t0 = time.time()
        while not cdp.eval_js("window.__naHangMapReady === true"):
            if time.time() - t0 > 180:
                raise TimeoutError("Timed out waiting for __naHangMapReady")
            time.sleep(0.4)

        unlocked = cdp.eval_js("window.__naHangUnlockAudio()", await_promise=True)
        assert unlocked is True, f"Expected WebAudio unlock=True, got {unlocked}"

        # Wait until all 53 .ogg Vorbis assets fetch & decode cleanly in Chromium WebAudio
        t_bank = time.time()
        while True:
            st = cdp.eval_js("window.__naHangAudioDiagnostics()")
            if st and st.get("assetBankReady") is True:
                break
            if time.time() - t_bank > 45:
                raise TimeoutError(f"Timed out waiting for AudioAssetBank .ogg decode: {st}")
            time.sleep(0.25)

        # Jump immediately to Bridge & Cafe [4] and wait for 3 real RAF ticks
        cdp.eval_js(
            """new Promise(resolve => {
              window.__naHangFlyImmediate('riverside_bridge_cafe');
              const btns = Array.from(document.querySelectorAll('button'));
              const mixerBtn = btns.find(b => b.getAttribute('title')?.includes('Audio Mixer'));
              if (mixerBtn) mixerBtn.click();
              window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', bubbles: true }));
              requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
            })""",
            await_promise=True,
        )
        time.sleep(0.6)
        bridge_diag = cdp.eval_js("window.__naHangAudioDiagnostics()")
        print("Bridge & Cafe Audio Diagnostics:", json.dumps({k: v for k, v in bridge_diag.items() if k != "emitters"}, indent=2))

        # Capture visual HUD proof screenshot
        shot = cdp.call("Page.captureScreenshot", {"format": "png"})
        OUT_PNG.parent.mkdir(parents=True, exist_ok=True)
        OUT_PNG.write_bytes(base64.b64decode(shot["data"]))

        # Jump immediately to Spillway [2] and step 4 RAF ticks to verify cascadeRoarProximity rises sharply
        cdp.eval_js(
            """new Promise(resolve => {
              window.__naHangFlyImmediate('dam_spillway');
              requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
            })""",
            await_promise=True,
        )
        spillway_diag = cdp.eval_js("window.__naHangAudioDiagnostics()")
        print("Spillway Audio Diagnostics:", json.dumps({k: v for k, v in spillway_diag.items() if k != "emitters"}, indent=2))

        assert bridge_diag["contextState"] == "running"
        assert bridge_diag["unlocked"] is True
        assert bridge_diag["assetBankReady"] is True
        assert bridge_diag["assetBankTotalCount"] == 61
        assert bridge_diag["assetBankLoadedCount"] >= 17
        assert bridge_diag["musicUsingAsset"] is True
        assert bridge_diag["musicAssetId"] == "bgm_nahang_signature_theme"
        assert 4 <= bridge_diag["activeSpatialVoices"] <= 36
        assert spillway_diag["cascadeRoarProximity"] > bridge_diag["cascadeRoarProximity"]

        # Click the new `✨ Signature` HUD button and verify `musicMode == 'signature_theme'` & `musicSuite == 'signature_theme'`
        clicked_sig = cdp.eval_js(
            """new Promise(resolve => {
              const btns = Array.from(document.querySelectorAll('button'));
              const sigBtn = btns.find(b => b.textContent?.includes('Signature'));
              if (sigBtn) sigBtn.click();
              requestAnimationFrame(() => requestAnimationFrame(() => resolve(Boolean(sigBtn))));
            })""",
            await_promise=True,
        )
        assert clicked_sig is True, "Expected ✨ Signature button in Audio Mixer HUD"
        sig_diag = cdp.eval_js("window.__naHangAudioDiagnostics()")
        assert sig_diag["musicMode"] == "signature_theme", f"Expected signature_theme mode, got {sig_diag}"
        assert sig_diag["musicSuite"] == "signature_theme", f"Expected signature_theme suite, got {sig_diag}"
        assert sig_diag["musicAssetId"] == "bgm_nahang_signature_theme"
        assert not cdp.errors, f"Unexpected runtime errors: {cdp.errors}"
        print(f"SUCCESS: Phase 6 live WebAudio + HUD check passed! Proof saved to {OUT_PNG}")
        return 0
    finally:
        for proc in (chrome, vite):
            if proc and proc.poll() is None:
                try:
                    os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
                except Exception:
                    pass
        shutil.rmtree(profile_dir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
