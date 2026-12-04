#!/usr/bin/env bash
# Fetch the latest pre-built Unity 6 Web (WebGPU + WebGL2 Brotli) bundle from GitHub Actions
# into frontend/public/unity-build/ and frontend/public/unity-addressables/ for developers
# who do not have Unity Hub 6000.0.38f1 installed locally.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

WORKFLOW_FILE="unity-web-ci.yml"
ARTIFACT_NAME="unity-web-dist"
BRANCH="${1:-main}"
RUN_ID="${2:-}"

if ! command -v gh >/dev/null 2>&1; then
  echo "Error: GitHub CLI ('gh') is required to download CI artifacts." >&2
  echo "Install from https://cli.github.com/ or switch locally with ?renderer=three." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

cd "${REPO_ROOT}"

if [[ -z "${RUN_ID}" ]]; then
  echo "Looking up latest successful '${WORKFLOW_FILE}' run on branch '${BRANCH}'..."
  RUN_ID="$(gh run list \
    --workflow "${WORKFLOW_FILE}" \
    --branch "${BRANCH}" \
    --status success \
    --limit 1 \
    --json databaseId \
    --jq '.[0].databaseId // empty')"
fi

if [[ -z "${RUN_ID}" ]]; then
  echo "Error: No successful '${WORKFLOW_FILE}' run found on branch '${BRANCH}'." >&2
  echo "Tip: Pass an explicit run ID via './scripts/fetch_unity_web_build.sh main <run_id>' or use ?renderer=three." >&2
  exit 1
fi

echo "Downloading artifact '${ARTIFACT_NAME}' from workflow run ${RUN_ID}..."
gh run download "${RUN_ID}" --name "${ARTIFACT_NAME}" --dir "${TMP_DIR}"

mkdir -p "${REPO_ROOT}/apps/web/public/unity-build"
mkdir -p "${REPO_ROOT}/apps/web/public/unity-addressables"

if [[ -d "${TMP_DIR}/apps/web/public/unity-build" ]]; then
  cp -rf "${TMP_DIR}/apps/web/public/unity-build/"* "${REPO_ROOT}/apps/web/public/unity-build/"
elif [[ -d "${TMP_DIR}/frontend/public/unity-build" ]]; then
  cp -rf "${TMP_DIR}/frontend/public/unity-build/"* "${REPO_ROOT}/apps/web/public/unity-build/"
elif [[ -d "${TMP_DIR}/build/WebGL/FreeGuyWeb/Build" ]]; then
  cp -rf "${TMP_DIR}/build/WebGL/FreeGuyWeb/Build/"* "${REPO_ROOT}/apps/web/public/unity-build/"
fi

if [[ -d "${TMP_DIR}/apps/web/public/unity-addressables" ]]; then
  cp -rf "${TMP_DIR}/apps/web/public/unity-addressables/"* "${REPO_ROOT}/apps/web/public/unity-addressables/" 2>/dev/null || true
elif [[ -d "${TMP_DIR}/frontend/public/unity-addressables" ]]; then
  cp -rf "${TMP_DIR}/frontend/public/unity-addressables/"* "${REPO_ROOT}/apps/web/public/unity-addressables/" 2>/dev/null || true
fi

echo "Unity Web bundle installed into:"
echo "  - ${REPO_ROOT}/apps/web/public/unity-build/"
ls -lh "${REPO_ROOT}/apps/web/public/unity-build/"
