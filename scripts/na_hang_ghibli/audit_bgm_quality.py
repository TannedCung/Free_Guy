#!/usr/bin/env python3
"""
Psychoacoustic Mastering & Seamless Loop-Seam QA Auditor (`audit_bgm_quality.py`)
for the Na Hang Valley Studio Ghibli x Tay 2ch Stereo `.ogg` Musical Score.

Audits every `bgm_*.ogg` movement in `frontend_server/static_dirs/assets/na_hang_audio/bgm/`
using `ffprobe`, single-pass `ffmpeg` (`ebur128=peak=true` + `f32le` PCM decode), and `numpy`:

1. Stream & Format Integrity:
   - Codec `vorbis`, sample rate `48000 Hz`, channels `2`
   - True stereo verification (`stereo_decorrelation = 1 - abs(corrcoef(L, R)) > 0.01`)
   - Duration check (`>= --min-duration`, default `30.0s`, production `--min-duration 180`)
2. Loudness, Headroom & Musical Breathing Dynamics (`EBU R128` + 1s Sliding RMS):
   - Integrated loudness `I` in `[-21.0, -13.0] LUFS`
   - True Peak `<= -0.5 dBTP` (zero digital clipping)
   - Loudness Range `LRA >= 2.5 LU` (organic chamber swells & rubato breathing dynamics)
   - 1.0s sliding RMS windows (`0.1s` hop) across track body `[4.0s .. duration - 5.0s]`
     confirming zero unintended dead dropouts (`<= 4.0s` continuously below `-58.0 dBFS`)
3. Click-Free Boundaries & `4.2s` Dual-Deck Overlap Crossfade Seam Simulation:
   - Click-free boundaries: `first_50ms_rms < -35 dBFS`, `last_50ms_rms < -35 dBFS`,
     `abs(first_sample) < 0.005`, `abs(last_sample) < 0.005`, `dc_offset < 0.002`
   - Runtime Dual-Deck Overlap Crossfader (`overlap = 4.2s`, linear fade-out/in) simulated
     for both self-looping (`track -> track`) and intra-suite cross-movement (`track A -> track B`)
     pairs, verifying seam RMS continuity (`seam_delta_db` within `[-8.0, +4.5] dB`) and
     headroom (`seam_peak_dbfs <= -0.5 dBFS`).
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import math
import os
import re
import signal
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
VENV_PY = ROOT / "scripts/na_hang_v2/.venv/bin/python"

try:
    import numpy as np
except ImportError:
    if VENV_PY.exists() and Path(sys.executable).resolve() != VENV_PY.resolve():
        os.execv(str(VENV_PY), [str(VENV_PY), *sys.argv])
    raise

DEFAULT_BGM_DIR = ROOT / "frontend_server/static_dirs/assets/na_hang_audio/bgm"
MUSIC_SCORE_TS = ROOT / "frontend/src/world3d_nahang/audio/GhibliTayMusicScore.ts"

# Mastering & Psychoacoustic Gate Thresholds
EXPECTED_CODEC = "vorbis"
EXPECTED_SAMPLE_RATE = 48000
EXPECTED_CHANNELS = 2
MIN_STEREO_DECORRELATION = 0.01

LUFS_MIN = -21.0
LUFS_MAX = -13.0
TRUE_PEAK_MAX_DBTP = -0.5
LRA_MIN_LU = 2.5

BODY_GUARD_HEAD_SEC = 4.0
BODY_GUARD_TAIL_SEC = 5.0
SLIDING_RMS_WINDOW_SEC = 1.0
SLIDING_RMS_HOP_SEC = 0.10
DROPOUT_FLOOR_DBFS = -58.0
MAX_INTERIOR_DROPOUT_SEC = 4.0

BOUNDARY_WINDOW_SEC = 0.050
BOUNDARY_RMS_MAX_DBFS = -35.0
BOUNDARY_SAMPLE_ABS_MAX = 0.005
DC_OFFSET_ABS_MAX = 0.002

DEFAULT_OVERLAP_SEC = 4.2
SEAM_DELTA_MIN_DB = -8.0
SEAM_DELTA_MAX_DB = 4.5
SEAM_PEAK_MAX_DBFS = -0.5

SUITE_ORDER = (
    "signature_theme",
    "dawn",
    "day",
    "golden_sunset",
    "night",
    "hat_then_dan_tinh",
)


@dataclass
class TrackSeamSlices:
    asset_id: str
    suite: str
    sample_rate: int
    duration_sec: float
    head_overlap: np.ndarray  # shape (ov_frames, 2), float32
    tail_overlap: np.ndarray  # shape (ov_frames, 2), float32
    post_head_body_ms: float  # mean-square stereo power immediately after head overlap
    pre_tail_body_ms: float   # mean-square stereo power immediately before tail overlap


def dbfs_from_mean_square(ms: float) -> float:
    return float(10.0 * math.log10(max(float(ms), 1e-24)))


def dbfs_from_amplitude(amp: float) -> float:
    return float(20.0 * math.log10(max(float(amp), 1e-12)))


def infer_suite_from_id(asset_id: str) -> str:
    if "signature" in asset_id:
        return "signature_theme"
    if asset_id.startswith("bgm_dawn_"):
        return "dawn"
    if asset_id.startswith("bgm_day_"):
        return "day"
    if asset_id.startswith("bgm_sunset_") or asset_id.startswith("bgm_golden_sunset_"):
        return "golden_sunset"
    if asset_id.startswith("bgm_night_"):
        return "night"
    if asset_id.startswith("bgm_hat_then_"):
        return "hat_then_dan_tinh"
    parts = asset_id.split("_")
    return parts[1] if len(parts) > 1 else "other"


def load_runtime_suite_playlists() -> dict[str, list[str]]:
    """Parse SUITE_BGM_PLAYLISTS movement ordering from GhibliTayMusicScore.ts if available."""
    playlists: dict[str, list[str]] = {}
    if not MUSIC_SCORE_TS.exists():
        return playlists
    try:
        src = MUSIC_SCORE_TS.read_text(encoding="utf-8")
        m_block = re.search(
            r"const\s+SUITE_BGM_PLAYLISTS\b.*?=\s*\{(.*?)\n\}",
            src,
            flags=re.DOTALL,
        )
        if not m_block:
            return playlists
        block = m_block.group(1)
        for m_suite in re.finditer(r"(\w+)\s*:\s*\[(.*?)\]", block, flags=re.DOTALL):
            suite_id = m_suite.group(1)
            ids = re.findall(r"assetId\s*:\s*['\"]([^'\"]+)['\"]", m_suite.group(2))
            if ids:
                playlists[suite_id] = ids
    except Exception:
        return {}
    return playlists


def ffprobe_stream(path: Path) -> dict[str, Any]:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_entries",
        "stream=codec_name,sample_rate,channels,channel_layout:format=duration,size,bit_rate",
        "-of",
        "json",
        str(path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"ffprobe failed ({res.returncode}): {res.stderr.strip()}")
    info = json.loads(res.stdout)
    streams = info.get("streams") or []
    if not streams:
        raise RuntimeError("No audio stream found by ffprobe")
    stream = streams[0]
    fmt = info.get("format") or {}
    return {
        "codec": str(stream.get("codec_name") or ""),
        "sample_rate": int(stream.get("sample_rate") or 0),
        "channels": int(stream.get("channels") or 0),
        "channel_layout": str(stream.get("channel_layout") or ""),
        "format_duration_sec": float(fmt.get("duration") or 0.0),
        "size_bytes": int(fmt.get("size") or path.stat().st_size),
        "bit_rate": int(fmt.get("bit_rate") or 0),
    }


def parse_ebur128_summary(stderr_txt: str) -> dict[str, float]:
    # Extract the final [Parsed_ebur128_0 ...] Summary block
    idx = stderr_txt.rfind("Summary:")
    tail = stderr_txt[idx:] if idx >= 0 else stderr_txt

    m_i = re.search(r"Integrated loudness:.*?I:\s*([-\d.]+)\s*LUFS", tail, flags=re.DOTALL)
    m_lra = re.search(r"Loudness range:.*?LRA:\s*([-\d.]+)\s*LU", tail, flags=re.DOTALL)
    m_tp = re.search(r"True peak:.*?Peak:\s*([-\d.]+)\s*dBFS", tail, flags=re.DOTALL)

    if not (m_i and m_lra and m_tp):
        raise RuntimeError("Failed to parse EBU R128 Summary (I / LRA / True peak) from ffmpeg stderr")

    return {
        "integrated_lufs": float(m_i.group(1)),
        "lra_lu": float(m_lra.group(1)),
        "true_peak_dbtp": float(m_tp.group(1)),
    }


def analyze_single_track(
    path: Path,
    min_duration_sec: float,
    overlap_sec: float,
    suite_map: dict[str, str],
) -> tuple[dict[str, Any], TrackSeamSlices | None]:
    asset_id = path.stem
    suite = suite_map.get(asset_id) or infer_suite_from_id(asset_id)
    failures: list[str] = []

    try:
        probe = ffprobe_stream(path)
    except Exception as exc:
        return (
            {
                "id": asset_id,
                "file": path.name,
                "suite": suite,
                "passed": False,
                "failures": [f"ffprobe_error: {exc}"],
            },
            None,
        )

    codec = probe["codec"]
    sr = probe["sample_rate"]
    ch = probe["channels"]

    if codec != EXPECTED_CODEC:
        failures.append(f"codec={codec} (expected {EXPECTED_CODEC})")
    if sr != EXPECTED_SAMPLE_RATE:
        failures.append(f"sample_rate={sr} (expected {EXPECTED_SAMPLE_RATE})")
    if ch != EXPECTED_CHANNELS:
        failures.append(f"channels={ch} (expected {EXPECTED_CHANNELS})")

    decode_sr = sr if sr > 0 else EXPECTED_SAMPLE_RATE
    decode_ch = ch if ch > 0 else EXPECTED_CHANNELS

    # Single-pass EBU R128 True-Peak + bit-exact f32le PCM decode
    cmd = [
        "ffmpeg",
        "-nostdin",
        "-hide_banner",
        "-threads",
        "1",
        "-i",
        str(path),
        "-af",
        "ebur128=peak=true:framelog=quiet",
        "-f",
        "f32le",
        "-acodec",
        "pcm_f32le",
        "-",
    ]
    res = subprocess.run(cmd, capture_output=True)
    if res.returncode != 0:
        err_msg = res.stderr.decode("utf-8", errors="replace").strip().splitlines()[-3:]
        return (
            {
                "id": asset_id,
                "file": path.name,
                "suite": suite,
                **probe,
                "passed": False,
                "failures": failures + [f"ffmpeg_decode_error: {' | '.join(err_msg)}"],
            },
            None,
        )

    stderr_txt = res.stderr.decode("utf-8", errors="replace")
    try:
        ebur = parse_ebur128_summary(stderr_txt)
    except Exception as exc:
        ebur = {
            "integrated_lufs": float("nan"),
            "lra_lu": float("nan"),
            "true_peak_dbtp": float("nan"),
        }
        failures.append(str(exc))

    raw = np.frombuffer(res.stdout, dtype=np.float32)
    n_frames = raw.size // decode_ch
    if n_frames <= 0:
        return (
            {
                "id": asset_id,
                "file": path.name,
                "suite": suite,
                **probe,
                **ebur,
                "passed": False,
                "failures": failures + ["decoded 0 PCM frames"],
            },
            None,
        )

    pcm = raw[: n_frames * decode_ch].reshape(n_frames, decode_ch)
    duration_sec = n_frames / float(decode_sr)

    if duration_sec < min_duration_sec:
        failures.append(f"duration={duration_sec:.2f}s < min_duration={min_duration_sec:.1f}s")

    # Zero-copy / block-reduced stereo decorrelation & DC offset (avoids 368MB float64 allocations per track)
    if decode_ch >= 2:
        left_f32 = np.ascontiguousarray(pcm[:, 0])
        right_f32 = np.ascontiguousarray(pcm[:, 1])
        mean_l = float(np.mean(left_f32, dtype=np.float64))
        mean_r = float(np.mean(right_f32, dtype=np.float64))
        dc_offset = max(abs(mean_l), abs(mean_r))
        sum_ll = float(np.dot(left_f32, left_f32))
        sum_rr = float(np.dot(right_f32, right_f32))
        sum_lr = float(np.dot(left_f32, right_f32))
        var_l = max(0.0, sum_ll - n_frames * mean_l * mean_l)
        var_r = max(0.0, sum_rr - n_frames * mean_r * mean_r)
        cov_lr = sum_lr - n_frames * mean_l * mean_r
        denom = math.sqrt(var_l * var_r)
        corrcoef_lr = float(cov_lr / denom) if denom > 1e-20 else 1.0
        corrcoef_lr = max(-1.0, min(1.0, corrcoef_lr))
        stereo_decorrelation = 1.0 - abs(corrcoef_lr)
    else:
        mono_f32 = pcm[:, 0]
        dc_offset = abs(float(np.mean(mono_f32, dtype=np.float64)))
        corrcoef_lr = 1.0
        stereo_decorrelation = 0.0

    if stereo_decorrelation <= MIN_STEREO_DECORRELATION:
        failures.append(
            f"dual_mono_or_narrow_stereo: decorrelation={stereo_decorrelation:.4f} <= {MIN_STEREO_DECORRELATION}"
        )

    # EBU R128 loudness, True Peak & LRA checks
    i_lufs = ebur["integrated_lufs"]
    tp_dbtp = ebur["true_peak_dbtp"]
    lra_lu = ebur["lra_lu"]

    if math.isfinite(i_lufs) and not (LUFS_MIN <= i_lufs <= LUFS_MAX):
        failures.append(f"integrated_lufs={i_lufs:.2f} outside [{LUFS_MIN:.1f}, {LUFS_MAX:.1f}] LUFS")
    if math.isfinite(tp_dbtp) and tp_dbtp > TRUE_PEAK_MAX_DBTP:
        failures.append(f"true_peak={tp_dbtp:.2f} dBTP > {TRUE_PEAK_MAX_DBTP:.1f} dBTP")
    if math.isfinite(lra_lu) and lra_lu < LRA_MIN_LU:
        failures.append(f"lra={lra_lu:.2f} LU < {LRA_MIN_LU:.1f} LU")

    max_pos = float(np.max(pcm))
    min_neg = float(np.min(pcm))
    sample_peak_dbfs = dbfs_from_amplitude(max(abs(max_pos), abs(min_neg)))

    # Interior 1-second sliding RMS window dropout audit across [4.0s .. duration - 5.0s]
    # Exact O(N_hops) block reduction over 0.1s hops (10 hops = 1.0s window) with zero full-track float64 copy
    body_start_sec = BODY_GUARD_HEAD_SEC if duration_sec > 11.0 else min(1.0, duration_sec * 0.1)
    body_end_sec = (
        duration_sec - BODY_GUARD_TAIL_SEC
        if duration_sec > 11.0
        else max(body_start_sec + 1.1, duration_sec * 0.9)
    )
    b_start = max(0, int(round(body_start_sec * decode_sr)))
    b_end = min(n_frames, int(round(body_end_sec * decode_sr)))
    hops_per_win = max(1, int(round(SLIDING_RMS_WINDOW_SEC / SLIDING_RMS_HOP_SEC)))
    hop_frames = max(1, int(round(SLIDING_RMS_HOP_SEC * decode_sr)))
    win_frames = hops_per_win * hop_frames
    hop_sec = hop_frames / float(decode_sr)

    dropout_intervals: list[dict[str, float]] = []
    max_interior_dropout_sec = 0.0
    body_rms_min_dbfs = 0.0
    body_rms_median_dbfs = 0.0
    body_rms_max_dbfs = 0.0

    n_hops = (b_end - b_start) // hop_frames
    if n_hops >= hops_per_win:
        body_view = pcm[b_start : b_start + n_hops * hop_frames, : min(2, decode_ch)]
        blocks = body_view.reshape(n_hops, hop_frames * body_view.shape[1])
        hop_ms = np.mean(np.square(blocks), axis=1, dtype=np.float64)
        cs = np.empty(n_hops + 1, dtype=np.float64)
        cs[0] = 0.0
        np.cumsum(hop_ms, out=cs[1:])
        win_ms = (cs[hops_per_win:] - cs[:-hops_per_win]) / float(hops_per_win)
        win_db = 10.0 * np.log10(np.maximum(win_ms, 1e-24))

        body_rms_min_dbfs = float(np.min(win_db))
        body_rms_median_dbfs = float(np.median(win_db))
        body_rms_max_dbfs = float(np.max(win_db))

        below = win_db < DROPOUT_FLOOR_DBFS
        if np.any(below):
            run_start: int | None = None
            for idx_w, is_low in enumerate(below):
                if is_low and run_start is None:
                    run_start = idx_w
                elif not is_low and run_start is not None:
                    run_len = idx_w - run_start
                    gap_sec = run_len * hop_sec
                    if gap_sec > max_interior_dropout_sec:
                        max_interior_dropout_sec = gap_sec
                    if gap_sec > MAX_INTERIOR_DROPOUT_SEC:
                        t0_s = body_start_sec + run_start * hop_sec
                        t1_s = t0_s + gap_sec
                        dropout_intervals.append(
                            {
                                "start_sec": round(t0_s, 2),
                                "end_sec": round(t1_s, 2),
                                "duration_sec": round(gap_sec, 2),
                                "min_rms_dbfs": round(float(np.min(win_db[run_start:idx_w])), 2),
                            }
                        )
                    run_start = None
            if run_start is not None:
                run_len = len(below) - run_start
                gap_sec = run_len * hop_sec
                if gap_sec > max_interior_dropout_sec:
                    max_interior_dropout_sec = gap_sec
                if gap_sec > MAX_INTERIOR_DROPOUT_SEC:
                    t0_s = body_start_sec + run_start * hop_sec
                    t1_s = t0_s + gap_sec
                    dropout_intervals.append(
                        {
                            "start_sec": round(t0_s, 2),
                            "end_sec": round(t1_s, 2),
                            "duration_sec": round(gap_sec, 2),
                            "min_rms_dbfs": round(float(np.min(win_db[run_start:])), 2),
                        }
                    )

    if max_interior_dropout_sec > MAX_INTERIOR_DROPOUT_SEC:
        spans = ", ".join(
            f"{d['start_sec']:.1f}s..{d['end_sec']:.1f}s ({d['duration_sec']:.1f}s @ {d['min_rms_dbfs']:.1f} dBFS)"
            for d in dropout_intervals
        )
        failures.append(
            f"interior_dropout>{MAX_INTERIOR_DROPOUT_SEC:.1f}s below {DROPOUT_FLOOR_DBFS:.0f} dBFS: {spans}"
        )

    # Boundary click & DC offset checks
    b50_frames = max(1, min(n_frames, int(round(BOUNDARY_WINDOW_SEC * decode_sr))))
    ch_slice = min(2, decode_ch)
    first_50ms_rms_dbfs = dbfs_from_mean_square(
        float(np.mean(np.square(pcm[:b50_frames, :ch_slice]), dtype=np.float64))
    )
    last_50ms_rms_dbfs = dbfs_from_mean_square(
        float(np.mean(np.square(pcm[-b50_frames:, :ch_slice]), dtype=np.float64))
    )
    abs_first_sample = float(np.max(np.abs(pcm[0])))
    abs_last_sample = float(np.max(np.abs(pcm[-1])))

    if first_50ms_rms_dbfs >= BOUNDARY_RMS_MAX_DBFS:
        failures.append(f"first_50ms_rms={first_50ms_rms_dbfs:.2f} dBFS >= {BOUNDARY_RMS_MAX_DBFS:.1f} dBFS")
    if last_50ms_rms_dbfs >= BOUNDARY_RMS_MAX_DBFS:
        failures.append(f"last_50ms_rms={last_50ms_rms_dbfs:.2f} dBFS >= {BOUNDARY_RMS_MAX_DBFS:.1f} dBFS")
    if abs_first_sample >= BOUNDARY_SAMPLE_ABS_MAX:
        failures.append(f"abs(first_sample)={abs_first_sample:.6f} >= {BOUNDARY_SAMPLE_ABS_MAX}")
    if abs_last_sample >= BOUNDARY_SAMPLE_ABS_MAX:
        failures.append(f"abs(last_sample)={abs_last_sample:.6f} >= {BOUNDARY_SAMPLE_ABS_MAX}")
    if dc_offset >= DC_OFFSET_ABS_MAX:
        failures.append(f"dc_offset={dc_offset:.6f} >= {DC_OFFSET_ABS_MAX}")

    # Extract compact head/tail slices for 4.2s Dual-Deck Overlap Crossfade simulation
    seam_slices: TrackSeamSlices | None = None
    if decode_ch == 2 and decode_sr == EXPECTED_SAMPLE_RATE:
        eff_ov_sec = min(overlap_sec, max(0.08, duration_sec * 0.22))
        ov_frames = max(1, min(n_frames // 2, int(round(eff_ov_sec * decode_sr))))
        adj_end = min(n_frames, 2 * ov_frames)
        adj_pre_start = max(0, n_frames - 2 * ov_frames)
        adj_pre_end = n_frames - ov_frames

        post_head_ms = (
            float(np.mean(np.square(pcm[ov_frames:adj_end]), dtype=np.float64))
            if adj_end > ov_frames
            else float(np.mean(np.square(pcm), dtype=np.float64))
        )
        pre_tail_ms = (
            float(np.mean(np.square(pcm[adj_pre_start:adj_pre_end]), dtype=np.float64))
            if adj_pre_end > adj_pre_start
            else float(np.mean(np.square(pcm), dtype=np.float64))
        )

        seam_slices = TrackSeamSlices(
            asset_id=asset_id,
            suite=suite,
            sample_rate=decode_sr,
            duration_sec=duration_sec,
            head_overlap=pcm[:ov_frames].copy(),
            tail_overlap=pcm[-ov_frames:].copy(),
            post_head_body_ms=post_head_ms,
            pre_tail_body_ms=pre_tail_ms,
        )

    report = {
        "id": asset_id,
        "file": path.name,
        "suite": suite,
        "codec": codec,
        "sample_rate": sr,
        "channels": ch,
        "duration_sec": round(duration_sec, 3),
        "size_bytes": probe["size_bytes"],
        "stereo_corrcoef": round(corrcoef_lr, 5),
        "stereo_decorrelation": round(stereo_decorrelation, 5),
        "integrated_lufs": round(i_lufs, 2) if math.isfinite(i_lufs) else None,
        "true_peak_dbtp": round(tp_dbtp, 2) if math.isfinite(tp_dbtp) else None,
        "sample_peak_dbfs": round(sample_peak_dbfs, 2),
        "lra_lu": round(lra_lu, 2) if math.isfinite(lra_lu) else None,
        "body_rms_min_dbfs": round(body_rms_min_dbfs, 2),
        "body_rms_median_dbfs": round(body_rms_median_dbfs, 2),
        "body_rms_max_dbfs": round(body_rms_max_dbfs, 2),
        "max_interior_dropout_sec": round(max_interior_dropout_sec, 2),
        "interior_dropouts": dropout_intervals,
        "first_50ms_rms_dbfs": round(first_50ms_rms_dbfs, 2),
        "last_50ms_rms_dbfs": round(last_50ms_rms_dbfs, 2),
        "abs_first_sample": round(abs_first_sample, 6),
        "abs_last_sample": round(abs_last_sample, 6),
        "dc_offset": round(dc_offset, 6),
        "passed": len(failures) == 0,
        "failures": failures,
    }
    return report, seam_slices


def simulate_dual_deck_seam(
    kind: str,
    suite: str,
    out_track: TrackSeamSlices,
    in_track: TrackSeamSlices,
    is_primary_cycle: bool = True,
) -> dict[str, Any]:
    ov_frames = min(len(out_track.tail_overlap), len(in_track.head_overlap))
    overlap_sec = ov_frames / float(out_track.sample_rate)

    # Exact GhibliTayMusicScore.ts Dual-Deck linear ramps:
    # outgoing: 1.0 -> 0.0001 over overlapSec; incoming: 0.0001 -> 1.0 over overlapSec
    fade_out = np.linspace(1.0, 0.0001, ov_frames, dtype=np.float32)[:, None]
    fade_in = np.linspace(0.0001, 1.0, ov_frames, dtype=np.float32)[:, None]

    mixed = out_track.tail_overlap[-ov_frames:] * fade_out + in_track.head_overlap[:ov_frames] * fade_in
    mixed64 = mixed.astype(np.float64)
    seam_stereo_energy = 0.5 * (mixed64[:, 0] ** 2 + mixed64[:, 1] ** 2)

    seam_rms_dbfs = dbfs_from_mean_square(float(np.mean(seam_stereo_energy)))
    adj_body_ms = 0.5 * (out_track.pre_tail_body_ms + in_track.post_head_body_ms)
    adjacent_body_rms_dbfs = dbfs_from_mean_square(adj_body_ms)
    seam_delta_db = seam_rms_dbfs - adjacent_body_rms_dbfs
    seam_peak_dbfs = dbfs_from_amplitude(float(np.max(np.abs(mixed))))

    failures: list[str] = []
    if not (SEAM_DELTA_MIN_DB <= seam_delta_db <= SEAM_DELTA_MAX_DB):
        failures.append(
            f"seam_delta_db={seam_delta_db:+.2f} dB outside [{SEAM_DELTA_MIN_DB:+.1f}, {SEAM_DELTA_MAX_DB:+.1f}] dB"
        )
    if seam_peak_dbfs > SEAM_PEAK_MAX_DBFS:
        failures.append(f"seam_peak={seam_peak_dbfs:.2f} dBFS > {SEAM_PEAK_MAX_DBFS:.1f} dBFS")

    return {
        "kind": kind,
        "suite": suite,
        "from_id": out_track.asset_id,
        "to_id": in_track.asset_id,
        "primary_playlist_transition": is_primary_cycle,
        "overlap_sec": round(overlap_sec, 3),
        "seam_rms_dbfs": round(seam_rms_dbfs, 2),
        "adjacent_body_rms_dbfs": round(adjacent_body_rms_dbfs, 2),
        "seam_delta_db": round(seam_delta_db, 2),
        "seam_peak_dbfs": round(seam_peak_dbfs, 2),
        "passed": len(failures) == 0,
        "failures": failures,
    }


def print_human_tables(summary: dict[str, Any]) -> None:
    tracks: list[dict[str, Any]] = summary["tracks"]
    seams: list[dict[str, Any]] = summary["seams"]

    print("=" * 134)
    print(
        f"NA HANG VALLEY BGM PSYCHOACOUSTIC & SEAMLESS LOOP-SEAM QA REPORT "
        f"(tracks={summary['track_count']}, total={summary['total_duration_minutes']:.2f} min, "
        f"min_dur>={summary['thresholds']['min_duration_sec']:.1f}s, elapsed={summary['elapsed_sec']:.2f}s)"
    )
    print("=" * 134)
    header = (
        f"{'Track ID':<27} {'Suite':<17} {'Dur(s)':>7} {'Fmt':<10} "
        f"{'Decorr':>6} {'LUFS':>6} {'TP(dB)':>6} {'LRA':>5} "
        f"{'Drop(s)':>7} {'F50(dB)':>8} {'L50(dB)':>8} {'DC':>8} {'Status':<6}"
    )
    print(header)
    print("-" * 134)
    for t in tracks:
        fmt = f"{t.get('codec', '?')[:4]}/{t.get('sample_rate', 0)//1000}k/{t.get('channels', 0)}c"
        dur_s = f"{t['duration_sec']:.1f}" if "duration_sec" in t else "ERR"
        dec_s = f"{t['stereo_decorrelation']:.3f}" if "stereo_decorrelation" in t else "ERR"
        lufs_s = f"{t['integrated_lufs']:.1f}" if t.get("integrated_lufs") is not None else "ERR"
        tp_s = f"{t['true_peak_dbtp']:.1f}" if t.get("true_peak_dbtp") is not None else "ERR"
        lra_s = f"{t['lra_lu']:.1f}" if t.get("lra_lu") is not None else "ERR"
        drop_s = f"{t['max_interior_dropout_sec']:.1f}" if "max_interior_dropout_sec" in t else "ERR"
        f50_s = f"{t['first_50ms_rms_dbfs']:.1f}" if "first_50ms_rms_dbfs" in t else "ERR"
        l50_s = f"{t['last_50ms_rms_dbfs']:.1f}" if "last_50ms_rms_dbfs" in t else "ERR"
        dc_s = f"{t['dc_offset']:.5f}" if "dc_offset" in t else "ERR"
        st = "PASS" if t["passed"] else "FAIL"
        print(
            f"{t['id']:<27} {t['suite']:<17} {dur_s:>7} {fmt:<10} "
            f"{dec_s:>6} {lufs_s:>6} {tp_s:>6} {lra_s:>5} "
            f"{drop_s:>7} {f50_s:>8} {l50_s:>8} {dc_s:>8} {st:<6}"
        )
        for fail in t.get("failures", []):
            print(f"    [FAIL] {fail}")

    print("\n" + "=" * 134)
    print(
        f"DUAL-DECK OVERLAP CROSSFADE SEAM SIMULATION "
        f"(overlap={summary['thresholds']['overlap_sec']:.2f}s, "
        f"target delta=[{SEAM_DELTA_MIN_DB:+.1f}, {SEAM_DELTA_MAX_DB:+.1f}] dB, peak<={SEAM_PEAK_MAX_DBFS:.1f} dBFS)"
    )
    print("=" * 134)
    s_header = (
        f"{'Type':<14} {'Suite':<18} {'Transition (Outgoing Tail -> Incoming Head)':<55} "
        f"{'Seam(dB)':>9} {'Body(dB)':>9} {'Delta(dB)':>10} {'Peak(dB)':>9} {'Status':<6}"
    )
    print(s_header)
    print("-" * 134)
    for s in seams:
        pair_txt = f"{s['from_id']} -> {s['to_id']}"
        st = "PASS" if s["passed"] else "FAIL"
        print(
            f"{s['kind']:<14} {s['suite']:<18} {pair_txt:<55} "
            f"{s['seam_rms_dbfs']:>9.2f} {s['adjacent_body_rms_dbfs']:>9.2f} "
            f"{s['seam_delta_db']:>+10.2f} {s['seam_peak_dbfs']:>9.2f} {st:<6}"
        )
        for fail in s.get("failures", []):
            print(f"    [FAIL] {fail}")

    print("-" * 134)
    overall = "PASS" if summary["overall_passed"] else "FAIL"
    print(
        f"OVERALL VERDICT: {overall} | "
        f"Tracks Passed: {summary['tracks_passed']}/{summary['track_count']} | "
        f"Seams Passed: {summary['seams_passed']}/{summary['seam_count']} "
        f"(Self-Loop: {summary['self_seams_passed']}/{summary['self_seam_count']}, "
        f"Cross-Movement: {summary['cross_seams_passed']}/{summary['cross_seam_count']})"
    )
    print("=" * 134)


def main() -> int:
    if hasattr(signal, "SIGPIPE"):
        signal.signal(signal.SIGPIPE, signal.SIG_DFL)
    t_start = time.perf_counter()
    parser = argparse.ArgumentParser(
        description="Psychoacoustic Mastering & 4.2s Dual-Deck Loop-Seam QA Auditor for Na Hang BGM (.ogg)"
    )
    parser.add_argument(
        "--bgm-dir",
        type=Path,
        default=DEFAULT_BGM_DIR,
        help=f"Directory containing bgm_*.ogg files (default: {DEFAULT_BGM_DIR})",
    )
    parser.add_argument(
        "--min-duration",
        type=float,
        default=30.0,
        help="Minimum track duration in seconds (default: 30.0; pass 180 for full long-form gate)",
    )
    parser.add_argument(
        "--overlap",
        type=float,
        default=DEFAULT_OVERLAP_SEC,
        help=f"Dual-Deck linear crossfade overlap in seconds (default: {DEFAULT_OVERLAP_SEC})",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=os.cpu_count() or 8,
        help="Parallel process count for ffprobe/ffmpeg decoding",
    )
    parser.add_argument(
        "--json-out",
        type=Path,
        default=None,
        help="Optional path to write the JSON report (never touches na_hang_audio unless specified)",
    )
    parser.add_argument(
        "--json-only",
        action="store_true",
        help="Print only the JSON report to stdout (suppress human-readable tables)",
    )
    args = parser.parse_args()

    bgm_dir: Path = args.bgm_dir.resolve()
    if not bgm_dir.exists():
        print(f"ERROR: BGM directory does not exist: {bgm_dir}", file=sys.stderr)
        return 1

    # Ignore transient *.tmp.ogg files written during atomic ffmpeg mastering
    ogg_files = [
        p for p in sorted(bgm_dir.glob("bgm_*.ogg")) if not p.name.endswith(".tmp.ogg")
    ]
    if not ogg_files:
        print(f"ERROR: No bgm_*.ogg files found in {bgm_dir}", file=sys.stderr)
        return 1

    runtime_playlists = load_runtime_suite_playlists()
    suite_map: dict[str, str] = {}
    for suite_id, mov_ids in runtime_playlists.items():
        for mid in mov_ids:
            suite_map.setdefault(mid, suite_id)

    track_reports_by_id: dict[str, dict[str, Any]] = {}
    slices_by_id: dict[str, TrackSeamSlices] = {}

    max_workers = max(1, min(args.workers, len(ogg_files)))
    with concurrent.futures.ProcessPoolExecutor(max_workers=max_workers) as pool:
        fut_map = {
            pool.submit(
                analyze_single_track,
                p,
                float(args.min_duration),
                float(args.overlap),
                suite_map,
            ): p
            for p in ogg_files
        }
        for fut in concurrent.futures.as_completed(fut_map):
            rep, seam_slice = fut.result()
            track_reports_by_id[rep["id"]] = rep
            if seam_slice is not None:
                slices_by_id[rep["id"]] = seam_slice

    # Order tracks deterministically by suite order + runtime playlist order, then alphabetically
    ordered_ids: list[str] = []
    seen: set[str] = set()
    for suite_id in SUITE_ORDER:
        for mid in runtime_playlists.get(suite_id, []):
            if mid in track_reports_by_id and mid not in seen:
                ordered_ids.append(mid)
                seen.add(mid)
        for mid in sorted(track_reports_by_id):
            if mid not in seen and track_reports_by_id[mid].get("suite") == suite_id:
                ordered_ids.append(mid)
                seen.add(mid)
    for mid in sorted(track_reports_by_id):
        if mid not in seen:
            ordered_ids.append(mid)
            seen.add(mid)

    ordered_tracks = [track_reports_by_id[mid] for mid in ordered_ids]

    # 1. Self-looping 4.2s Dual-Deck seams (every track tail -> own head)
    self_seams: list[dict[str, Any]] = []
    for mid in ordered_ids:
        sl = slices_by_id.get(mid)
        if sl is not None:
            self_seams.append(simulate_dual_deck_seam("self_loop", sl.suite, sl, sl, True))

    # 2. Cross-movement 4.2s Dual-Deck seams across intra-suite movement pairs
    suites_present: dict[str, list[str]] = {}
    for suite_id, mov_ids in runtime_playlists.items():
        valid_mids = [mid for mid in mov_ids if mid in slices_by_id]
        if valid_mids:
            suites_present[suite_id] = valid_mids
    for mid in ordered_ids:
        if mid in slices_by_id:
            sl_suite = slices_by_id[mid].suite
            if mid not in suites_present.setdefault(sl_suite, []):
                suites_present[sl_suite].append(mid)

    cross_seams: list[dict[str, Any]] = []
    for suite_id, mids in suites_present.items():
        if len(mids) < 2:
            continue
        primary_pairs = {
            (mids[i], mids[(i + 1) % len(mids)]) for i in range(len(mids))
        }
        # Evaluate primary cyclic transitions first, then any extra intra-suite pairs (for N >= 3)
        for i in range(len(mids)):
            a_id = mids[i]
            b_id = mids[(i + 1) % len(mids)]
            cross_seams.append(
                simulate_dual_deck_seam(
                    "cross_movement",
                    suite_id,
                    slices_by_id[a_id],
                    slices_by_id[b_id],
                    True,
                )
            )
        for a_id in mids:
            for b_id in mids:
                if a_id != b_id and (a_id, b_id) not in primary_pairs:
                    cross_seams.append(
                        simulate_dual_deck_seam(
                            "cross_movement",
                            suite_id,
                            slices_by_id[a_id],
                            slices_by_id[b_id],
                            False,
                        )
                    )

    all_seams = self_seams + cross_seams
    tracks_passed = sum(1 for t in ordered_tracks if t["passed"])
    self_passed = sum(1 for s in self_seams if s["passed"])
    cross_passed = sum(1 for s in cross_seams if s["passed"])
    seams_passed = self_passed + cross_passed
    total_dur_sec = sum(float(t.get("duration_sec") or 0.0) for t in ordered_tracks)
    elapsed_sec = time.perf_counter() - t_start

    overall_passed = (tracks_passed == len(ordered_tracks)) and (seams_passed == len(all_seams))

    summary: dict[str, Any] = {
        "overall_passed": overall_passed,
        "bgm_dir": str(bgm_dir),
        "elapsed_sec": round(elapsed_sec, 3),
        "track_count": len(ordered_tracks),
        "tracks_passed": tracks_passed,
        "tracks_failed": len(ordered_tracks) - tracks_passed,
        "total_duration_sec": round(total_dur_sec, 2),
        "total_duration_minutes": round(total_dur_sec / 60.0, 2),
        "seam_count": len(all_seams),
        "seams_passed": seams_passed,
        "seams_failed": len(all_seams) - seams_passed,
        "self_seam_count": len(self_seams),
        "self_seams_passed": self_passed,
        "cross_seam_count": len(cross_seams),
        "cross_seams_passed": cross_passed,
        "thresholds": {
            "codec": EXPECTED_CODEC,
            "sample_rate_hz": EXPECTED_SAMPLE_RATE,
            "channels": EXPECTED_CHANNELS,
            "min_stereo_decorrelation": MIN_STEREO_DECORRELATION,
            "min_duration_sec": float(args.min_duration),
            "integrated_lufs_range": [LUFS_MIN, LUFS_MAX],
            "true_peak_max_dbtp": TRUE_PEAK_MAX_DBTP,
            "lra_min_lu": LRA_MIN_LU,
            "interior_body_window_guard_sec": [BODY_GUARD_HEAD_SEC, BODY_GUARD_TAIL_SEC],
            "interior_dropout_floor_dbfs": DROPOUT_FLOOR_DBFS,
            "max_interior_dropout_sec": MAX_INTERIOR_DROPOUT_SEC,
            "boundary_50ms_rms_max_dbfs": BOUNDARY_RMS_MAX_DBFS,
            "boundary_sample_abs_max": BOUNDARY_SAMPLE_ABS_MAX,
            "dc_offset_abs_max": DC_OFFSET_ABS_MAX,
            "overlap_sec": float(args.overlap),
            "seam_delta_range_db": [SEAM_DELTA_MIN_DB, SEAM_DELTA_MAX_DB],
            "seam_peak_max_dbfs": SEAM_PEAK_MAX_DBFS,
        },
        "failed_track_ids": [t["id"] for t in ordered_tracks if not t["passed"]],
        "failed_seams": [
            f"{s['kind']}:{s['from_id']}->{s['to_id']}" for s in all_seams if not s["passed"]
        ],
        "tracks": ordered_tracks,
        "seams": all_seams,
    }

    if args.json_out is not None:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")

    if args.json_only:
        print(json.dumps(summary, indent=2))
    else:
        print_human_tables(summary)
        print("\nJSON_REPORT_BEGIN")
        print(json.dumps(summary, indent=2))
        print("JSON_REPORT_END")

    return 0 if overall_passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
