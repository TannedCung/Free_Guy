#!/usr/bin/env bash
# Non-destructive git history scrub helper (defaults to --dry-run).
# Rewrites git history using `git filter-repo` to purge historical secrets and
# heavy binary blobs prior to making a repository public or mirroring.
#
# Usage:
#   ./scripts/purge_git_history.sh              # Dry run (safe preview)
#   ./scripts/purge_git_history.sh --execute    # Actually rewrites git history on a fresh clone

set -euo pipefail

EXECUTE=0
if [[ "${1:-}" == "--execute" ]]; then
  EXECUTE=1
fi

PATHS_TO_PURGE=(
  ".env"
  "db.sqlite3"
  "frontend_server/db.sqlite3"
  "apps/api/db.sqlite3"
  "Cute RPG World 40 usd packet"
  "apps/api/static_dirs/assets/na_hang_audio"
  "apps/api/static_dirs/assets/na_hang"
  "apps/api/static_dirs/assets/na_hang_v2"
  "apps/api/static_dirs/assets/the_ville/visuals"
  "apps/api/static_dirs/assets/characters"
  "apps/api/static_dirs/assets/speech_bubble"
  "apps/api/static_dirs/assets/atlas"
  "frontend/public/ghibli-kit"
  "apps/web/public/ghibli-kit"
  "frontend/public/unity-build"
  "apps/web/public/unity-build"
  "test/emb.py"
)

GLOBS_TO_PURGE=(
  "*.sqlite3"
  "*.mp4"
  "*.mov"
  "*.avi"
  "*.glb"
  "*.ogg"
  "*.unityweb"
)

echo "======================================================================"
echo "Free Guy Git History Purge Plan"
echo "======================================================================"
echo "Paths slated for removal:"
for p in "${PATHS_TO_PURGE[@]}"; do
  echo "  - $p"
done
echo "Globs slated for removal:"
for g in "${GLOBS_TO_PURGE[@]}"; do
  echo "  - $g"
done
echo
echo "MANDATORY CREDENTIAL ROTATION CHECKLIST AFTER HISTORY REWRITE:"
echo "  [ ] DJANGO_SECRET_KEY (generate a fresh 64+ char key per env)"
echo "  [ ] POSTGRES_PASSWORD / DATABASE_URL"
echo "  [ ] GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET"
echo "  [ ] OPENAI_API_KEY / ANTHROPIC_API_KEY / ELEVENLABS_API_KEY / HF_TOKEN"
echo "  [ ] QDRANT_API_KEY / REDIS_URL / R2_SECRET_ACCESS_KEY"
echo "======================================================================"

if [[ "$EXECUTE" -ne 1 ]]; then
  echo "[DRY-RUN] No changes made. Re-run with --execute on a backup mirror clone."
  exit 0
fi

if ! command -v git-filter-repo >/dev/null 2>&1; then
  echo "Error: git-filter-repo is not installed (pip install git-filter-repo)." >&2
  exit 1
fi

FILTER_ARGS=()
for p in "${PATHS_TO_PURGE[@]}"; do
  FILTER_ARGS+=(--path "$p")
done
for g in "${GLOBS_TO_PURGE[@]}"; do
  FILTER_ARGS+=(--path-glob "$g")
done

git filter-repo --invert-paths "${FILTER_ARGS[@]}"
echo "History rewrite complete. Force-push rewritten branches only after coordinating with collaborators."
