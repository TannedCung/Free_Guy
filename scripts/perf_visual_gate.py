#!/usr/bin/env python3
"""Zero-Visual-Loss SSIM/PSNR Parity Gate & Live FPS Benchmark Harness for Free Guy 3D.

Uses ONLY Python 3 stdlib + PIL (Pillow) + numpy + local Google Chrome (via RFC 6455 CDP),
serving the production build (`apps/web/dist`) through `npx vite preview` on an ephemeral port
so React `<StrictMode>` double-mounts and Vite HMR never distort timings.

Usage:
  # 1. Capture golden 5-view HIGH baseline screenshots + baseline timings on unmodified build:
  python3 scripts/perf_visual_gate.py --capture-baseline /tmp/baseline_wave3 --bench-fps

  # 2. After an optimization, verify >= 99.5% visual parity AND measure FPS speedup:
  python3 scripts/perf_visual_gate.py --compare /tmp/baseline_wave3 --bench-fps

  # 3. Unity 6 Web smoke + live FPS check:
  python3 scripts/perf_visual_gate.py --unity-smoke
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import math
import os
import shutil
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
WEB_DIR = ROOT / "apps/web"

# 5 canonical frozen-clock HIGH views (1280x720, DPR=1, window.__naHangRenderAt(6.0))
CANONICAL_VIEWS: list[dict[str, Any]] = [
    {
        "id": "01_overview_day",
        "label": "Overview Valley (Day / Sunny Breeze)",
        "diurnal": "day",
        "weather": "sunny_breeze",
        "preset": "overview",
        "sim_time": 6.0,
    },
    {
        "id": "02_water_spillway",
        "label": "CFRD Dam & Spillway Water (Day / Sunny Breeze)",
        "diurnal": "day",
        "weather": "sunny_breeze",
        "preset": "dam_spillway",
        "sim_time": 6.0,
    },
    {
        "id": "03_forest_closeup",
        "label": "Forest Grove & Meadow Close-Up (Day / Sunny Breeze)",
        "diurnal": "day",
        "weather": "sunny_breeze",
        "camera": (-145.0, 58.0, 225.0, -95.0, 48.0, 155.0),
        "sim_time": 6.0,
    },
    {
        "id": "04_village_characters",
        "label": "Tay Craft Village & Characters (Day / Sunny Breeze)",
        "diurnal": "day",
        "weather": "sunny_breeze",
        "preset": "tay_foothill_terraces",
        "sim_time": 6.0,
    },
    {
        "id": "05_night_bloom_lanterns",
        "label": "Powerhouse & Nocturnal Lantern Bloom (Night / Clear)",
        "diurnal": "night",
        "weather": "clear",
        "preset": "powerhouse_grid",
        "sim_time": 6.0,
    },
]

BENCH_CAMERAS: list[dict[str, str]] = [
    {"id": "overview", "preset": "overview"},
    {"id": "gameplay_village", "preset": "tay_foothill_terraces"},
]

# Inject before page scripts run to instrument rAF duration & WebGL sync probe cleanly
RAF_INSTRUMENTATION_JS = r"""
(() => {
  if (window.__fgPerfHooked) return;
  window.__fgPerfHooked = true;
  let capturedGl = null;
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, attrs) {
    const ctx = origGetContext.apply(this, arguments);
    if ((type === 'webgl2' || type === 'webgl') && ctx && !capturedGl) {
      capturedGl = ctx;
    }
    return ctx;
  };
  const syncPx = new Uint8Array(4);
  const state = {
    collecting: false,
    syncReadPixels: false,
    targetFrames: 0,
    warmupLeft: 0,
    lastRafStart: 0,
    rafDeltas: [],
    jsTimes: [],
    syncTimes: [],
    done: false,
  };
  window.__fgPerfBench = {
    start(warmupFrames, measureFrames, syncReadPixels) {
      state.collecting = true;
      state.syncReadPixels = Boolean(syncReadPixels);
      state.warmupLeft = Math.max(0, warmupFrames | 0);
      state.targetFrames = Math.max(1, measureFrames | 0);
      state.lastRafStart = 0;
      state.rafDeltas = [];
      state.jsTimes = [];
      state.syncTimes = [];
      state.done = false;
    },
    poll() {
      return {
        done: state.done,
        collected: state.rafDeltas.length,
        target: state.targetFrames,
        warmupLeft: state.warmupLeft,
      };
    },
    result() {
      return {
        rafDeltas: state.rafDeltas.slice(),
        jsTimes: state.jsTimes.slice(),
        syncTimes: state.syncTimes.slice(),
        hasGl: Boolean(capturedGl),
      };
    },
  };
  const origRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => {
    return origRaf((ts) => {
      if (!state.collecting || state.done) {
        cb(ts);
        return;
      }
      const t0 = performance.now();
      const delta = state.lastRafStart > 0 ? t0 - state.lastRafStart : 0;
      state.lastRafStart = t0;
      cb(ts);
      const t1 = performance.now();
      let syncMs = 0;
      if (state.syncReadPixels && capturedGl) {
        const ts0 = performance.now();
        try {
          capturedGl.readPixels(0, 0, 1, 1, capturedGl.RGBA, capturedGl.UNSIGNED_BYTE, syncPx);
        } catch (_e) {}
        syncMs = performance.now() - ts0;
      }
      if (state.warmupLeft > 0) {
        state.warmupLeft -= 1;
        return;
      }
      if (delta > 0) {
        state.rafDeltas.push(delta);
        state.jsTimes.push(t1 - t0);
        state.syncTimes.push(syncMs);
        if (state.rafDeltas.length >= state.targetFrames) {
          state.collecting = false;
          state.done = true;
        }
      }
    });
  };
})();
"""


def find_chrome() -> str:
    for cand in ("google-chrome", "chromium", "chromium-browser", "/usr/bin/google-chrome"):
        found = shutil.which(cand) if not cand.startswith("/") else (cand if Path(cand).exists() else None)
        if found:
            return found
    raise FileNotFoundError("Could not find google-chrome or chromium in PATH")


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def wait_http(url: str, timeout: float = 45.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2.0):
                return
        except Exception:
            time.sleep(0.25)
    raise TimeoutError(f"Timed out waiting for HTTP endpoint: {url}")


class MinimalCDPClient:
    """Zero-dependency RFC 6455 WebSocket client for Chrome DevTools Protocol."""

    def __init__(self, ws_url: str, timeout: float = 300.0) -> None:
        parsed = urllib.parse.urlparse(ws_url)
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or 80
        path = parsed.path or "/"
        if parsed.query:
            path += f"?{parsed.query}"

        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.sock.settimeout(timeout)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        req = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}:{port}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode("ascii"))

        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise ConnectionError("EOF during WebSocket handshake")
            buf += chunk
        header_bytes, self._rx_buf = buf.split(b"\r\n\r\n", 1)
        header_text = header_bytes.decode("latin1")
        if " 101 " not in header_text.splitlines()[0]:
            raise ConnectionError(f"WebSocket handshake failed: {header_text.splitlines()[0]}")
        expected_accept = base64.b64encode(
            hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode("ascii")).digest()
        ).decode("ascii")
        if expected_accept not in header_text:
            raise ConnectionError("Invalid Sec-WebSocket-Accept from Chrome CDP")

        self.req_id = 0
        self.console_logs: list[str] = []
        self.errors: list[str] = []

    def close(self) -> None:
        try:
            self._send_frame(0x8, b"")
        except Exception:
            pass
        try:
            self.sock.close()
        except Exception:
            pass

    def _recv_exact(self, n: int) -> bytes:
        while len(self._rx_buf) < n:
            chunk = self.sock.recv(max(65536, n - len(self._rx_buf)))
            if not chunk:
                raise ConnectionError("Unexpected EOF from Chrome CDP WebSocket")
            self._rx_buf += chunk
        out = self._rx_buf[:n]
        self._rx_buf = self._rx_buf[n:]
        return out

    def _send_frame(self, opcode: int, payload: bytes) -> None:
        mask_key = os.urandom(4)
        length = len(payload)
        first = 0x80 | (opcode & 0x0F)
        if length < 126:
            header = struct.pack("!BB", first, 0x80 | length)
        elif length < 65536:
            header = struct.pack("!BBH", first, 0x80 | 126, length)
        else:
            header = struct.pack("!BBQ", first, 0x80 | 127, length)
        masked = bytes(b ^ mask_key[i & 3] for i, b in enumerate(payload))
        self.sock.sendall(header + mask_key + masked)

    def _recv_message(self) -> str:
        fragments: list[bytes] = []
        while True:
            b1, b2 = self._recv_exact(2)
            fin = (b1 & 0x80) != 0
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            length = b2 & 0x7F
            if length == 126:
                (length,) = struct.unpack("!H", self._recv_exact(2))
            elif length == 127:
                (length,) = struct.unpack("!Q", self._recv_exact(8))
            mask_key = self._recv_exact(4) if masked else b""
            payload = self._recv_exact(length)
            if masked:
                payload = bytes(b ^ mask_key[i & 3] for i, b in enumerate(payload))

            if opcode == 0x9:  # Ping -> Pong
                self._send_frame(0xA, payload)
                continue
            if opcode == 0xA:  # Pong
                continue
            if opcode == 0x8:  # Close
                raise ConnectionError("Chrome CDP WebSocket closed")
            fragments.append(payload)
            if fin:
                return b"".join(fragments).decode("utf-8")

    def call(self, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        self.req_id += 1
        cid = self.req_id
        body = json.dumps({"id": cid, "method": method, "params": params or {}}).encode("utf-8")
        self._send_frame(0x1, body)
        while True:
            msg = json.loads(self._recv_message())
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
                exc = (
                    detail.get("exception", {}).get("description")
                    or detail.get("text")
                    or str(detail)
                )
                entry = f"[exception] {exc}"
                self.console_logs.append(entry)
                self.errors.append(entry)
            if msg.get("id") == cid:
                if "error" in msg:
                    raise RuntimeError(f"CDP {method} failed: {msg['error']}")
                return msg.get("result", {})

    def eval_js(self, expr: str, await_promise: bool = False) -> Any:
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


# ---------------------------------------------------------------------------
# Pure NumPy Wang-Bovik SSIM (11x11 Gaussian window) + PSNR / MAE / p99 / >8
# ---------------------------------------------------------------------------
def _gaussian_kernel_1d(size: int = 11, sigma: float = 1.5) -> np.ndarray:
    half = size // 2
    x = np.arange(-half, half + 1, dtype=np.float64)
    k = np.exp(-(x * x) / (2.0 * sigma * sigma))
    return k / np.sum(k)


def _convolve_separable_2d(img: np.ndarray, kernel: np.ndarray) -> np.ndarray:
    """Separable 2D reflection-padded convolution in pure NumPy (zero SciPy dep)."""
    r = len(kernel) // 2
    padded_x = np.pad(img, ((0, 0), (r, r)), mode="reflect")
    h, w = img.shape
    tmp = np.zeros((h, w), dtype=np.float64)
    for i, weight in enumerate(kernel):
        tmp += weight * padded_x[:, i : i + w]
    padded_y = np.pad(tmp, ((r, r), (0, 0)), mode="reflect")
    out = np.zeros((h, w), dtype=np.float64)
    for i, weight in enumerate(kernel):
        out += weight * padded_y[i : i + h, :]
    return out


def _ssim_2d(a: np.ndarray, b: np.ndarray, kernel: np.ndarray) -> float:
    c1 = (0.01 * 255.0) ** 2
    c2 = (0.03 * 255.0) ** 2
    mu_a = _convolve_separable_2d(a, kernel)
    mu_b = _convolve_separable_2d(b, kernel)
    mu_a2 = mu_a * mu_a
    mu_b2 = mu_b * mu_b
    mu_ab = mu_a * mu_b

    sigma_a2 = np.maximum(0.0, _convolve_separable_2d(a * a, kernel) - mu_a2)
    sigma_b2 = np.maximum(0.0, _convolve_separable_2d(b * b, kernel) - mu_b2)
    sigma_ab = _convolve_separable_2d(a * b, kernel) - mu_ab

    num = (2.0 * mu_ab + c1) * (2.0 * sigma_ab + c2)
    den = (mu_a2 + mu_b2 + c1) * (sigma_a2 + sigma_b2 + c2)
    return float(np.mean(num / den))


def compute_image_parity(base_path: Path, cand_path: Path) -> dict[str, float]:
    img_a = np.asarray(Image.open(base_path).convert("RGB"), dtype=np.float64)
    img_b = np.asarray(Image.open(cand_path).convert("RGB"), dtype=np.float64)
    if img_a.shape != img_b.shape:
        raise ValueError(f"Resolution mismatch: {img_a.shape} vs {img_b.shape}")

    diff = np.abs(img_a - img_b)
    mae = float(np.mean(diff))
    mse = float(np.mean(diff * diff))
    psnr_db = 99.99 if mse <= 1e-12 else float(10.0 * math.log10((255.0 * 255.0) / mse))

    max_ch_diff = np.max(diff, axis=2)
    p99_delta = float(np.percentile(max_ch_diff, 99.0))
    pct_gt_8 = float(np.mean(max_ch_diff > 8.0) * 100.0)

    kernel = _gaussian_kernel_1d(11, 1.5)
    luma_a = 0.299 * img_a[:, :, 0] + 0.587 * img_a[:, :, 1] + 0.114 * img_a[:, :, 2]
    luma_b = 0.299 * img_b[:, :, 0] + 0.587 * img_b[:, :, 1] + 0.114 * img_b[:, :, 2]
    ssim_luma = _ssim_2d(luma_a, luma_b, kernel)
    ssim_rgb = min(
        _ssim_2d(img_a[:, :, 0], img_b[:, :, 0], kernel),
        _ssim_2d(img_a[:, :, 1], img_b[:, :, 1], kernel),
        _ssim_2d(img_a[:, :, 2], img_b[:, :, 2], kernel),
    )
    ssim = min(ssim_luma, ssim_rgb)
    return {
        "ssim": round(ssim, 6),
        "ssim_luma": round(ssim_luma, 6),
        "ssim_rgb_min": round(ssim_rgb, 6),
        "psnr_db": round(psnr_db, 3),
        "mae": round(mae, 4),
        "p99_delta": round(p99_delta, 3),
        "pct_gt_8": round(pct_gt_8, 4),
    }


def save_diff_sheet(
    base_path: Path, cand_path: Path, out_path: Path, title: str, metrics: dict[str, float]
) -> None:
    im_a = Image.open(base_path).convert("RGB")
    im_b = Image.open(cand_path).convert("RGB")
    arr_a = np.asarray(im_a, dtype=np.float32)
    arr_b = np.asarray(im_b, dtype=np.float32)
    amp = np.clip(np.abs(arr_a - arr_b) * 10.0, 0, 255).astype(np.uint8)
    im_diff = Image.fromarray(amp, mode="RGB")

    tile_w, tile_h = 640, 360
    header_h = 34
    sheet = Image.new("RGB", (tile_w * 3, header_h + tile_h), (18, 22, 27))
    draw = ImageDraw.Draw(sheet)
    summary = (
        f"{title} | SSIM={metrics['ssim']:.5f} PSNR={metrics['psnr_db']:.2f}dB "
        f"MAE={metrics['mae']:.3f} p99={metrics['p99_delta']:.1f} >8={metrics['pct_gt_8']:.3f}%"
    )
    draw.text((10, 9), summary, fill=(248, 214, 138))
    for idx, (lbl, im) in enumerate(
        [("BASELINE", im_a), ("CANDIDATE", im_b), ("10x ABS DIFF HEATMAP", im_diff)]
    ):
        resized = im.resize((tile_w, tile_h), Image.Resampling.BILINEAR)
        sheet.paste(resized, (idx * tile_w, header_h))
        draw.rectangle([idx * tile_w, header_h, idx * tile_w + 185, header_h + 22], fill=(12, 16, 20))
        draw.text((idx * tile_w + 8, header_h + 5), lbl, fill=(240, 234, 220))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)


def wait_js_truthy(cdp: MinimalCDPClient, expr: str, timeout: float = 180.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        if cdp.eval_js(expr):
            return
        time.sleep(0.35)
    raise TimeoutError(
        f"Timed out waiting for `{expr}`; recent logs={cdp.console_logs[-8:]}"
    )


def capture_canonical_views(
    cdp: MinimalCDPClient, base_url: str, out_dir: Path, width: int, height: int
) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    cdp.call(
        "Emulation.setDeviceMetricsOverride",
        {"width": width, "height": height, "deviceScaleFactor": 1, "mobile": False},
    )
    url = f"{base_url}/map3d?renderer=three&capture=1&quality=high"
    cdp.call("Page.navigate", {"url": url})
    wait_js_truthy(cdp, "window.__naHangMapReady === true", timeout=240.0)

    view_records: dict[str, Any] = {}
    for view in CANONICAL_VIEWS:
        vid = view["id"]
        diurnal = view["diurnal"]
        weather = view["weather"]
        sim_t = view["sim_time"]
        if "preset" in view:
            pose_js = f"window.__naHangSetPreset({json.dumps(view['preset'])});"
        else:
            px, py, pz, tx, ty, tz = view["camera"]
            pose_js = f"window.__naHangSetCamera({px}, {py}, {pz}, {tx}, {ty}, {tz});"

        render_js = (
            f"window.__naHangSetAtmosphere({json.dumps(diurnal)}, {json.dumps(weather)}, true);"
            f"{pose_js}"
            f"window.__naHangRenderAt({sim_t});"
            f"true"
        )
        cdp.eval_js(render_js)
        time.sleep(0.18)

        debug_snap = cdp.eval_js(
            """(() => {
              const d = window.__naHangDebug;
              if (!d) return null;
              return {
                rendererCalls: d.rendererCalls,
                rendererTriangles: d.rendererTriangles,
                pixelRatio: d.pixelRatio,
                useHardwareMsaa: d.useHardwareMsaa,
                postComposerActive: d.postComposerActive,
                postBloomStrength: d.postBloomStrength,
                grassTuftCount: d.grassTuftCount,
                detailTotalCount: d.detailTotalCount,
                vfx: d.vfx,
              };
            })()"""
        )

        png_path = out_dir / f"{vid}.png"
        cdp.screenshot(png_path)
        view_records[vid] = {
            "label": view["label"],
            "file": png_path.name,
            "debug": debug_snap,
        }
        calls = debug_snap.get("rendererCalls") if isinstance(debug_snap, dict) else "?"
        tris = debug_snap.get("rendererTriangles") if isinstance(debug_snap, dict) else "?"
        print(f"  [capture] {vid}: {calls} DC, {tris} tris -> {png_path}")

    return view_records


def _summarize_ms(samples: list[float]) -> dict[str, float]:
    if not samples:
        return {"mean_ms": 0.0, "p50_ms": 0.0, "p95_ms": 0.0, "p99_ms": 0.0, "fps": 0.0}
    arr = np.asarray(samples, dtype=np.float64)
    mean_ms = float(np.mean(arr))
    return {
        "mean_ms": round(mean_ms, 2),
        "p50_ms": round(float(np.percentile(arr, 50.0)), 2),
        "p95_ms": round(float(np.percentile(arr, 95.0)), 2),
        "p99_ms": round(float(np.percentile(arr, 99.0)), 2),
        "fps": round(1000.0 / mean_ms, 2) if mean_ms > 0 else 0.0,
    }


def benchmark_live_fps(
    cdp: MinimalCDPClient,
    base_url: str,
    width: int,
    height: int,
    dpr: float,
    quality: str,
    warmup_frames: int,
    bench_frames: int,
    sync_readpixels: bool,
) -> dict[str, Any]:
    cdp.call(
        "Emulation.setDeviceMetricsOverride",
        {"width": width, "height": height, "deviceScaleFactor": dpr, "mobile": False},
    )
    url = f"{base_url}/map3d?renderer=three&quality={quality}"
    cdp.call("Page.navigate", {"url": url})
    wait_js_truthy(cdp, "window.__naHangMapReady === true", timeout=240.0)

    results: dict[str, Any] = {}
    for cam in BENCH_CAMERAS:
        cid = cam["id"]
        preset = cam["preset"]
        cdp.eval_js(
            f"window.__naHangFlyImmediate({json.dumps(preset)});"
            f"window.__fgPerfBench.start({warmup_frames}, {bench_frames}, {'true' if sync_readpixels else 'false'});"
            f"true"
        )
        deadline = time.time() + 180.0
        while time.time() < deadline:
            poll = cdp.eval_js("window.__fgPerfBench.poll()")
            if poll and poll.get("done"):
                break
            time.sleep(0.2)
        else:
            raise TimeoutError(f"FPS benchmark timed out on camera '{cid}'")

        raw = cdp.eval_js("window.__fgPerfBench.result()")
        debug_snap = cdp.eval_js(
            """(() => {
              const d = window.__naHangDebug;
              if (!d) return null;
              return {
                rendererCalls: d.rendererCalls,
                rendererTriangles: d.rendererTriangles,
                pixelRatio: d.pixelRatio,
                useHardwareMsaa: d.useHardwareMsaa,
                postComposerActive: d.postComposerActive,
              };
            })()"""
        )

        raf_stats = _summarize_ms(raw.get("rafDeltas", []))
        js_stats = _summarize_ms(raw.get("jsTimes", []))
        sync_stats = _summarize_ms(raw.get("syncTimes", []))
        gpu_wait_samples = [
            max(0.0, d - j)
            for d, j in zip(raw.get("rafDeltas", []), raw.get("jsTimes", []))
        ]
        gpu_wait_stats = _summarize_ms(gpu_wait_samples)
        results[cid] = {
            "preset": preset,
            "frames": len(raw.get("rafDeltas", [])),
            "frame": raf_stats,
            "js_cpu": js_stats,
            "gpu_wait": gpu_wait_stats,
            "gl_readpixels_sync": sync_stats,
            "debug": debug_snap,
        }
        print(
            f"  [fps] {cid:18s}: mean={raf_stats['mean_ms']:6.1f}ms "
            f"(p50={raf_stats['p50_ms']:6.1f} p95={raf_stats['p95_ms']:6.1f} p99={raf_stats['p99_ms']:6.1f} ms | "
            f"{raf_stats['fps']:5.2f} FPS) | js={js_stats['mean_ms']:5.1f}ms | "
            f"readPxSync={sync_stats['mean_ms']:5.1f}ms | "
            f"{debug_snap.get('rendererCalls') if debug_snap else '?'} DC, "
            f"{debug_snap.get('rendererTriangles') if debug_snap else '?'} tris"
        )
    return results


def run_unity_smoke(
    cdp: MinimalCDPClient, base_url: str, width: int, height: int, quality: str
) -> dict[str, Any]:
    cdp.errors.clear()
    cdp.console_logs.clear()
    cdp.call(
        "Emulation.setDeviceMetricsOverride",
        {"width": width, "height": height, "deviceScaleFactor": 1, "mobile": False},
    )
    url = f"{base_url}/map3d?renderer=unity&quality={quality}"
    cdp.call("Page.navigate", {"url": url})

    deadline = time.time() + 90.0
    status = "timeout"
    while time.time() < deadline:
        probe = cdp.eval_js(
            """(() => {
              const inst = Boolean(window.__freeGuyUnityInstance);
              const missing = Boolean(document.querySelector('[data-testid="unity-missing-bundle"]'));
              const errEl = document.querySelector('[data-testid="unity-error-card"]');
              const pill = document.querySelector('[data-testid="unity-telemetry-pill"]')?.textContent || '';
              return { inst, missing, err: errEl ? errEl.textContent : '', pill };
            })()"""
        )
        if probe:
            if probe.get("inst"):
                status = "ready"
                break
            if probe.get("missing"):
                status = "missing_bundle"
                break
            if probe.get("err"):
                status = f"error: {probe['err']}"
                break
        time.sleep(0.5)

    fps_summary: dict[str, float] | None = None
    if status == "ready":
        cdp.eval_js("window.__fgPerfBench.start(5, 15, false); true")
        end_t = time.time() + 45.0
        while time.time() < end_t:
            p = cdp.eval_js("window.__fgPerfBench.poll()")
            if p and p.get("done"):
                break
            time.sleep(0.25)
        raw = cdp.eval_js("window.__fgPerfBench.result()")
        fps_summary = _summarize_ms(raw.get("rafDeltas", []))

    pill_text = cdp.eval_js(
        "document.querySelector('[data-testid=\"unity-telemetry-pill\"]')?.textContent || ''"
    )
    res = {
        "status": status,
        "telemetry_pill": pill_text,
        "frame": fps_summary,
        "error_count": len(cdp.errors),
        "errors": cdp.errors[:10],
    }
    print(f"  [unity-smoke] status={status} pill={pill_text!r} errors={len(cdp.errors)} fps={fps_summary}")
    return res


def main() -> int:
    ap = argparse.ArgumentParser(description="Zero-Visual-Loss SSIM/PSNR + Live FPS Gate")
    ap.add_argument("--capture-baseline", type=Path, help="Capture golden 5-view baseline into this dir")
    ap.add_argument("--compare", type=Path, help="Compare current build against golden baseline dir")
    ap.add_argument("--candidate-dir", type=Path, help="Optional dir to save candidate PNGs/diffs")
    ap.add_argument("--bench-fps", action="store_true", help="Measure live interactive FPS & readPixels sync")
    ap.add_argument("--unity-smoke", action="store_true", help="Smoke-test Unity 6 Web route for errors & FPS")
    ap.add_argument("--quality", choices=["fast", "balanced", "high"], default="high")
    ap.add_argument("--size", default="1280x720")
    ap.add_argument("--dpr", type=float, default=1.0, help="Device pixel ratio for --bench-fps")
    ap.add_argument("--hw-gpu", action="store_true", help="Use native hardware GPU instead of SwiftShader")
    ap.add_argument("--warmup-frames", type=int, default=0, help="Override warmup frames (default: 8 SW / 90 HW)")
    ap.add_argument("--bench-frames", type=int, default=0, help="Override measured frames (default: 16 SW / 180 HW)")
    ap.add_argument("--no-sync-readpixels", action="store_true", help="Disable 1x1 gl.readPixels sync probe")
    ap.add_argument("--base-url", default="", help="Optional running vite preview URL")
    ap.add_argument("--min-ssim", type=float, default=0.995)
    ap.add_argument("--min-psnr", type=float, default=42.0)
    ap.add_argument("--max-mae", type=float, default=0.8)
    ap.add_argument("--max-p99", type=float, default=6.0)
    ap.add_argument("--max-pct-gt-8", type=float, default=0.15)
    ap.add_argument("--save-diffs", action="store_true", help="Always save diff heatmaps even on PASS")
    args = ap.parse_args()

    if not (args.capture_baseline or args.compare or args.bench_fps or args.unity_smoke):
        ap.error("Specify at least one of --capture-baseline, --compare, --bench-fps, or --unity-smoke")

    w, h = (int(x) for x in args.size.lower().split("x"))
    warmup_frames = args.warmup_frames or (90 if args.hw_gpu else 8)
    bench_frames = args.bench_frames or (180 if args.hw_gpu else 16)

    if not args.base_url and not (WEB_DIR / "dist" / "index.html").exists():
        print("ERROR: apps/web/dist/index.html missing. Run `cd apps/web && npm run build` first.", file=sys.stderr)
        return 2

    vite_proc: subprocess.Popen[bytes] | None = None
    chrome_proc: subprocess.Popen[bytes] | None = None
    cdp: MinimalCDPClient | None = None
    profile_dir = tempfile.mkdtemp(prefix="fg-perf-gate-chrome-")
    temp_cand_dir: Path | None = None

    try:
        if args.base_url:
            base_url = args.base_url.rstrip("/")
        else:
            vite_port = free_port()
            vite_env = os.environ.copy()
            vite_env["VITE_HTTPS"] = "0"
            vite_proc = subprocess.Popen(
                ["npx", "vite", "preview", "--port", str(vite_port), "--strictPort", "--host", "127.0.0.1"],
                cwd=WEB_DIR,
                env=vite_env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                preexec_fn=os.setsid,
            )
            base_url = f"http://127.0.0.1:{vite_port}"
            wait_http(f"{base_url}/", timeout=45.0)

        chrome_bin = find_chrome()
        dbg_port = free_port()
        chrome_args = [
            chrome_bin,
            "--headless=new",
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--enable-webgl",
            "--ignore-gpu-blocklist",
            "--autoplay-policy=no-user-gesture-required",
            f"--window-size={w},{h}",
            f"--remote-debugging-port={dbg_port}",
            f"--user-data-dir={profile_dir}",
        ]
        if args.hw_gpu:
            chrome_args.extend(["--enable-unsafe-webgpu"])
        else:
            chrome_args.extend(
                ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
            )
        chrome_args.append("about:blank")

        chrome_proc = subprocess.Popen(
            chrome_args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        )
        wait_http(f"http://127.0.0.1:{dbg_port}/json/version", timeout=30.0)
        targets = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{dbg_port}/json").read())
        page = next(t for t in targets if t.get("type") == "page")
        cdp = MinimalCDPClient(page["webSocketDebuggerUrl"], timeout=300.0)
        cdp.call("Runtime.enable")
        cdp.call("Page.enable")
        cdp.call("Page.addScriptToEvaluateOnNewDocument", {"source": RAF_INSTRUMENTATION_JS})

        report: dict[str, Any] = {
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "mode": "hw_gpu" if args.hw_gpu else "swiftshader",
            "size": f"{w}x{h}",
            "dpr": args.dpr,
            "quality": args.quality,
        }

        exit_code = 0

        # 1. Baseline Capture
        if args.capture_baseline:
            print(f"[gate] Capturing 5 canonical HIGH views -> {args.capture_baseline}")
            report["views"] = capture_canonical_views(cdp, base_url, args.capture_baseline, w, h)

        # 2. Candidate Capture & SSIM/PSNR Parity Gate
        if args.compare:
            base_dir = args.compare
            if args.candidate_dir:
                cand_dir = args.candidate_dir
            else:
                temp_cand_dir = Path(tempfile.mkdtemp(prefix="fg-perf-cand-"))
                cand_dir = temp_cand_dir
            print(f"[gate] Capturing 5 candidate HIGH views -> {cand_dir}")
            cand_views = capture_canonical_views(cdp, base_url, cand_dir, w, h)
            parity_results: dict[str, Any] = {}
            all_passed = True
            diff_dir = (args.candidate_dir or base_dir / "diffs")

            print("\n=== ZERO-VISUAL-LOSS PARITY GATE ===")
            print(f"{'View':26s} | {'SSIM':>8s} | {'PSNR':>8s} | {'MAE':>6s} | {'p99Δ':>5s} | {'>8%':>6s} | Status")
            print("-" * 82)
            for view in CANONICAL_VIEWS:
                vid = view["id"]
                base_png = base_dir / f"{vid}.png"
                cand_png = cand_dir / f"{vid}.png"
                if not base_png.exists():
                    raise FileNotFoundError(f"Missing baseline PNG: {base_png}")
                m = compute_image_parity(base_png, cand_png)
                passed = (
                    m["ssim"] >= args.min_ssim
                    and m["psnr_db"] >= args.min_psnr
                    and m["mae"] <= args.max_mae
                    and m["p99_delta"] <= args.max_p99
                    and m["pct_gt_8"] <= args.max_pct_gt_8
                )
                if not passed:
                    all_passed = False
                if not passed or args.save_diffs:
                    diff_png = diff_dir / f"diff_{vid}.png"
                    save_diff_sheet(base_png, cand_png, diff_png, vid, m)
                    m["diff_sheet"] = str(diff_png)
                m["passed"] = passed
                m["debug"] = cand_views[vid]["debug"]
                parity_results[vid] = m
                status_str = "PASS" if passed else "FAIL"
                print(
                    f"{vid:26s} | {m['ssim']:8.5f} | {m['psnr_db']:6.2f}dB | "
                    f"{m['mae']:6.3f} | {m['p99_delta']:5.1f} | {m['pct_gt_8']:5.3f}% | {status_str}"
                )

            report["parity"] = {"passed": all_passed, "views": parity_results}
            if not all_passed:
                print(f"\nVISUAL PARITY GATE FAILED! Diff heatmaps written to: {diff_dir}", file=sys.stderr)
                exit_code = 1

        # 3. Live Interactive FPS + gl.readPixels Sync Benchmark
        if args.bench_fps:
            print(
                f"\n[gate] Running live FPS benchmark ({args.quality}, {w}x{h}, dpr={args.dpr}, "
                f"warmup={warmup_frames}, frames={bench_frames}, syncReadPx={not args.no_sync_readpixels})"
            )
            fps_res = benchmark_live_fps(
                cdp,
                base_url,
                w,
                h,
                args.dpr,
                args.quality,
                warmup_frames,
                bench_frames,
                not args.no_sync_readpixels,
            )
            report["fps"] = fps_res

            # Print speedup comparison if comparing against a baseline with fps data
            if args.compare and (args.compare / "baseline.json").exists():
                base_json = json.loads((args.compare / "baseline.json").read_text())
                base_fps = base_json.get("fps", {})
                if base_fps:
                    print("\n=== LIVE FRAME-TIME SPEEDUP VS BASELINE ===")
                    print(f"{'Camera':20s} | {'Base ms':>9s} | {'Cand ms':>9s} | {'Speedup':>9s} | {'Base DC':>7s} | {'Cand DC':>7s}")
                    print("-" * 76)
                    for cid, cur in fps_res.items():
                        prev = base_fps.get(cid)
                        if not prev:
                            continue
                        b_ms = prev["frame"]["mean_ms"]
                        c_ms = cur["frame"]["mean_ms"]
                        speedup = (b_ms / c_ms) if c_ms > 0 else 0.0
                        b_dc = (prev.get("debug") or {}).get("rendererCalls", "?")
                        c_dc = (cur.get("debug") or {}).get("rendererCalls", "?")
                        print(
                            f"{cid:20s} | {b_ms:8.1f}ms | {c_ms:8.1f}ms | {speedup:8.2f}x | {str(b_dc):>7s} | {str(c_dc):>7s}"
                        )

        # 4. Unity 6 Web Smoke Test
        if args.unity_smoke:
            print(f"\n[gate] Running Unity 6 Web smoke check ({args.quality}, {w}x{h})")
            u_res = run_unity_smoke(cdp, base_url, w, h, args.quality)
            report["unity_smoke"] = u_res
            if u_res["status"] != "ready" or u_res["error_count"] > 0:
                exit_code = 1

        if args.capture_baseline:
            meta_path = args.capture_baseline / "baseline.json"
            meta_path.write_text(json.dumps(report, indent=2))
            print(f"\n[gate] Saved baseline metadata -> {meta_path}")
        elif args.candidate_dir:
            rep_path = args.candidate_dir / "report.json"
            rep_path.parent.mkdir(parents=True, exist_ok=True)
            rep_path.write_text(json.dumps(report, indent=2))
            print(f"\n[gate] Saved comparison report -> {rep_path}")

        return exit_code
    finally:
        if cdp is not None:
            cdp.close()
        if chrome_proc is not None:
            chrome_proc.terminate()
            try:
                chrome_proc.wait(timeout=5)
            except Exception:
                chrome_proc.kill()
        if vite_proc is not None:
            try:
                os.killpg(os.getpgid(vite_proc.pid), signal.SIGTERM)
            except Exception:
                vite_proc.terminate()
        shutil.rmtree(profile_dir, ignore_errors=True)
        if temp_cand_dir is not None and not args.save_diffs:
            shutil.rmtree(temp_cand_dir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
