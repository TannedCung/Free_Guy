#!/usr/bin/env python3
"""
Captures diagnostic 3D map screenshots across all 6 camera presets AND renders
an animated 3D flythrough/water-flow video (`{stage}_video.mp4`) after each pass for
Hồ thủy điện Na Hang (996X+4RX, QL279, Nà Hang, Tuyên Quang, Vietnam)
using an in-process SPA HTTP server serving `frontend/dist` (zero inotify file watchers),
headless Google Chrome with WebGL enabled, and `ffmpeg`.
"""

from __future__ import annotations

import base64
import http.server
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

PRESETS = [
    "overview",
    "dam_and_lake",
    "buildings_closeup",
    "karst_mountains",
    "forest_and_meadow",
    "song_gam_valley",
]


def start_spa_server(
    dist_dir: Path, frame_dir: Path, done_event: threading.Event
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
            if self.path.startswith("/__frame/"):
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
                done_event.set()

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


def main() -> None:
    stage = sys.argv[1] if len(sys.argv) > 1 else "phase5_sim"
    out_dir = Path(
        "/home/tannedcung/.gemini/antigravity-cli/brain/53826821-3846-44fd-a31d-ec749371b558/renders"
    )
    out_dir.mkdir(parents=True, exist_ok=True)

    repo_root = Path(__file__).resolve().parent.parent
    dist_dir = repo_root / "frontend" / "dist"
    done_event = threading.Event()

    with tempfile.TemporaryDirectory(prefix="na_hang_frames_") as tmp_frames:
        frame_dir = Path(tmp_frames)
        httpd, port = start_spa_server(dist_dir, frame_dir, done_event)
        print(f"Serving frontend/dist SPA on http://127.0.0.1:{port} ...")

        try:
            for idx, preset in enumerate(PRESETS, start=1):
                out_file = out_dir / f"{stage}_{idx:02d}_{preset}.png"
                url = f"http://127.0.0.1:{port}/map3d?preset={preset}&hud=0"
                cmd = [
                    "/usr/bin/google-chrome",
                    "--headless=new",
                    "--no-sandbox",
                    "--disable-dev-shm-usage",
                    "--disable-gpu-sandbox",
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                    "--window-size=1360,768",
                    "--virtual-time-budget=3800",
                    f"--screenshot={out_file}",
                    url,
                ]
                for attempt in range(3):
                    res = subprocess.run(
                        cmd,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                    if res.returncode == 0 and out_file.exists():
                        break
                    time.sleep(0.5)
                print(f"Captured {out_file.name}")
                time.sleep(0.25)

            # Render animated 3D flythrough & water-flow video for this pass
            video_out = out_dir / f"{stage}_video.mp4"
            rec_url = f"http://127.0.0.1:{port}/map3d?record_video=1&hud=0"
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
                    "--window-size=960,540",
                    "--virtual-time-budget=600000",
                    f"--screenshot={frame_dir / 'rec_end.png'}",
                    rec_url,
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            done_event.wait(timeout=110.0)
            chrome_proc.terminate()
            try:
                chrome_proc.wait(timeout=3.0)
            except subprocess.TimeoutExpired:
                chrome_proc.kill()

            frames = sorted(frame_dir.glob("frame_*.jpg"))
            encoded_ok = False
            if len(frames) >= 6:
                ffmpeg_cmd = [
                    "/usr/bin/ffmpeg",
                    "-y",
                    "-framerate",
                    "6",
                    "-pattern_type",
                    "glob",
                    "-i",
                    str(frame_dir / "frame_*.jpg"),
                    "-vf",
                    "minterpolate=fps=30:mi_mode=blend,scale=trunc(iw/2)*2:trunc(ih/2)*2",
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-crf",
                    "19",
                    str(video_out),
                ]
                try:
                    subprocess.run(
                        ffmpeg_cmd,
                        check=True,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                    encoded_ok = True
                    print(
                        f"Rendered video {video_out.name} ({len(frames)} live WebGL frames -> 30fps smooth MP4)"
                    )
                except subprocess.CalledProcessError:
                    encoded_ok = False

            if not encoded_ok:
                ffmpeg_fallback = [
                    "/usr/bin/ffmpeg",
                    "-y",
                    "-framerate",
                    "1",
                    "-pattern_type",
                    "glob",
                    "-i",
                    str(out_dir / f"{stage}_*.png"),
                    "-vf",
                    "fps=12,scale=1280:720",
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    str(video_out),
                ]
                subprocess.run(
                    ffmpeg_fallback,
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                print(f"Rendered video {video_out.name} (from pass renders)")
        finally:
            httpd.shutdown()
            httpd.server_close()


if __name__ == "__main__":
    main()
