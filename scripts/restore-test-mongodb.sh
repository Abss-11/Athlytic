#!/usr/bin/env bash
# Restore-test an Athlytic backup into a SCRATCH database only.
# Usage:
#   SCRATCH_MONGODB_URI='mongodb+srv://.../athlytic_scratch' \
#     ./scripts/restore-test-mongodb.sh ~/athlytic-backups/athlytic-YYYYMMDD-HHMMSS.archive.gz
# Safety: refuses to run unless the scratch URI database name contains
# "scratch" or "test", and unless RESTORE_TEST_CONFIRMED=1 is set.
# Never point this at production.
set -euo pipefail

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" || $# -ne 1 ]]; then
  sed -n '2,8p' "$0"
  [[ $# -eq 1 ]] || exit 1
  exit 0
fi

ARCHIVE="$1"
[[ -f "$ARCHIVE" ]] || { echo "Archive not found: $ARCHIVE" >&2; exit 1; }
: "${SCRATCH_MONGODB_URI:?Set SCRATCH_MONGODB_URI to a scratch/test database URI}"
# Extract database name (path after host, before ?), without printing the URI.
DB_NAME="$(printf '%s' "$SCRATCH_MONGODB_URI" | sed -E 's#^mongodb(\+srv)?://[^/]+/([^?]*).*#\2#')"
case "$DB_NAME" in
  *scratch*|*test*) ;;
  *) echo "Refusing: scratch database name must contain 'scratch' or 'test' (got '${DB_NAME:-<none>}')." >&2; exit 1 ;;
esac

command -v mongorestore >/dev/null || { echo "mongorestore not found. Install MongoDB Database Tools first." >&2; exit 1; }

if [[ "${RESTORE_TEST_CONFIRMED:-}" != "1" ]]; then
  echo "This will restore into scratch database '$DB_NAME' with --drop (scratch collections only)."
  echo "Re-run with RESTORE_TEST_CONFIRMED=1 to proceed."
  exit 1
fi

echo "Restoring archive into scratch database: $DB_NAME"
mongorestore --uri "$SCRATCH_MONGODB_URI" --archive="$ARCHIVE" --gzip --drop
echo "Restore test complete. Next: boot the API against the scratch DB locally"
echo "(MONGODB_URI=<scratch uri> npm --prefix backend start), check /api/health"
echo "and one login, then delete the scratch database in Atlas."
