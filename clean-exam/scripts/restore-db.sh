#!/bin/bash
# Restore Database CBT dari file snapshot lokal (.dump atau .sql.gz)
# Penggunaan:
#   bash scripts/restore-db.sh [path/to/file.dump] [--to-backup]

set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$DIR/backups"

if [ -f "$DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$DIR/.env"
  set +a
fi

TARGET_MODE="primary"
BACKUP_FILE=""
for arg in "$@"; do
  if [ "$arg" = "--to-backup" ]; then
    TARGET_MODE="backup"
  elif [ -z "$BACKUP_FILE" ]; then
    BACKUP_FILE="$arg"
  fi
done

if [ -z "$BACKUP_FILE" ]; then
  BACKUP_FILE=$(ls -t "$BACKUP_DIR"/cbt_neon_*.dump 2>/dev/null | head -n 1 || true)
fi

if [ -z "$BACKUP_FILE" ] || [ ! -f "$BACKUP_FILE" ]; then
  echo "❌ File backup tidak ditemukan!"
  echo "   Format: bash scripts/restore-db.sh backups/nama_file.dump [--to-backup]"
  exit 1
fi

if [ "$TARGET_MODE" = "backup" ]; then
  TARGET_URL="${BACKUP_DATABASE_URL:-}"
  TARGET_LABEL="Neon Project 2 (BACKUP_DATABASE_URL)"
else
  TARGET_URL="${DATABASE_URL:-}"
  TARGET_LABEL="Neon Project 1 (DATABASE_URL)"
fi

if [ -z "$TARGET_URL" ]; then
  echo "❌ URL tujuan ($TARGET_LABEL) kosong di $DIR/.env"
  exit 1
fi

echo "⚠️  PERINGATAN: Anda akan menimpa (overwrite) database di $TARGET_LABEL menggunakan:"
echo "   $BACKUP_FILE"
read -r -p "Lanjutkan? (y/N): " confirm
if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
  echo "Dibatalkan."
  exit 0
fi

FILENAME=$(basename "$BACKUP_FILE")
ABS_FILE_DIR=$(cd "$(dirname "$BACKUP_FILE")" && pwd)

if [[ "$BACKUP_FILE" == *.dump ]]; then
  docker run --rm -v "$ABS_FILE_DIR:/backups" postgres:18-alpine \
    pg_restore --clean --if-exists --no-owner --no-acl --single-transaction --exit-on-error \
    -d "$TARGET_URL" "/backups/$FILENAME"
elif [[ "$BACKUP_FILE" == *.gz ]]; then
  gunzip -c "$BACKUP_FILE" | psql "$TARGET_URL"
else
  psql "$TARGET_URL" < "$BACKUP_FILE"
fi

echo "✅ Restore database selesai ke $TARGET_LABEL!"
