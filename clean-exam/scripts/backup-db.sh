#!/bin/bash
# Backup Penuh Database CBT dari Neon Project 1 ke File Lokal (.dump)
# dan Overwrite Otomatis ke Neon Project 2 (Backup) memakai pg_restore --clean --if-exists.
# Membaca DATABASE_URL dan BACKUP_DATABASE_URL dari .env (tidak ada kredensial hardcoded).

set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$DIR/backups"
mkdir -p "$BACKUP_DIR"

if [ -f "$DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$DIR/.env"
  set +a
fi

if [ -z "${DATABASE_URL:-}" ]; then
  echo "❌ DATABASE_URL tidak ditemukan di $DIR/.env"
  exit 1
fi

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
DUMP_NAME="cbt_neon_backup_${TIMESTAMP}.dump"
OUTPUT_FILE="$BACKUP_DIR/$DUMP_NAME"

# Gunakan Docker postgres:18-alpine agar kompatibel 100% dengan Neon PostgreSQL 18
run_pg_tool() {
  if docker info >/dev/null 2>&1; then
    docker run --rm -v "$BACKUP_DIR:/backups" postgres:18-alpine "$@"
  else
    "$@"
  fi
}

echo "==> Mengambil snapshot dari Neon Project 1 (DATABASE_URL)..."
run_pg_tool pg_dump "$DATABASE_URL" -Fc --no-owner --no-acl -f "/backups/$DUMP_NAME"

FILE_SIZE=$(du -h "$OUTPUT_FILE" | cut -f1)
echo "✅ Snapshot lokal tersimpan: $OUTPUT_FILE ($FILE_SIZE)"

if [ -n "${BACKUP_DATABASE_URL:-}" ] && [ "${BACKUP_DATABASE_URL}" != "${DATABASE_URL}" ]; then
  echo "==> Menimpa (overwrite) ke Neon Project 2 (BACKUP_DATABASE_URL)..."
  run_pg_tool pg_restore --clean --if-exists --no-owner --no-acl --single-transaction --exit-on-error -d "$BACKUP_DATABASE_URL" "/backups/$DUMP_NAME"
  echo "✅ Neon Project 2 berhasil diperbarui secara overwrite (aman di bawah batas 1 GB)."
fi
