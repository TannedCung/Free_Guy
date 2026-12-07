#!/usr/bin/env bash
# 100% Headless Local Unity 6 LTS (6000.0.x) CI & WebGPU/WebGL2 Brotli Builder.
# Uses the installed Unity CLI (~/.local/bin/unity) + active UnityEntitlementLicense.xml + xvfb-run.
#
# Usage:
#   ./scripts/build_unity_web_headless.sh [--install-editor] [--with-tests]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
export PATH="${HOME}/.local/bin:${PATH}"
# Prevent Unity.ILPP.Runner (.NET WebApplicationBuilder) from exhausting Linux fs.inotify.max_user_instances=128
export DOTNET_USE_POLLING_FILE_WATCHER=1

INSTALL_EDITOR=false
RUN_TESTS=false

for arg in "$@"; do
  case "${arg}" in
    --install-editor) INSTALL_EDITOR=true ;;
    --with-tests) RUN_TESTS=true ;;
    -h|--help)
      sed -n '2,7p' "${BASH_SOURCE[0]}"
      exit 0
      ;;
    *)
      echo "Unknown argument: ${arg}" >&2
      exit 1
      ;;
  esac
done

cd "${REPO_ROOT}"

# 1. Compile GIS bundle & clean-slate GLB kit
PYTHON_BIN="${REPO_ROOT}/.venv/bin/python"
[[ -x "${PYTHON_BIN}" ]] || PYTHON_BIN="python3"

echo "[1/4] Compiling Na Hang GIS bundle & clean-slate GLB kit..."
"${PYTHON_BIN}" -m tools.gis_to_unity.compile_region --spec packages/regions/na_hang/region_spec.yaml
# AAA guard: the procedural clean-slate kit would overwrite the deployed AAA GLBs in
# clients/unity/Assets/_FreeGuy/Art/Models/ and apps/web/public/ghibli-kit/. Skip it when
# FG_SKIP_GLB_KIT=1 or when either AAA lock file exists.
if [[ "${FG_SKIP_GLB_KIT:-0}" == "1" \
   || -f "${REPO_ROOT}/apps/web/public/ghibli-kit/.aaa_lock" \
   || -f "${REPO_ROOT}/clients/unity/Assets/_FreeGuy/Art/Models/.aaa_lock" ]]; then
  echo "      Skipping tools.dcc_blender.generate_clean_glb_kit (AAA GLB lock active; FG_SKIP_GLB_KIT=${FG_SKIP_GLB_KIT:-0})."
else
  "${PYTHON_BIN}" -m tools.dcc_blender.generate_clean_glb_kit
fi

# 2. Optionally install Unity 6000.0 LTS + WebGL module via Unity CLI
find_unity_binary() {
  if [[ -n "${UNITY_EDITOR_BIN:-}" && -x "${UNITY_EDITOR_BIN}" ]]; then
    echo "${UNITY_EDITOR_BIN}"
    return 0
  fi
  local found
  found="$(find "${HOME}/Unity/Hub/Editor" /opt/unity -maxdepth 4 -type f -name "Unity" -executable 2>/dev/null | sort -Vr | head -n 1 || true)"
  if [[ -n "${found}" ]]; then
    echo "${found}"
    return 0
  fi
  return 1
}

if [[ "${INSTALL_EDITOR}" == "true" ]] && ! find_unity_binary >/dev/null; then
  if ! command -v unity >/dev/null 2>&1; then
    echo "Error: Unity CLI ('unity') not found in PATH (~/.local/bin/unity)." >&2
    exit 1
  fi

  AVAIL_GB="$(df -BG "${HOME}" | awk 'NR==2 {gsub("G","",$4); print $4+0}')"
  if [[ "${AVAIL_GB}" -lt 16 ]]; then
    echo "Error: Only ${AVAIL_GB} GB free on ${HOME} (need >= 16 GB free for Unity 6000.0 + WebGL + Library cache)." >&2
    exit 1
  fi

  echo "[2/4] Installing Unity 6000.0 LTS + WebGL module headlessly via Unity CLI..."
  unity install 6000.0 -m webgl -y --accept-eula --non-interactive --no-banner
  unity terms --accept --non-interactive --no-banner 2>/dev/null || true
  unity cache clean --non-interactive --no-banner || true
fi

if ! UNITY_BIN="$(find_unity_binary)"; then
  echo "Error: No Unity 6000.x Editor binary installed yet." >&2
  echo "Run: ./scripts/build_unity_web_headless.sh --install-editor --with-tests" >&2
  exit 1
fi

echo "Using Unity Editor binary: ${UNITY_BIN}"

PREFIX_CMD=()
if [[ "$(uname -s)" == "Linux" && -z "${DISPLAY:-}" && -z "${WAYLAND_DISPLAY:-}" ]]; then
  if command -v xvfb-run >/dev/null 2>&1; then
    PREFIX_CMD=(xvfb-run -a)
  fi
fi

mkdir -p "${REPO_ROOT}/build" "${REPO_ROOT}/apps/web/public/unity-build"

# 3. Headless EditMode unit tests
if [[ "${RUN_TESTS}" == "true" ]]; then
  echo "[3/4] Running headless EditMode tests..."
  "${PREFIX_CMD[@]}" "${UNITY_BIN}" \
    -batchmode -nographics -accept-apiupdate \
    -projectPath "${REPO_ROOT}/clients/unity" \
    -runTests -testPlatform EditMode \
    -testResults "${REPO_ROOT}/build/editmode-results.xml" \
    -logFile "${REPO_ROOT}/build/unity-editmode.log"
  echo "EditMode test results saved to build/editmode-results.xml"
else
  echo "[3/4] Skipping EditMode tests (pass --with-tests to run)."
fi

# 4. Headless WebGPU + WebGL2 Brotli build
echo "[4/4] Building Unity 6 Web (WebGPU + WebGL2 Brotli <= 30 MB)..."
"${PREFIX_CMD[@]}" "${UNITY_BIN}" \
  -batchmode -nographics -quit -accept-apiupdate \
  -projectPath "${REPO_ROOT}/clients/unity" \
  -executeMethod FreeGuy.Editor.FreeGuyWebBuildPipeline.BuildProductionWeb \
  -logFile "${REPO_ROOT}/build/unity-web-build.log"

chmod 644 "${REPO_ROOT}/apps/web/public/unity-build/"* 2>/dev/null || true
echo "Success! Staged Brotli files in ${REPO_ROOT}/apps/web/public/unity-build/:"
ls -lh "${REPO_ROOT}/apps/web/public/unity-build/"
