"""Local compute, GPU (ROCm/CUDA), disk, Blender, and API key-name auditor.

SECURITY INVARIANT:
This module NEVER reads, stores, returns, or prints secret values from `.env` files
or process environment variables. It ONLY checks whether specific key names are present
with a non-empty value.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
from collections.abc import Iterable
from pathlib import Path

from tools.character_pipeline.models import (
    DiskInfo,
    EnvironmentAudit,
    GpuInfo,
    LocalModelStatus,
    ToolStatus,
)

# Relevant external API environment variable names (names ONLY — never print values).
MONITORED_API_KEY_NAMES: tuple[str, ...] = (
    "MESHY_API_KEY",
    "TRIPO_API_KEY",
    "RODIN_API_KEY",
    "HYPER3D_API_KEY",
    "OPENAI_API_KEY",
    "FAL_KEY",
    "REPLICATE_API_TOKEN",
    "HF_TOKEN",
    "ELEVENLABS_API_KEY",
)

LOW_DISK_THRESHOLD_GB = 15.0

_COMMON_BLENDER_CANDIDATES: tuple[Path, ...] = (
    Path.home() / "Downloads" / "blender-4.5.3-linux-x64" / "blender",
    Path("/usr/local/bin/blender"),
    Path("/snap/bin/blender"),
)


def _run_cmd(args: list[str], timeout: float = 8.0) -> tuple[int, str]:
    try:
        proc = subprocess.run(
            args,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        return proc.returncode, (proc.stdout + "\n" + proc.stderr).strip()
    except (OSError, subprocess.SubprocessError):
        return 127, ""


def detect_gpu(home_dir: Path | None = None) -> GpuInfo:
    """Detect local NVIDIA CUDA or AMD ROCm GPU and PyTorch acceleration readiness."""
    home = home_dir or Path.home()

    # 1. Try NVIDIA first
    if shutil.which("nvidia-smi"):
        rc, out = _run_cmd(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.total,memory.free,driver_version,compute_cap",
                "--format=csv,noheader,nounits",
            ]
        )
        if rc == 0 and out:
            first_line = out.splitlines()[0]
            parts = [p.strip() for p in first_line.split(",")]
            if len(parts) >= 5:
                total_gb = round(float(parts[1]) / 1024.0, 2)
                free_gb = round(float(parts[2]) / 1024.0, 2)
                torch_py = _find_accelerated_torch_python(home)
                return GpuInfo(
                    vendor="NVIDIA",
                    name=parts[0],
                    architecture=f"sm_{parts[4].replace('.', '')}",
                    vram_total_gb=total_gb,
                    vram_free_gb=free_gb,
                    compute_runtime=f"CUDA driver {parts[3]}",
                    torch_rocm_or_cuda_ready=torch_py is not None,
                    torch_python_path=torch_py,
                )

    # 2. Try AMD ROCm / sysfs DRM
    vram_total_gb, vram_free_gb = _read_amd_sysfs_vram()
    rocm_smi = shutil.which("rocm-smi")
    if rocm_smi or vram_total_gb > 0:
        gpu_name = "AMD Radeon GPU"
        gfx_arch: str | None = None
        driver_ver = "unknown"
        if rocm_smi:
            rc, out = _run_cmd(
                [rocm_smi, "--showproductname", "--showmeminfo", "vram", "--showdriverversion"]
            )
            if rc == 0:
                m_series = re.search(r"Card Series:\s*(.+)", out)
                if m_series:
                    gpu_name = m_series.group(1).strip()
                m_gfx = re.search(r"GFX Version:\s*(\S+)", out)
                if m_gfx:
                    gfx_arch = m_gfx.group(1).strip()
                m_drv = re.search(r"Driver version:\s*(\S+)", out)
                if m_drv:
                    driver_ver = m_drv.group(1).strip()
                m_tot = re.search(r"VRAM Total Memory \(B\):\s*(\d+)", out)
                m_used = re.search(r"VRAM Total Used Memory \(B\):\s*(\d+)", out)
                if m_tot:
                    tot_b = int(m_tot.group(1))
                    used_b = int(m_used.group(1)) if m_used else 0
                    vram_total_gb = round(tot_b / 1e9, 2)
                    vram_free_gb = round(max(0, tot_b - used_b) / 1e9, 2)

        torch_py = _find_accelerated_torch_python(home)
        runtime_str = f"ROCm driver {driver_ver}"
        if Path("/opt/rocm").exists():
            runtime_str += " (/opt/rocm)"
        return GpuInfo(
            vendor="AMD",
            name=gpu_name,
            architecture=gfx_arch,
            vram_total_gb=vram_total_gb,
            vram_free_gb=vram_free_gb,
            compute_runtime=runtime_str,
            torch_rocm_or_cuda_ready=torch_py is not None,
            torch_python_path=torch_py,
        )

    return GpuInfo(
        vendor="NONE",
        name="No discrete CUDA/ROCm GPU detected",
        architecture=None,
        vram_total_gb=0.0,
        vram_free_gb=0.0,
        compute_runtime="cpu-only",
        torch_rocm_or_cuda_ready=False,
        torch_python_path=None,
    )


def _read_amd_sysfs_vram() -> tuple[float, float]:
    drm_root = Path("/sys/class/drm")
    if not drm_root.exists():
        return 0.0, 0.0
    for card in sorted(drm_root.glob("card*/device")):
        tot_file = card / "mem_info_vram_total"
        used_file = card / "mem_info_vram_used"
        if tot_file.exists():
            try:
                tot_b = int(tot_file.read_text().strip())
                used_b = int(used_file.read_text().strip()) if used_file.exists() else 0
                return round(tot_b / 1e9, 2), round(max(0, tot_b - used_b) / 1e9, 2)
            except (OSError, ValueError):
                continue
    return 0.0, 0.0


def _find_accelerated_torch_python(home: Path) -> str | None:
    """Locate a Python interpreter on this host with PyTorch GPU acceleration available."""
    candidates = [
        home / ".modly" / "extensions" / "trellis2" / "venv" / "bin" / "python",
        home / ".modly" / "extensions" / "hunyuan3d-mini" / "venv" / "bin" / "python",
        home / "side_proj" / "argos-01" / ".venv-rocm" / "bin" / "python",
        Path(sys.executable),
    ]
    for py in candidates:
        if not py.is_file() or not os.access(py, os.X_OK):
            continue
        rc, out = _run_cmd(
            [str(py), "-c", "import torch; print('OK' if torch.cuda.is_available() else 'NO')"],
            timeout=15.0,
        )
        if rc == 0 and "OK" in out.splitlines():
            return str(py)
    return None


def detect_disk(path: Path | str = "/") -> DiskInfo:
    """Check free space on the given mount path."""
    usage = shutil.disk_usage(str(path))
    total_gb = round(usage.total / (1024**3), 2)
    used_gb = round(usage.used / (1024**3), 2)
    free_gb = round(usage.free / (1024**3), 2)
    used_pct = round((usage.used / usage.total) * 100.0, 1) if usage.total else 0.0
    return DiskInfo(
        mount=str(path),
        total_gb=total_gb,
        used_gb=used_gb,
        free_gb=free_gb,
        used_percent=used_pct,
        low_space_warning=free_gb < LOW_DISK_THRESHOLD_GB,
    )


def detect_ram_gb() -> tuple[float, float]:
    """Read total and available RAM in GiB from `/proc/meminfo` (Linux)."""
    meminfo = Path("/proc/meminfo")
    if not meminfo.exists():
        return 0.0, 0.0
    total_kb = 0
    avail_kb = 0
    for line in meminfo.read_text(encoding="utf-8", errors="ignore").splitlines():
        if line.startswith("MemTotal:"):
            total_kb = int(line.split()[1])
        elif line.startswith("MemAvailable:"):
            avail_kb = int(line.split()[1])
    return round(total_kb / (1024**2), 2), round(avail_kb / (1024**2), 2)


def find_blender_executable(extra_candidates: Iterable[Path] = ()) -> Path | None:
    """Resolve Blender executable from env var, `$PATH`, or standard install paths."""
    env_blender = os.environ.get("BLENDER_BIN")
    if env_blender:
        p = Path(env_blender)
        if p.is_file() and os.access(p, os.X_OK):
            return p

    on_path = shutil.which("blender")
    if on_path:
        return Path(on_path)

    for candidate in (*extra_candidates, *_COMMON_BLENDER_CANDIDATES):
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return candidate

    downloads = Path.home() / "Downloads"
    if downloads.exists():
        for match in sorted(downloads.glob("blender-*/blender"), reverse=True):
            if match.is_file() and os.access(match, os.X_OK):
                return match
    return None


def detect_blender(probe_addons: bool = False) -> ToolStatus:
    """Detect Blender installation, version, and optionally Rigify / VRM addon availability."""
    exe = find_blender_executable()
    if not exe:
        return ToolStatus(name="blender", available=False)

    rc, out = _run_cmd([str(exe), "--version"], timeout=10.0)
    version = out.splitlines()[0].strip() if rc == 0 and out else None
    extras: dict[str, object] = {}

    if probe_addons:
        rc_a, out_a = _run_cmd(
            [
                str(exe),
                "--background",
                "--factory-startup",
                "--python-expr",
                (
                    "import addon_utils, json; "
                    "mods = [m.__name__ for m in addon_utils.modules()]; "
                    "print('ADDONS_JSON:' + json.dumps({"
                    "'rigify': any('rigify' in m.lower() for m in mods), "
                    "'gltf2': any('gltf' in m.lower() for m in mods), "
                    "'vrm': any('vrm' in m.lower() for m in mods)"
                    "}))"
                ),
            ],
            timeout=20.0,
        )
        if rc_a == 0:
            for line in out_a.splitlines():
                if line.startswith("ADDONS_JSON:"):
                    import json

                    extras = json.loads(line.split("ADDONS_JSON:", 1)[1])
                    break

    return ToolStatus(
        name="blender",
        available=rc == 0,
        path=str(exe),
        version=version,
        extras=extras,
    )


def detect_node_and_gltf_transform() -> tuple[ToolStatus, ToolStatus]:
    """Check Node.js and `gltf-transform` CLI availability."""
    node_path = shutil.which("node")
    if node_path:
        rc, out = _run_cmd([node_path, "--version"])
        node_status = ToolStatus(
            name="node",
            available=rc == 0,
            path=node_path,
            version=out.splitlines()[0].strip() if rc == 0 and out else None,
        )
    else:
        node_status = ToolStatus(name="node", available=False)

    gt_path = shutil.which("gltf-transform")
    if gt_path:
        rc, out = _run_cmd([gt_path, "--version"])
        gt_status = ToolStatus(
            name="gltf-transform",
            available=rc == 0,
            path=gt_path,
            version=out.splitlines()[0].strip() if rc == 0 and out else None,
        )
    else:
        gt_status = ToolStatus(name="gltf-transform", available=False)

    return node_status, gt_status


def detect_local_models(home_dir: Path | None = None) -> list[LocalModelStatus]:
    """Check pre-downloaded local open-source 3D AI model weights on disk (0 downloads)."""
    home = home_dir or Path.home()
    statuses: list[LocalModelStatus] = []

    # 1. Microsoft TRELLIS.2 GGUF (via Modly cache)
    trellis_dir = home / ".modly" / "models" / "trellis2"
    trellis_venv = home / ".modly" / "extensions" / "trellis2" / "venv" / "bin" / "python"
    trellis_present = (trellis_dir / "pipeline.json").is_file()
    statuses.append(
        LocalModelStatus(
            model_id="trellis2",
            display_name="Microsoft TRELLIS.2 GGUF (Image-to-3D + PBR Texture)",
            present=trellis_present,
            model_path=str(trellis_dir) if trellis_present else None,
            venv_python=str(trellis_venv) if trellis_venv.is_file() else None,
            approx_vram_gb=10.0,
            notes=(
                "Complete shape + texture + refiner pipeline already cached locally ($0, 0 download)."
                if trellis_present
                else "Not cached locally (~11 GB disk required)."
            ),
        )
    )

    # 2. Tencent Hunyuan3D-2mini
    hy_mini_dir = home / ".modly" / "models" / "hunyuan3d-mini"
    hy_mini_venv = home / ".modly" / "extensions" / "hunyuan3d-mini" / "venv" / "bin" / "python"
    hy_mini_present = hy_mini_dir.is_dir() and any(hy_mini_dir.iterdir())
    statuses.append(
        LocalModelStatus(
            model_id="hunyuan3d-mini",
            display_name="Tencent Hunyuan3D-2mini (Fast Image-to-Mesh)",
            present=hy_mini_present,
            model_path=str(hy_mini_dir) if hy_mini_present else None,
            venv_python=str(hy_mini_venv) if hy_mini_venv.is_file() else None,
            approx_vram_gb=6.0,
            notes=(
                "Cached locally (~8 GB). Generates clean base geometry; pair with Blender or paint pass."
                if hy_mini_present
                else "Not cached locally (~8 GB disk required)."
            ),
        )
    )

    # 3. UniRig (open-source auto-rigger — check common locations without downloading)
    unirig_candidates = [
        home / ".cache" / "huggingface" / "hub" / "models--VAST-AI--UniRig",
        home / ".modly" / "models" / "unirig",
    ]
    unirig_path = next((p for p in unirig_candidates if p.is_dir() and any(p.iterdir())), None)
    statuses.append(
        LocalModelStatus(
            model_id="unirig",
            display_name="VAST-AI UniRig (Open-Source Auto-Rigging & Skinning)",
            present=unirig_path is not None,
            model_path=str(unirig_path) if unirig_path else None,
            venv_python=None,
            approx_vram_gb=12.0,
            notes=(
                "Cached locally for automated skeleton + skin weight prediction."
                if unirig_path
                else "Not installed (~4 GB weights; do not download until root disk has >15 GB free)."
            ),
        )
    )

    return statuses


def detect_api_key_presence(
    env_files: Iterable[Path] = (),
    extra_env: dict[str, str] | None = None,
) -> dict[str, bool]:
    """Return ONLY booleans indicating whether monitored API key names exist and are non-empty.

    NEVER returns, logs, or stores the actual key values.
    """
    env_source = extra_env if extra_env is not None else dict(os.environ)
    present_names: set[str] = {
        k for k in MONITORED_API_KEY_NAMES if bool(env_source.get(k, "").strip())
    }

    for env_file in env_files:
        if not env_file.is_file():
            continue
        try:
            for raw_line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                key = key.strip()
                if key in MONITORED_API_KEY_NAMES and value.strip().strip('"').strip("'"):
                    present_names.add(key)
        except OSError:
            continue

    return {key: (key in present_names) for key in MONITORED_API_KEY_NAMES}


def _default_env_files(repo_root: Path | None = None) -> list[Path]:
    files: list[Path] = []
    if repo_root:
        files.append(repo_root / ".env")
        # Also inspect main git worktree root if running from a share worktree
        rc, common_dir = _run_cmd(["git", "-C", str(repo_root), "rev-parse", "--git-common-dir"])
        if rc == 0 and common_dir:
            main_root = Path(common_dir).resolve().parent
            if main_root != repo_root.resolve():
                files.append(main_root / ".env")
    return files


def run_environment_audit(
    repo_root: Path | None = None,
    probe_blender_addons: bool = True,
    home_dir: Path | None = None,
) -> EnvironmentAudit:
    """Run a complete local hardware, DCC, cached-model, and API-key-presence audit."""
    gpu = detect_gpu(home_dir=home_dir)
    disk = detect_disk("/")
    ram_total, ram_avail = detect_ram_gb()
    blender = detect_blender(probe_addons=probe_blender_addons)
    node, gltf_transform = detect_node_and_gltf_transform()
    local_models = detect_local_models(home_dir=home_dir)
    api_keys = detect_api_key_presence(env_files=_default_env_files(repo_root))

    recs: list[str] = []
    if gpu.vendor == "AMD" and gpu.vram_total_gb >= 24.0:
        recs.append(
            f"Local {gpu.name} ({gpu.vram_total_gb:.1f} GB VRAM, {gpu.architecture or 'ROCm'}) "
            "has ample VRAM to run TRELLIS.2, Hunyuan3D-2mini, and UniRig 100% locally at $0."
        )
    elif gpu.vendor == "NVIDIA" and gpu.vram_total_gb >= 12.0:
        recs.append(
            f"Local {gpu.name} ({gpu.vram_total_gb:.1f} GB VRAM) can run local image-to-3D at $0."
        )
    else:
        recs.append(
            "No high-VRAM local GPU detected; use 3rd-party API (Tripo/Meshy) after cost approval."
        )

    if disk.low_space_warning:
        recs.append(
            f"CRITICAL DISK WARNING: Only {disk.free_gb:.1f} GB free on {disk.mount} "
            f"({disk.used_percent:.0f}% used). Reuse already-cached TRELLIS.2 / Hunyuan3D-2mini "
            "weights ($0, 0 bytes download) and DO NOT download multi-GB models until disk is freed."
        )

    if blender.available:
        vrm_addon = bool(blender.extras.get("vrm"))
        if not vrm_addon:
            recs.append(
                "Blender is ready for headless GLB inspection/Rigify/material normalization; "
                "install the lightweight (~5 MB) VRM Add-on for Blender for native `.vrm` 1.0 export."
            )
    else:
        recs.append("Install Blender 4.2+ LTS for headless rigging, decimation, and VRM export.")

    if not gltf_transform.available:
        recs.append(
            "Optional: install `@gltf-transform/cli` for Draco/Meshopt + KTX2 texture compression."
        )

    return EnvironmentAudit(
        gpu=gpu,
        disk_root=disk,
        cpu_cores=os.cpu_count() or 1,
        ram_total_gb=ram_total,
        ram_available_gb=ram_avail,
        python_version=sys.version.split()[0],
        blender=blender,
        node=node,
        gltf_transform=gltf_transform,
        local_models=local_models,
        api_key_presence=api_keys,
        recommendations=recs,
    )
