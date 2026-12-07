"""Comprehensive unit and headless Blender tests for the Free Guy character pipeline."""

from __future__ import annotations

import json
import struct
from pathlib import Path
from typing import Any

import pytest
from tools.character_pipeline.backends import (
    LocalHunyuan3DMiniBackend,
    LocalTrellis2Backend,
    MeshyApiBackend,
    PaidApiGuardError,
    PreflightError,
    TripoApiBackend,
    require_paid_opt_in,
)
from tools.character_pipeline.blender_rig_optimize import (
    build_blender_optimize_command,
    build_gltf_transform_command,
    inspect_glb_with_blender,
    normalize_glb_with_blender,
)
from tools.character_pipeline.catalog import (
    get_character_target,
    get_hero_vertical_slice_targets,
    load_na_hang_cast,
)
from tools.character_pipeline.cli import main as cli_main
from tools.character_pipeline.cost_estimator import (
    DEFAULT_NA_HANG_CAST_SIZE,
    build_cost_estimate_report,
    estimate_single_backend_usd,
)
from tools.character_pipeline.env_audit import (
    MONITORED_API_KEY_NAMES,
    detect_api_key_presence,
    find_blender_executable,
)
from tools.character_pipeline.models import (
    BackendKind,
    DiskInfo,
    EnvironmentAudit,
    GpuInfo,
    LocalModelStatus,
    ToolStatus,
)
from tools.character_pipeline.validator import (
    REQUIRED_CORE_HUMANOID_BONES,
    validate_character_asset,
)


def _make_mock_audit(
    *,
    vram_gb: float = 48.3,
    free_disk_gb: float = 8.0,
    trellis_present: bool = True,
    blender_avail: bool = True,
    api_keys: dict[str, bool] | None = None,
) -> EnvironmentAudit:
    return EnvironmentAudit(
        gpu=GpuInfo(
            vendor="AMD",
            name="AMD Radeon Pro W7900",
            architecture="gfx1100",
            vram_total_gb=vram_gb,
            vram_free_gb=max(0.0, vram_gb - 9.0),
            compute_runtime="ROCm driver 7.0.0 (/opt/rocm)",
            torch_rocm_or_cuda_ready=True,
            torch_python_path="/home/user/.modly/extensions/trellis2/venv/bin/python",
        ),
        disk_root=DiskInfo(
            mount="/",
            total_gb=466.0,
            used_gb=466.0 - free_disk_gb,
            free_gb=free_disk_gb,
            used_percent=round(((466.0 - free_disk_gb) / 466.0) * 100.0, 1),
            low_space_warning=free_disk_gb < 15.0,
        ),
        cpu_cores=12,
        ram_total_gb=30.0,
        ram_available_gb=15.0,
        python_version="3.12.13",
        blender=ToolStatus(
            name="blender",
            available=blender_avail,
            path="/opt/blender/blender" if blender_avail else None,
            version="Blender 4.5.3 LTS" if blender_avail else None,
            extras={"rigify": True, "gltf2": True, "vrm": False} if blender_avail else {},
        ),
        node=ToolStatus(name="node", available=True, path="/usr/bin/node", version="v24.18.1"),
        gltf_transform=ToolStatus(name="gltf-transform", available=False),
        local_models=[
            LocalModelStatus(
                model_id="trellis2",
                display_name="TRELLIS.2 GGUF",
                present=trellis_present,
                model_path="/home/user/.modly/models/trellis2" if trellis_present else None,
                venv_python="/home/user/.modly/extensions/trellis2/venv/bin/python"
                if trellis_present
                else None,
                approx_vram_gb=10.0,
            ),
            LocalModelStatus(
                model_id="hunyuan3d-mini",
                display_name="Hunyuan3D-2mini",
                present=True,
                model_path="/home/user/.modly/models/hunyuan3d-mini",
                venv_python="/home/user/.modly/extensions/hunyuan3d-mini/venv/bin/python",
                approx_vram_gb=6.0,
            ),
        ],
        api_key_presence=api_keys or {k: False for k in MONITORED_API_KEY_NAMES},
        recommendations=[],
    )


def _write_synthetic_glb(
    path: Path,
    *,
    skinned: bool = True,
    with_vrm1: bool = True,
    roughness: float = 0.84,
    metallic: float = 0.02,
    min_y: float = 0.0,
    max_y: float = 1.55,
    extra_tris: int = 0,
) -> Path:
    """Create a minimal valid glTF 2.0 binary (`.glb`) for validator & Blender tests."""
    # Single triangle geometry (plus optional extra triangles for budget tests)
    positions = [
        -0.25, min_y, 0.0,
        0.25, min_y, 0.0,
        0.0, max_y, 0.0,
    ]
    indices = [0, 1, 2]
    for _ in range(extra_tris):
        indices.extend([0, 1, 2])

    pos_bytes = struct.pack(f"<{len(positions)}f", *positions)
    idx_bytes = struct.pack(f"<{len(indices)}I", *indices)

    # Pad each view to 4 bytes
    def _pad4(b: bytes) -> bytes:
        rem = len(b) % 4
        return b + (b"\x00" * (4 - rem) if rem else b"")

    pos_bytes = _pad4(pos_bytes)
    idx_bytes = _pad4(idx_bytes)

    bin_chunks = [pos_bytes, idx_bytes]
    buffer_views: list[dict[str, Any]] = [
        {"buffer": 0, "byteOffset": 0, "byteLength": len(pos_bytes), "target": 34962},
        {"buffer": 0, "byteOffset": len(pos_bytes), "byteLength": len(idx_bytes), "target": 34963},
    ]
    accessors: list[dict[str, Any]] = [
        {
            "bufferView": 0,
            "componentType": 5126,
            "count": 3,
            "type": "VEC3",
            "min": [-0.25, min_y, 0.0],
            "max": [0.25, max_y, 0.0],
        },
        {
            "bufferView": 1,
            "componentType": 5125,
            "count": len(indices),
            "type": "SCALAR",
        },
    ]

    attrs: dict[str, int] = {"POSITION": 0}
    nodes: list[dict[str, Any]] = [{"name": "CharacterMesh", "mesh": 0}]
    skins: list[dict[str, Any]] = []
    extensions: dict[str, Any] = {}
    extensions_used: list[str] = []

    if skinned:
        joints_bytes = _pad4(struct.pack("<12H", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0))
        weights_bytes = _pad4(struct.pack("<12f", 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0))
        j_off = sum(len(c) for c in bin_chunks)
        bin_chunks.append(joints_bytes)
        w_off = sum(len(c) for c in bin_chunks)
        bin_chunks.append(weights_bytes)

        buffer_views.append(
            {"buffer": 0, "byteOffset": j_off, "byteLength": len(joints_bytes), "target": 34962}
        )
        buffer_views.append(
            {"buffer": 0, "byteOffset": w_off, "byteLength": len(weights_bytes), "target": 34962}
        )
        accessors.append(
            {"bufferView": 2, "componentType": 5123, "count": 3, "type": "VEC4"}
        )
        accessors.append(
            {"bufferView": 3, "componentType": 5126, "count": 3, "type": "VEC4"}
        )
        attrs["JOINTS_0"] = 2
        attrs["WEIGHTS_0"] = 3

        joint_indices: list[int] = []
        human_bones: dict[str, dict[str, int]] = {}
        for bone_name in REQUIRED_CORE_HUMANOID_BONES:
            node_idx = len(nodes)
            nodes.append({"name": bone_name})
            joint_indices.append(node_idx)
            human_bones[bone_name] = {"node": node_idx}

        nodes[0]["skin"] = 0
        skins.append({"name": "HumanoidArmature", "joints": joint_indices})

        if with_vrm1:
            extensions_used.append("VRMC_vrm")
            extensions["VRMC_vrm"] = {
                "specVersion": "1.0",
                "meta": {"name": "BaHoa_RedDao_Slice", "licenseUrl": "https://vrm.dev/licenses/1.0/"},
                "humanoid": {"humanBones": human_bones},
                "expressions": {
                    "preset": {
                        "aa": {"morphTargetBinds": []},
                        "ih": {"morphTargetBinds": []},
                        "ou": {"morphTargetBinds": []},
                        "blink": {"morphTargetBinds": []},
                        "happy": {"morphTargetBinds": []},
                    }
                },
            }

    bin_blob = _pad4(b"".join(bin_chunks))
    gltf: dict[str, Any] = {
        "asset": {"version": "2.0", "generator": "freeguy-test"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": [
            {
                "name": "Body",
                "primitives": [{"attributes": attrs, "indices": 1, "material": 0, "mode": 4}],
                "extras": {"targetNames": ["aa", "blink", "happy"]} if with_vrm1 else {},
            }
        ],
        "materials": [
            {
                "name": "KazuoOgaGouache",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.72, 0.16, 0.16, 1.0],
                    "roughnessFactor": roughness,
                    "metallicFactor": metallic,
                },
            }
        ],
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_blob)}],
    }
    if skins:
        gltf["skins"] = skins
    if extensions:
        gltf["extensions"] = extensions
        gltf["extensionsUsed"] = extensions_used

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    pad_j = (4 - (len(json_bytes) % 4)) % 4
    json_bytes += b" " * pad_j

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_blob)
    header = struct.pack("<4sII", b"glTF", 2, total_len)
    chunk0 = struct.pack("<II", len(json_bytes), 0x4E4F534A) + json_bytes
    chunk1 = struct.pack("<II", len(bin_blob), 0x004E4942) + bin_blob
    path.write_bytes(header + chunk0 + chunk1)
    return path


# ---------------------------------------------------------------------------
# 1. Environment audit & secret-handling tests
# ---------------------------------------------------------------------------


def test_detect_api_key_presence_never_leaks_secret_values(tmp_path: Path) -> None:
    secret_sentinel = "sk-super-secret-value-MUST-NEVER-APPEAR"
    env_file = tmp_path / ".env"
    env_file.write_text(
        f"MESHY_API_KEY={secret_sentinel}\n"
        "TRIPO_API_KEY=\n"
        "# OPENAI_API_KEY=commented_out\n"
        "ELEVENLABS_API_KEY='el-secret-999'\n",
        encoding="utf-8",
    )
    presence = detect_api_key_presence(env_files=[env_file], extra_env={})

    assert presence["MESHY_API_KEY"] is True
    assert presence["ELEVENLABS_API_KEY"] is True
    assert presence["TRIPO_API_KEY"] is False
    assert presence["OPENAI_API_KEY"] is False
    # Verify strictly booleans and zero secret text anywhere
    assert all(isinstance(v, bool) for v in presence.values())
    serialized = json.dumps(presence)
    assert secret_sentinel not in serialized
    assert "el-secret-999" not in serialized


# ---------------------------------------------------------------------------
# 2. Cost estimator tests
# ---------------------------------------------------------------------------


def test_cost_estimator_31_villagers_local_is_zero_and_paid_consistent() -> None:
    report = build_cost_estimate_report(cast_size=DEFAULT_NA_HANG_CAST_SIZE, retry_factor=1.25)
    assert report.cast_size == 31
    assert len(report.options) == 5

    by_id = {opt.option_id: opt for opt in report.options}

    local = by_id["local_trellis2_blender"]
    assert local.is_paid is False
    assert local.per_character_base_usd == 0.0
    assert local.cast_with_retries_usd == 0.0
    assert local.estimated_total_out_of_pocket_usd == 0.0
    assert local.required_env_vars == []

    hybrid = by_id["hybrid_local_mesh_tripo_rig"]
    assert hybrid.is_paid is True
    assert hybrid.per_character_base_usd == 0.25
    assert hybrid.cast_base_usd == 7.75
    assert hybrid.required_env_vars == ["TRIPO_API_KEY"]

    tripo = by_id["tripo_full_api"]
    assert tripo.per_character_base_usd == 0.65
    assert tripo.cast_base_usd == 20.15
    assert tripo.cast_with_retries_usd > tripo.cast_base_usd

    meshy = by_id["meshy_full_api"]
    assert meshy.monthly_subscription_usd == 20.0
    assert meshy.per_character_base_usd == 0.70
    assert meshy.estimated_total_out_of_pocket_usd >= 20.0
    assert "MESHY_API_KEY" in meshy.required_env_vars

    assert estimate_single_backend_usd(BackendKind.LOCAL_TRELLIS2) == 0.0
    assert estimate_single_backend_usd(BackendKind.LOCAL_HUNYUAN3D_MINI) == 0.0
    assert estimate_single_backend_usd(BackendKind.TRIPO_API, count=1) == 0.65
    assert estimate_single_backend_usd(BackendKind.MESHY_API, count=1) == 0.70


# ---------------------------------------------------------------------------
# 3. Hero catalog & 31-villager cast tests
# ---------------------------------------------------------------------------


def test_na_hang_cast_has_31_villagers_and_hero_vertical_slices() -> None:
    cast = load_na_hang_cast()
    assert len(cast) == 31

    heroes = get_hero_vertical_slice_targets()
    hero_ids = {h.character_id for h in heroes}
    assert "south2_homestead_grandmother" in hero_ids
    assert "nahang_tay_weaver" in hero_ids

    red_dao = get_character_target("south2_homestead_grandmother")
    assert red_dao.culture_group == "red_dao"
    assert red_dao.height_m == pytest.approx(1.55)
    assert "Khăn đỏ" in red_dao.concept_prompt
    assert len(red_dao.reference_photos) == 2


# ---------------------------------------------------------------------------
# 4. Strict paid API safety gate tests (ZERO accidental spend!)
# ---------------------------------------------------------------------------


def test_require_paid_opt_in_blocks_without_flag_budget_or_key() -> None:
    secret_val = "meshy_live_secret_do_not_leak"

    # 1. Blocked when allow_paid=False
    with pytest.raises(PaidApiGuardError, match="allow-paid"):
        require_paid_opt_in(
            backend_name="Meshy",
            required_env_var="MESHY_API_KEY",
            estimated_cost_usd=0.70,
            allow_paid=False,
            max_budget_usd=5.0,
            env={"MESHY_API_KEY": secret_val},
        )

    # 2. Blocked when max_budget_usd < estimated_cost_usd
    with pytest.raises(PaidApiGuardError, match="max-budget-usd"):
        require_paid_opt_in(
            backend_name="Meshy",
            required_env_var="MESHY_API_KEY",
            estimated_cost_usd=0.70,
            allow_paid=True,
            max_budget_usd=0.50,
            env={"MESHY_API_KEY": secret_val},
        )

    # 3. Blocked when env var missing
    with pytest.raises(PaidApiGuardError, match="MESHY_API_KEY"):
        require_paid_opt_in(
            backend_name="Meshy",
            required_env_var="MESHY_API_KEY",
            estimated_cost_usd=0.70,
            allow_paid=True,
            max_budget_usd=5.0,
            env={},
        )

    # 4. Passes only when ALL 3 checks hold
    tok = require_paid_opt_in(
        backend_name="Meshy",
        required_env_var="MESHY_API_KEY",
        estimated_cost_usd=0.70,
        allow_paid=True,
        max_budget_usd=5.0,
        env={"MESHY_API_KEY": secret_val},
    )
    assert tok == secret_val


@pytest.mark.parametrize("backend_cls", [MeshyApiBackend, TripoApiBackend])
def test_paid_backends_never_call_http_in_dry_run_or_without_opt_in(
    backend_cls: type[MeshyApiBackend | TripoApiBackend],
    tmp_path: Path,
) -> None:
    http_calls: list[dict[str, Any]] = []

    def fake_http(**kwargs: Any) -> dict[str, str]:
        http_calls.append(kwargs)
        return {"status": "ok"}

    target = get_character_target("south2_homestead_grandmother")
    audit = _make_mock_audit()
    backend = backend_cls(
        http_client=fake_http,
        env={backend_cls.required_env_var: "dummy_key_123"},
    )

    # Dry-run MUST NEVER call HTTP even if allow_paid=True
    plan = backend.execute(
        target,
        tmp_path,
        audit,
        dry_run=True,
        allow_paid=True,
        max_budget_usd=10.0,
    )
    assert plan.dry_run is True
    assert http_calls == []

    # Live execute without --allow-paid MUST raise PaidApiGuardError and NOT call HTTP
    with pytest.raises(PaidApiGuardError):
        backend.execute(
            target,
            tmp_path,
            audit,
            dry_run=False,
            allow_paid=False,
            max_budget_usd=10.0,
        )
    assert http_calls == []

    # Live execute with --allow-paid + budget + key + injected transport succeeds cleanly
    backend.execute(
        target,
        tmp_path,
        audit,
        dry_run=False,
        allow_paid=True,
        max_budget_usd=2.0,
    )
    assert len(http_calls) == 1
    assert http_calls[0]["method"] == "POST"


# ---------------------------------------------------------------------------
# 5. Local GPU backend dry-run & low-disk safety tests
# ---------------------------------------------------------------------------


def test_local_gpu_backends_dry_run_and_low_disk_guard(tmp_path: Path) -> None:
    target = get_character_target("south2_homestead_grandmother")
    audit = _make_mock_audit(free_disk_gb=8.0, trellis_present=True)

    trellis = LocalTrellis2Backend()
    plan = trellis.execute(target, tmp_path, audit, dry_run=True)
    assert plan.estimated_cost_usd == 0.0
    assert plan.backend == BackendKind.LOCAL_TRELLIS2
    assert len(plan.stages) == 4
    assert any("nearly full" in w for w in plan.warnings)

    hy_mini = LocalHunyuan3DMiniBackend()
    plan_hy = hy_mini.execute(target, tmp_path, audit, dry_run=True)
    assert plan_hy.estimated_cost_usd == 0.0

    # Live execution must refuse if disk is critically below 2 GB
    crit_audit = _make_mock_audit(free_disk_gb=0.9, trellis_present=True)
    with pytest.raises(PreflightError, match="free"):
        trellis.execute(target, tmp_path, crit_audit, dry_run=False)


# ---------------------------------------------------------------------------
# 6. Pure-Python VRM 1.0 / SkinnedMesh validator tests
# ---------------------------------------------------------------------------


def test_validator_passes_valid_vrm1_skinned_character(tmp_path: Path) -> None:
    glb = _write_synthetic_glb(
        tmp_path / "ba_hoa.vrm",
        skinned=True,
        with_vrm1=True,
        roughness=0.84,
        metallic=0.02,
        min_y=0.0,
        max_y=1.55,
    )
    report = validate_character_asset(glb, require_skinned=True, require_vrm=True)
    assert report.passed is True
    assert report.is_valid_glb is True
    assert report.is_skinned is True
    assert report.vrm_spec_version == "1.0"
    assert report.joint_count == len(REQUIRED_CORE_HUMANOID_BONES)
    assert report.height_m == pytest.approx(1.55)
    assert {"aa", "ih", "ou", "blink", "happy"}.issubset(set(report.vrm_expression_names))


def test_validator_flags_rigid_unskinned_and_glossy_asset(tmp_path: Path) -> None:
    glb = _write_synthetic_glb(
        tmp_path / "rigid_glossy.glb",
        skinned=False,
        with_vrm1=False,
        roughness=0.20,
        metallic=0.75,
        min_y=0.18,
        max_y=1.78,
    )
    report = validate_character_asset(glb, require_skinned=True, require_vrm=False)
    assert report.passed is False
    assert report.is_skinned is False

    checks = {c.name: c for c in report.checks}
    assert checks["skinned_mesh"].passed is False
    assert checks["kazuo_oga_matte_materials"].passed is False
    assert checks["sole_grounding"].passed is False


# ---------------------------------------------------------------------------
# 7. CLI smoke tests & Blender headless integration tests
# ---------------------------------------------------------------------------


def test_cli_estimate_targets_and_dry_run(capsys: pytest.CaptureFixture[str], tmp_path: Path) -> None:
    assert cli_main(["estimate", "--cast-size", "31", "--json"]) == 0
    est_data = json.loads(capsys.readouterr().out)
    assert est_data["cast_size"] == 31
    assert est_data["options"][0]["estimated_total_out_of_pocket_usd"] == 0.0

    assert cli_main(["targets", "--heroes-only", "--json"]) == 0
    heroes_data = json.loads(capsys.readouterr().out)
    assert len(heroes_data) >= 2

    # Dry-run on paid backend succeeds with $0 spend and warning
    assert (
        cli_main(
            [
                "run",
                "--target",
                "south2_homestead_grandmother",
                "--backend",
                "tripo",
                "--output-dir",
                str(tmp_path),
                "--json",
            ]
        )
        == 0
    )
    run_data = json.loads(capsys.readouterr().out)
    assert run_data["dry_run"] is True
    assert any("PAID API GUARD" in w for w in run_data["warnings"])

    # Live --execute on paid backend WITHOUT --allow-paid returns exit code 2
    rc = cli_main(
        [
            "run",
            "--target",
            "south2_homestead_grandmother",
            "--backend",
            "meshy",
            "--execute",
            "--output-dir",
            str(tmp_path),
        ]
    )
    assert rc == 2
    err_txt = capsys.readouterr().err
    assert "BLOCKED" in err_txt


def test_blender_command_builders(tmp_path: Path) -> None:
    cmd = build_blender_optimize_command(
        blender_path="/opt/blender/blender",
        input_glb=tmp_path / "in.glb",
        output_glb=tmp_path / "out.glb",
        target_height_m=1.55,
    )
    assert cmd[0] == "/opt/blender/blender"
    assert "--background" in cmd
    assert "1.550" in cmd

    gt_cmd = build_gltf_transform_command(tmp_path / "in.glb", tmp_path / "out.glb")
    assert gt_cmd[:2] == ["gltf-transform", "optimize"]
    assert "draco" in gt_cmd


@pytest.mark.skipif(find_blender_executable() is None, reason="Blender not installed locally")
def test_blender_headless_inspect_and_normalize_roundtrip(tmp_path: Path) -> None:
    """Live $0 integration test using the machine's local Blender 4.5.3 LTS headless binary."""
    raw_glb = _write_synthetic_glb(
        tmp_path / "raw_unnormalized.glb",
        skinned=False,
        with_vrm1=False,
        roughness=0.25,
        metallic=0.60,
        min_y=0.20,
        max_y=2.20,
    )
    inspected = inspect_glb_with_blender(raw_glb)
    assert inspected["mesh_objects"] >= 1
    assert inspected["total_triangles"] >= 1
    assert inspected["height_m"] == pytest.approx(2.0, abs=0.05)

    out_glb = tmp_path / "normalized_gouache.glb"
    norm_info = normalize_glb_with_blender(
        raw_glb,
        out_glb,
        target_height_m=1.55,
        roughness_floor=0.74,
        metallic_ceiling=0.08,
    )
    assert out_glb.is_file()
    assert norm_info["target_height_m"] == pytest.approx(1.55)

    post_inspect = inspect_glb_with_blender(out_glb)
    assert post_inspect["height_m"] == pytest.approx(1.55, abs=0.05)
    assert post_inspect["min_y_gltf"] == pytest.approx(0.0, abs=0.02)
    mats = post_inspect["materials"]
    assert mats and mats[0]["roughness"] >= 0.739
    assert mats[0]["metallic"] <= 0.081
