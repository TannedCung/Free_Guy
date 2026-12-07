"""CLI entrypoint for Free Guy SOTA AI Character Generation & VRM 1.0 Validation Pipeline.

Usage examples:
  python -m tools.character_pipeline audit
  python -m tools.character_pipeline estimate --cast-size 31 --retry-factor 1.25
  python -m tools.character_pipeline targets --heroes-only
  python -m tools.character_pipeline run --target south2_homestead_grandmother --backend local-trellis2 --dry-run
  python -m tools.character_pipeline validate path/to/character.vrm --blender-inspect
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from tools.character_pipeline.backends import (
    CharacterBackend,
    LocalHunyuan3DMiniBackend,
    LocalTrellis2Backend,
    MeshyApiBackend,
    PaidApiGuardError,
    PreflightError,
    TripoApiBackend,
)
from tools.character_pipeline.blender_rig_optimize import inspect_glb_with_blender
from tools.character_pipeline.catalog import (
    find_repo_root,
    get_character_target,
    get_hero_vertical_slice_targets,
    load_na_hang_cast,
)
from tools.character_pipeline.cost_estimator import (
    DEFAULT_NA_HANG_CAST_SIZE,
    build_cost_estimate_report,
)
from tools.character_pipeline.env_audit import run_environment_audit
from tools.character_pipeline.models import BackendKind
from tools.character_pipeline.validator import validate_character_asset


def _get_backend(name: str) -> CharacterBackend:
    mapping: dict[str, CharacterBackend] = {
        BackendKind.LOCAL_TRELLIS2.value: LocalTrellis2Backend(),
        BackendKind.LOCAL_HUNYUAN3D_MINI.value: LocalHunyuan3DMiniBackend(),
        BackendKind.MESHY_API.value: MeshyApiBackend(),
        BackendKind.TRIPO_API.value: TripoApiBackend(),
    }
    if name not in mapping:
        raise ValueError(f"Unknown backend '{name}'. Choices: {', '.join(mapping)}")
    return mapping[name]


def _cmd_audit(args: argparse.Namespace) -> int:
    repo_root = find_repo_root()
    audit = run_environment_audit(
        repo_root=repo_root,
        probe_blender_addons=not args.skip_blender_probe,
    )
    if args.json:
        print(json.dumps(audit.to_dict(), indent=2))
        return 0

    print("=== Free Guy Local Compute & DCC Audit ===")
    gpu_label = (
        audit.gpu.name
        if audit.gpu.name.upper().startswith(audit.gpu.vendor.upper())
        else f"{audit.gpu.vendor} {audit.gpu.name}"
    )
    print(
        f"GPU:            {gpu_label} "
        f"({audit.gpu.vram_total_gb:.1f} GB total, {audit.gpu.vram_free_gb:.1f} GB free, "
        f"arch={audit.gpu.architecture or 'n/a'}, {audit.gpu.compute_runtime})"
    )
    print(
        f"PyTorch GPU:    {'READY' if audit.gpu.torch_rocm_or_cuda_ready else 'NOT READY'} "
        f"({audit.gpu.torch_python_path or 'none'})"
    )
    print(f"CPU / RAM:      {audit.cpu_cores} cores, {audit.ram_available_gb:.1f}/{audit.ram_total_gb:.1f} GiB available")
    disk_flag = " [LOW DISK WARNING!]" if audit.disk_root.low_space_warning else ""
    print(
        f"Disk (/):       {audit.disk_root.free_gb:.1f} GiB free / {audit.disk_root.total_gb:.1f} GiB "
        f"({audit.disk_root.used_percent:.1f}% used){disk_flag}"
    )
    print(
        f"Blender:        {audit.blender.version or 'NOT FOUND'} "
        f"({audit.blender.path or 'none'}) extras={audit.blender.extras}"
    )
    print(f"Node.js:        {audit.node.version or 'NOT FOUND'} ({audit.node.path or 'none'})")
    print(
        f"gltf-transform: {audit.gltf_transform.version or 'NOT INSTALLED'} "
        f"({audit.gltf_transform.path or 'none'})"
    )
    print("\n--- Pre-Cached Local 3D Models (0 download) ---")
    for m in audit.local_models:
        status = "CACHED" if m.present else "MISSING"
        print(f"  [{status:7s}] {m.model_id:15s} | {m.display_name} | {m.notes}")
    print("\n--- API Keys Present (NAMES ONLY; values never read/printed) ---")
    present = [k for k, v in audit.api_key_presence.items() if v]
    absent = [k for k, v in audit.api_key_presence.items() if not v]
    print(f"  Present: {', '.join(present) if present else '(none)'}")
    print(f"  Absent:  {', '.join(absent) if absent else '(none)'}")
    if audit.recommendations:
        print("\n--- Recommendations ---")
        for rec in audit.recommendations:
            print(f"  * {rec}")
    return 0


def _cmd_estimate(args: argparse.Namespace) -> int:
    report = build_cost_estimate_report(
        cast_size=args.cast_size,
        retry_factor=args.retry_factor,
        include_concept_art_2d=args.include_concept_art,
    )
    if args.json:
        print(json.dumps(report.to_dict(), indent=2))
        return 0

    print(
        f"=== Character Pipeline Cost Estimate (cast={report.cast_size}, "
        f"retry_factor={report.retry_factor:.2f}x, 2D_concept={report.include_concept_art_2d}) ==="
    )
    print(
        f"{'Option':46s} | {'1 Char':>8s} | {f'{report.cast_size} Chars':>9s} | "
        f"{'Out-of-Pocket':>13s} | Env Vars"
    )
    print("-" * 110)
    for opt in report.options:
        envs = ", ".join(opt.required_env_vars) if opt.required_env_vars else "(none - $0 local)"
        print(
            f"{opt.label[:46]:46s} | "
            f"${opt.per_character_base_usd:7.2f} | "
            f"${opt.cast_with_retries_usd:8.2f} | "
            f"${opt.estimated_total_out_of_pocket_usd:12.2f} | {envs}"
        )
    return 0


def _cmd_targets(args: argparse.Namespace) -> int:
    repo_root = find_repo_root()
    targets = (
        get_hero_vertical_slice_targets(repo_root=repo_root)
        if args.heroes_only
        else load_na_hang_cast(repo_root=repo_root)
    )
    if args.json:
        print(json.dumps([t.to_dict() for t in targets], indent=2, ensure_ascii=False))
        return 0

    print(f"=== Na Hang Character Targets ({len(targets)} shown) ===")
    for t in targets:
        tag = "[HERO SLICE]" if t.is_hero_vertical_slice else "            "
        print(
            f"{tag} {t.character_id:30s} | {t.display_name:12s} | "
            f"{t.height_m:.2f}m | {t.culture_group:16s} | refs={len(t.reference_photos)}"
        )
    return 0


def _cmd_run(args: argparse.Namespace) -> int:
    repo_root = find_repo_root()
    target = get_character_target(args.target, repo_root=repo_root)
    audit = run_environment_audit(repo_root=repo_root, probe_blender_addons=False)
    backend = _get_backend(args.backend)
    output_dir = Path(args.output_dir)
    input_image = Path(args.input_image) if args.input_image else None

    # Default to dry_run=True unless --execute is explicitly passed
    dry_run = not args.execute

    try:
        plan = backend.execute(
            target=target,
            output_dir=output_dir,
            audit=audit,
            dry_run=dry_run,
            allow_paid=args.allow_paid,
            max_budget_usd=args.max_budget_usd,
            input_image=input_image,
        )
    except (PaidApiGuardError, PreflightError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    if args.json:
        print(json.dumps(plan.to_dict(), indent=2, ensure_ascii=False))
        return 0

    mode = "DRY-RUN" if plan.dry_run else "EXECUTE"
    print(
        f"=== Pipeline Plan [{mode}] target={plan.target.character_id} "
        f"backend={plan.backend.value} est_cost=${plan.estimated_cost_usd:.2f} ==="
    )
    for st in plan.stages:
        flag = "READY" if st.ready else "BLOCKED"
        print(f"  [{flag:7s}] {st.stage}: {st.description} (${st.estimated_cost_usd:.2f})")
        if st.command_preview:
            print(f"            cmd: {' '.join(st.command_preview)}")
        if st.notes:
            print(f"            note: {st.notes}")
    if plan.warnings:
        print("\nWarnings:")
        for w in plan.warnings:
            print(f"  ! {w}")
    return 0


def _cmd_validate(args: argparse.Namespace) -> int:
    asset_path = Path(args.asset)
    report = validate_character_asset(
        asset_path,
        max_triangles=args.max_tris,
        require_skinned=not args.allow_unskinned,
        require_vrm=args.require_vrm,
    )
    blender_info = None
    if args.blender_inspect:
        blender_info = inspect_glb_with_blender(asset_path)

    if args.json:
        payload = report.to_dict()
        if blender_info is not None:
            payload["blender_inspection"] = blender_info
        print(json.dumps(payload, indent=2))
        return 0 if report.passed else 1

    status = "PASS" if report.passed else "FAIL"
    print(f"=== Asset Validation [{status}]: {report.asset_path} ===")
    print(
        f"  GLB valid={report.is_valid_glb} | Skinned={report.is_skinned} | "
        f"VRM={report.vrm_spec_version or 'none'} | Tris={report.triangle_count:,} | "
        f"Skins={report.skin_count} ({report.joint_count} joints) | Height={report.height_m}m"
    )
    for chk in report.checks:
        mark = "OK" if chk.passed else ("ERR" if chk.severity == "error" else "WARN")
        print(f"  [{mark:4s}] {chk.name}: {chk.detail}")
    if blender_info is not None:
        print(
            f"  [BLENDER {blender_info['blender_version']}] "
            f"meshes={blender_info['mesh_objects']} armatures={blender_info['armature_objects']} "
            f"tris={blender_info['total_triangles']:,} height={blender_info['height_m']}m"
        )
    return 0 if report.passed else 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="freeguy-char-pipeline",
        description="Free Guy SOTA AI Character Generation, Auto-Rigging & VRM 1.0 Validation CLI",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_audit = sub.add_parser("audit", help="Audit local GPU, ROCm/CUDA, disk, Blender & API key names")
    p_audit.add_argument("--json", action="store_true", help="Emit JSON output")
    p_audit.add_argument(
        "--skip-blender-probe",
        action="store_true",
        help="Skip launching Blender headless to probe Rigify/VRM addons",
    )
    p_audit.set_defaults(func=_cmd_audit)

    p_est = sub.add_parser("estimate", help="Estimate per-character and 31-villager cast costs")
    p_est.add_argument("--cast-size", type=int, default=DEFAULT_NA_HANG_CAST_SIZE)
    p_est.add_argument("--retry-factor", type=float, default=1.25)
    p_est.add_argument("--include-concept-art", action="store_true")
    p_est.add_argument("--json", action="store_true")
    p_est.set_defaults(func=_cmd_estimate)

    p_tgt = sub.add_parser("targets", help="List Na Hang villager targets and hero vertical slices")
    p_tgt.add_argument("--heroes-only", action="store_true")
    p_tgt.add_argument("--json", action="store_true")
    p_tgt.set_defaults(func=_cmd_targets)

    p_run = sub.add_parser("run", help="Plan (dry-run default) or execute a character generation run")
    p_run.add_argument(
        "--target",
        default="south2_homestead_grandmother",
        help="Character ID (default: south2_homestead_grandmother — Red Dao matriarch Bà Hoa)",
    )
    p_run.add_argument(
        "--backend",
        default=BackendKind.LOCAL_TRELLIS2.value,
        choices=[
            BackendKind.LOCAL_TRELLIS2.value,
            BackendKind.LOCAL_HUNYUAN3D_MINI.value,
            BackendKind.MESHY_API.value,
            BackendKind.TRIPO_API.value,
        ],
    )
    p_run.add_argument("--output-dir", default="/tmp/freeguy_character_pipeline")
    p_run.add_argument("--input-image", default=None)
    p_run.add_argument(
        "--dry-run",
        action="store_true",
        default=True,
        help="Print plan without spending credits or running GPU inference (default)",
    )
    p_run.add_argument(
        "--execute",
        action="store_true",
        help="Attempt live execution (paid APIs still require --allow-paid & --max-budget-usd)",
    )
    p_run.add_argument(
        "--allow-paid",
        action="store_true",
        help="Explicit opt-in required before any paid 3rd-party API can execute",
    )
    p_run.add_argument(
        "--max-budget-usd",
        type=float,
        default=0.0,
        help="Maximum approved spend in USD when --allow-paid is set",
    )
    p_run.add_argument("--json", action="store_true")
    p_run.set_defaults(func=_cmd_run)

    p_val = sub.add_parser("validate", help="Validate a .glb/.vrm character asset")
    p_val.add_argument("asset", help="Path to .glb or .vrm file")
    p_val.add_argument("--max-tris", type=int, default=25_000)
    p_val.add_argument("--allow-unskinned", action="store_true")
    p_val.add_argument("--require-vrm", action="store_true")
    p_val.add_argument("--blender-inspect", action="store_true")
    p_val.add_argument("--json", action="store_true")
    p_val.set_defaults(func=_cmd_validate)

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
