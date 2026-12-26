#!/usr/bin/env bash
# Free Athlytic backup for MongoDB Atlas M0 (no paid cloud backup).
# Usage:
#   MONGODB_URI='mongodb+srv://...' ./scripts/backup-mongodb.sh
# Optional: BACKUP_DIR=~/athlytic-backups (default; keep OUTSIDE this repo)
# The URI is read from the environment only and is never printed.
set -euo pipefail

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  sed -n '2,6p' "$0"
  exit 0
fi

: "${MONGODB_URI:?Set MONGODB_URI in your shell first (do not paste it into chat or commit it)}"
command -v mongodump >/dev/null || { echo "mongodump not found. Install MongoDB Database Tools first." >&2; exit 1; }

BACKUP_DIR="${BACKUP_DIR:-$HOME/athlytic-backups}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR" 2>/dev/null || true

STAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE="$BACKUP_DIR/athlytic-$STAMP.archive.gz"
TMP="$ARCHIVE.tmp"

echo "Writing backup archive to: $ARCHIVE"
# --uri value is passed to mongodump only; it is not echoed by this script.
mongodump --uri "$MONGODB_URI" --archive="$TMP" --gzip
mv "$TMP" "$ARCHIVE"
chmod 600 "$ARCHIVE" 2>/dev/null || true

if command -v shasum >/dev/null; then
  (cd "$BACKUP_DIR" && shasum -a 256 "$(basename "$ARCHIVE")" > "$(basename "$ARCHIVE").sha256")
elif command -v sha256sum >/dev/null; then
  (cd "$BACKUP_DIR" && sha256sum "$(basename "$ARCHIVE")" > "$(basename "$ARCHIVE").sha256")
fi

echo "Backup complete: $ARCHIVE"
echo "Keep 7 daily + 4 weekly copies, store one copy outside this laptop (encrypted),"
echo "and test a restore monthly with scripts/restore-test-mongodb.sh"
echo "Do NOT commit this archive to git: it contains user/health data."
