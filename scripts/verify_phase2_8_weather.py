#!/usr/bin/env python3
"""
Phase 2.8 Diurnal Day/Night & 12-State Atmospheric Weather + Smooth Transition Renderer & Verifier
for Free Guy 2 (Hồ thủy điện Na Hang, 996X+4RX, QL279, Tuyên Quang, Vietnam).

Uses an in-process SPA HTTP server serving `frontend/dist` and headless Google Chrome with WebGL2
to capture 9 multi-angle showcase screenshots directly from the WebGL2 drawing buffer after all
21 `.gltf`/`.glb` assets load (`?capture_showcase=1`), covering:
- All 4 diurnal times of day (`dawn`, `day`, `sunset`, `night`)
- All 12 weather states (`clear`, `shiny`, `cloudy`, `windy`, `misty`, `drizzling`,
  `rain`, `showering`, `thundery`, `thunderstorm`, `snowy`, `blizzard`)
- Smooth state-to-state transitions (`transition_from`, `transition_to`, `transition_t`)
- Calibrated meadow grass (60% density = 21,600 tufts, 50% size) and habitat-routed fauna
"""

from __future__ import annotations

import base64
import http.server
import socketserver
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

OUT_DIR = Path(
    "/home/tannedcung/.gemini/antigravity-cli/brain/53826821-3846-44fd-a31d-ec749371b558/renders"
)


def start_spa_server(
    dist_dir: Path,
    frame_dir: Path,
    shots_done_event: threading.Event,
    video_done_event: threading.Event,
) -> tuple[socketserver.TCPServer, int]:
    class SPAHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(dist_dir), **kwargs)

        def do_GET(self) -> None:
            clean_path = self.path.split("?", 1)[0].lstrip("/")
            candidate = dist_dir / clean_path
            if clean_path and candidate.exists() and candidate.is_file():
                return super().do_GET()
            self.path = "/index.html"
            return super().do_GET()

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length).decode("utf-8", errors="ignore")
            if self.path.startswith("/__shot/"):
                shot_name = self.path.rsplit("/", 1)[-1]
                if shot_name.endswith(".png") and "," in body:
                    b64_data = body.split(",", 1)[1]
                    img_bytes = base64.b64decode(b64_data)
                    if len(img_bytes) > 1024 and img_bytes.startswith(b"\x89PNG"):
                        (OUT_DIR / shot_name).write_bytes(img_bytes)
                        print(f"  [OK] Captured {shot_name} ({len(img_bytes) // 1024} KB)", flush=True)
            elif self.path == "/__shots_done":
                shots_done_event.set()
            elif self.path.startswith("/__frame/"):
                idx_str = self.path.rsplit("/", 1)[-1]
                try:
                    idx = int(idx_str)
                    if "," in body:
                        b64_data = body.split(",", 1)[1]
                        img_bytes = base64.b64decode(b64_data)
                        if (
                            len(img_bytes) > 512
                            and img_bytes.startswith(b"\xff\xd8")
                            and img_bytes.endswith(b"\xff\xd9")
                        ):
                            (frame_dir / f"frame_{idx:04d}.jpg").write_bytes(img_bytes)
                except ValueError:
                    pass
            elif self.path == "/__done":
                video_done_event.set()

            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"ok")

        def log_message(self, format: str, *args) -> None:
            pass

    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), SPAHandler)
    port = int(httpd.server_address[1])
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    repo_root = Path(__file__).resolve().parent.parent
    dist_dir = repo_root / "frontend" / "dist"
    shots_done_event = threading.Event()
    video_done_event = threading.Event()

    with tempfile.TemporaryDirectory(prefix="na_hang_p28_frames_") as tmp_frames:
        frame_dir = Path(tmp_frames)
        httpd, port = start_spa_server(dist_dir, frame_dir, shots_done_event, video_done_event)
        print(f"Serving frontend/dist SPA on http://127.0.0.1:{port} ...", flush=True)

        try:
            showcase_url = f"http://127.0.0.1:{port}/map3d?capture_showcase=1&hud=0"
            chrome_proc = subprocess.Popen(
                [
                    "/usr/bin/google-chrome",
                    "--headless=new",
                    "--no-sandbox",
                    "--disable-dev-shm-usage",
                    "--disable-gpu-sandbox",
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                    "--window-size=1280,720",
                    "--virtual-time-budget=600000",
                    f"--screenshot={frame_dir / 'showcase_end.png'}",
                    showcase_url,
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            shots_done_event.wait(timeout=75.0)
            chrome_proc.terminate()
            try:
                chrome_proc.wait(timeout=3.0)
            except subprocess.TimeoutExpired:
                chrome_proc.kill()
        finally:
            httpd.shutdown()
            httpd.server_close()

    return 0


if __name__ == "__main__":
    sys.exit(main())
