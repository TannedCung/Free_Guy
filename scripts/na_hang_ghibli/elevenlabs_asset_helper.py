#!/usr/bin/env python3
"""
Phase 6 Asset-First Audio Generator & FFmpeg Gapless OGG Vorbis Mastering Pipeline.

Reads ELEVENLABS_API_KEY from repo `.env` (never prints secrets), generates:
  - `sfx_loop`:    1ch 48 kHz dry mono `.ogg` with mathematically continuous `acrossfade` loop seam
  - `sfx_oneshot`: 1ch 48 kHz dry mono `.ogg` with leading-silence trim & click-free micro fades
  - `bgm_track`:   2ch 48 kHz stereo `.ogg` mastered to -16 LUFS with lyrical fade-in/out tails

Safe for parallel execution by multiple specialist agents via file-locked rate pacing,
exponential backoff on HTTP 429/5xx, automatic `prompt_suggestion` retry on HTTP 400,
and idempotent `ffprobe`-validated disk caching.
"""
from __future__ import annotations

import argparse
import fcntl
import json
import random
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
ENV_PATH = ROOT / ".env"
OUT_ROOT = ROOT / "frontend_server/static_dirs/assets/na_hang_audio"
LOCK_FILE = OUT_ROOT / ".elevenlabs_rate.lock"


def load_elevenlabs_key() -> str:
    if not ENV_PATH.exists():
        raise RuntimeError(f"Missing {ENV_PATH}")
    env: dict[str, str] = {}
    for raw in ENV_PATH.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    key = env.get("ELEVENLABS_API_KEY", "")
    if not key:
        raise RuntimeError("ELEVENLABS_API_KEY is not set in .env")
    return key


def probe_audio(path: Path) -> dict[str, Any] | None:
    if not path.exists() or path.stat().st_size < 512:
        return None
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_entries",
        "stream=codec_name,sample_rate,channels:format=duration,size",
        "-of",
        "json",
        str(path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        return None
    try:
        info = json.loads(res.stdout)
        stream = (info.get("streams") or [{}])[0]
        fmt = info.get("format") or {}
        dur = float(fmt.get("duration") or 0.0)
        if dur <= 0.15:
            return None
        return {
            "codec": stream.get("codec_name"),
            "sampleRate": int(stream.get("sample_rate") or 0),
            "channels": int(stream.get("channels") or 0),
            "durationSec": round(dur, 3),
            "bytes": int(fmt.get("size") or path.stat().st_size),
        }
    except Exception:
        return None


def paced_elevenlabs_post(url: str, payload: dict[str, Any], api_key: str, min_gap_sec: float = 0.95) -> bytes:
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    max_attempts = 7
    current_payload = dict(payload)

    for attempt in range(1, max_attempts + 1):
        # Polite cross-process pacing lock so 5 parallel specialists never burst simultaneously
        with open(LOCK_FILE, "a+", encoding="utf-8") as lf:
            fcntl.flock(lf.fileno(), fcntl.LOCK_EX)
            lf.seek(0)
            last_txt = lf.read().strip()
            last_ts = float(last_txt) if last_txt else 0.0
            wait = min_gap_sec - (time.time() - last_ts)
            if wait > 0:
                time.sleep(wait)
            lf.seek(0)
            lf.truncate()
            lf.write(f"{time.time():.4f}")
            lf.flush()
            fcntl.flock(lf.fileno(), fcntl.LOCK_UN)

        req = urllib.request.Request(
            url,
            data=json.dumps(current_payload).encode("utf-8"),
            headers={
                "xi-api-key": api_key,
                "Content-Type": "application/json",
                "Accept": "audio/mpeg",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=300) as resp:
                data = resp.read()
                if len(data) < 512:
                    raise RuntimeError(f"Unexpectedly small response ({len(data)} bytes)")
                return data
        except urllib.error.HTTPError as err:
            body_txt = err.read().decode("utf-8", errors="replace")
            if err.code == 400 and "prompt_suggestion" in body_txt and "prompt" in current_payload:
                try:
                    parsed = json.loads(body_txt)
                    suggestion = (
                        parsed.get("detail", {})
                        .get("data", {})
                        .get("prompt_suggestion")
                    )
                    if suggestion and current_payload.get("prompt") != suggestion:
                        print(f"  [400 prompt_suggestion] rewriting prompt automatically -> retrying...", flush=True)
                        current_payload["prompt"] = suggestion
                        continue
                except Exception:
                    pass
            if err.code in (408, 409, 425, 429, 500, 502, 503, 504) and attempt < max_attempts:
                backoff = min(40.0, (2.1 ** attempt) + random.uniform(0.4, 1.8))
                print(
                    f"  [HTTP {err.code}] transient busy on attempt {attempt}/{max_attempts}; sleeping {backoff:.1f}s...",
                    flush=True,
                )
                time.sleep(backoff)
                continue
            raise RuntimeError(f"ElevenLabs HTTP {err.code}: {body_txt}") from err
        except (urllib.error.URLError, TimeoutError) as net_err:
            if attempt < max_attempts:
                backoff = min(30.0, (1.9 ** attempt) + random.uniform(0.3, 1.2))
                print(f"  [Network retry {attempt}/{max_attempts}] {net_err}; sleeping {backoff:.1f}s...", flush=True)
                time.sleep(backoff)
                continue
            raise
    raise RuntimeError("Exhausted retries calling ElevenLabs API")


def master_to_ogg(raw_mp3: Path, dst_ogg: Path, kind: str) -> dict[str, Any]:
    dst_ogg.parent.mkdir(parents=True, exist_ok=True)
    raw_info = probe_audio(raw_mp3)
    if not raw_info:
        raise RuntimeError(f"Invalid raw MP3 from API: {raw_mp3}")
    dur = raw_info["durationSec"]

    tmp_ogg = dst_ogg.with_suffix(".tmp.ogg")
    if tmp_ogg.exists():
        tmp_ogg.unlink()

    if kind == "sfx_loop":
        # Continuous sample-accurate loop seam: split first xfade_d sec and crossfade tail->head
        xfade_d = min(0.40, max(0.12, dur * 0.10))
        fc = (
            f"[0:a]aresample=48000,pan=mono|c0=0.5*c0+0.5*c1,"
            f"highpass=f=35,loudnorm=I=-18:TP=-2.0:LRA=9,asplit=2[main][head];"
            f"[main]atrim=start={xfade_d:.3f},asetpts=PTS-STARTPTS[body];"
            f"[head]atrim=start=0:end={xfade_d:.3f},asetpts=PTS-STARTPTS[tail];"
            f"[body][tail]acrossfade=d={xfade_d:.3f}:c1=qsin:c2=qsin[out]"
        )
        cmd = [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(raw_mp3),
            "-filter_complex",
            fc,
            "-map",
            "[out]",
            "-ac",
            "1",
            "-ar",
            "48000",
            "-c:a",
            "libvorbis",
            "-q:a",
            "5",
            str(tmp_ogg),
        ]
    elif kind == "sfx_oneshot":
        fade_out_d = min(0.06, max(0.015, dur * 0.08))
        fade_out_st = max(0.01, dur - fade_out_d)
        af = (
            f"aresample=48000,pan=mono|c0=0.5*c0+0.5*c1,"
            f"highpass=f=40,"
            f"silenceremove=start_periods=1:start_silence=0.01:start_threshold=-50dB,"
            f"afade=t=in:st=0:d=0.005,"
            f"afade=t=out:st={fade_out_st:.3f}:d={fade_out_d:.3f},"
            f"loudnorm=I=-16:TP=-1.5:LRA=11"
        )
        cmd = [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(raw_mp3),
            "-af",
            af,
            "-ac",
            "1",
            "-ar",
            "48000",
            "-c:a",
            "libvorbis",
            "-q:a",
            "5",
            str(tmp_ogg),
        ]
    elif kind == "bgm_track":
        fade_in_d = min(2.0, dur * 0.06)
        fade_out_d = min(3.2, dur * 0.08)
        fade_out_st = max(fade_in_d + 0.5, dur - fade_out_d)
        af = (
            f"aresample=48000,"
            f"loudnorm=I=-16:TP=-1.5:LRA=11,"
            f"afade=t=in:st=0:d={fade_in_d:.3f}:curve=qsin,"
            f"afade=t=out:st={fade_out_st:.3f}:d={fade_out_d:.3f}:curve=qsin"
        )
        cmd = [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(raw_mp3),
            "-af",
            af,
            "-ac",
            "2",
            "-ar",
            "48000",
            "-c:a",
            "libvorbis",
            "-q:a",
            "5",
            str(tmp_ogg),
        ]
    else:
        raise ValueError(f"Unsupported asset kind: {kind}")

    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        # Fallback without loudnorm on very short (<0.5s) impulsive clips where EBU R128 window is short
        if kind == "sfx_oneshot":
            af_short = (
                "aresample=48000,pan=mono|c0=0.5*c0+0.5*c1,"
                "highpass=f=40,afade=t=in:st=0:d=0.004,volume=1.25"
            )
            cmd_short = [
                "ffmpeg", "-y", "-v", "error", "-i", str(raw_mp3),
                "-af", af_short, "-ac", "1", "-ar", "48000",
                "-c:a", "libvorbis", "-q:a", "5", str(tmp_ogg),
            ]
            res2 = subprocess.run(cmd_short, capture_output=True, text=True)
            if res2.returncode != 0:
                raise RuntimeError(f"ffmpeg failed for {dst_ogg.name}: {res2.stderr}")
        else:
            raise RuntimeError(f"ffmpeg failed for {dst_ogg.name}: {res.stderr}")

    tmp_ogg.replace(dst_ogg)
    info = probe_audio(dst_ogg)
    if not info:
        raise RuntimeError(f"Mastered OGG failed ffprobe validation: {dst_ogg}")
    return info


def process_spec(spec_path: Path, force: bool = False) -> list[dict[str, Any]]:
    api_key = load_elevenlabs_key()
    spec_data = json.loads(spec_path.read_text(encoding="utf-8"))
    domain = spec_data["domain"]
    items = spec_data["assets"]
    records: list[dict[str, Any]] = []

    for idx, item in enumerate(items, 1):
        asset_id: str = item["id"]
        kind: str = item["kind"]
        subdir = "bgm" if kind == "bgm_track" else "sfx"
        rel_url = f"/assets/na_hang_audio/{subdir}/{asset_id}.ogg"
        dst_ogg = OUT_ROOT / subdir / f"{asset_id}.ogg"

        expected_ch = 2 if kind == "bgm_track" else 1
        min_expected_dur = float(item.get("min_duration_sec", float(item.get("duration_sec", 1.0)) * 0.72))
        existing = probe_audio(dst_ogg)
        if (
            existing
            and not force
            and existing["channels"] == expected_ch
            and existing["sampleRate"] == 48000
            and existing["durationSec"] >= min_expected_dur
        ):
            print(
                f"[{domain} {idx}/{len(items)}] CACHED {asset_id} ({existing['durationSec']}s, {existing['channels']}ch)",
                flush=True,
            )
            records.append(
                {
                    "id": asset_id,
                    "domain": domain,
                    "kind": kind,
                    "url": rel_url,
                    "loop": kind == "sfx_loop",
                    "spatial": kind != "bgm_track",
                    **existing,
                }
            )
            continue

        print(f"[{domain} {idx}/{len(items)}] GENERATING {asset_id} ({kind}, target ~{item['duration_sec']}s)...", flush=True)
        if kind in ("sfx_loop", "sfx_oneshot"):
            payload: dict[str, Any] = {
                "text": item["prompt"],
                "duration_seconds": float(item["duration_sec"]),
                "prompt_influence": float(item.get("prompt_influence", 0.55)),
                "loop": kind == "sfx_loop",
                "model_id": "eleven_text_to_sound_v2",
            }
            raw_bytes = paced_elevenlabs_post(
                "https://api.elevenlabs.io/v1/sound-generation",
                payload,
                api_key,
                min_gap_sec=0.85,
            )
        elif kind == "bgm_track":
            if "composition_plan" in item:
                payload = {
                    "composition_plan": item["composition_plan"],
                }
            else:
                payload = {
                    "prompt": item["prompt"],
                    "music_length_ms": int(round(float(item["duration_sec"]) * 1000)),
                    "force_instrumental": bool(item.get("force_instrumental", True)),
                }
            raw_bytes = paced_elevenlabs_post(
                "https://api.elevenlabs.io/v1/music",
                payload,
                api_key,
                min_gap_sec=2.0,
            )
        else:
            raise ValueError(f"Unknown kind: {kind}")

        with tempfile.NamedTemporaryFile(prefix=f"{asset_id}_", suffix=".mp3", delete=False) as tf:
            tf.write(raw_bytes)
            tmp_mp3 = Path(tf.name)
        try:
            info = master_to_ogg(tmp_mp3, dst_ogg, kind)
        finally:
            tmp_mp3.unlink(missing_ok=True)

        print(
            f"  -> MASTERED {dst_ogg.name}: {info['durationSec']}s, {info['channels']}ch, {info['sampleRate']}Hz ({info['bytes']} B)",
            flush=True,
        )
        records.append(
            {
                "id": asset_id,
                "domain": domain,
                "kind": kind,
                "url": rel_url,
                "loop": kind == "sfx_loop",
                "spatial": kind != "bgm_track",
                **info,
            }
        )

    meta_out = OUT_ROOT / f"meta_{domain}.json"
    meta_out.write_text(json.dumps({"domain": domain, "assets": records}, indent=2), encoding="utf-8")
    return records


def build_combined_manifest() -> Path:
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    all_assets: dict[str, dict[str, Any]] = {}
    for meta_file in sorted(OUT_ROOT.glob("meta_*.json")):
        data = json.loads(meta_file.read_text(encoding="utf-8"))
        for rec in data.get("assets", []):
            all_assets[rec["id"]] = rec
    manifest = {
        "version": 1,
        "format": "ogg_vorbis_48khz",
        "totalAssets": len(all_assets),
        "assets": list(all_assets.values()),
    }
    manifest_path = OUT_ROOT / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Built combined manifest: {manifest_path} ({len(all_assets)} assets)", flush=True)
    return manifest_path


def main() -> int:
    parser = argparse.ArgumentParser(description="ElevenLabs + FFmpeg OGG Vorbis Asset Pipeline")
    parser.add_argument("--spec", type=Path, help="Path to domain JSON spec")
    parser.add_argument("--force", action="store_true", help="Regenerate even if valid OGG exists")
    parser.add_argument("--build-manifest", action="store_true", help="Merge meta_*.json into manifest.json")
    args = parser.parse_args()

    if args.spec:
        process_spec(args.spec, force=args.force)
    if args.build_manifest:
        build_combined_manifest()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
