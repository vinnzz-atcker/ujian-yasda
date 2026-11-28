#!/bin/bash
# Auto-Sync Terjadwal Hemat Kuota (Neon Project 1 -> Backup Lokal + Overwrite Neon Project 2)
# Dirancang untuk dijalankan 1x sehari (mis. 02:00 WIB) agar transfer Project 1 tetap jauh di bawah 5 GB/bulan:
# - Jika tidak ada mutasi data baru sejak backup terakhir: 0 dump (~beberapa byte cek mutasi).
# - Jika ada perubahan data: hanya 1x pg_dump (~1.2 MB) -> simpan lokal + overwrite ke Project 2 (--clean --if-exists).

set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$DIR/backups"
mkdir -p "$BACKUP_DIR"

STATE_FILE="$BACKUP_DIR/.last_neon_mutations.state"
LOG_FILE="$BACKUP_DIR/sync.log"

if [ -f "$DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$DIR/.env"
  set +a
fi

if [ -z "${DATABASE_URL:-}" ]; then
  echo "[$(date)] [ERROR] DATABASE_URL belum dikonfigurasi di .env" >> "$LOG_FILE"
  exit 1
fi

# Cek total mutasi di database aktif Project 1 sebelum menarik pg_dump penuh
MUTATIONS=$(psql "$DATABASE_URL" -t -A -c "SELECT COALESCE(tup_inserted + tup_updated + tup_deleted, 0) FROM pg_stat_database WHERE datname = current_database();" 2>/dev/null || true)

if [ -z "$MUTATIONS" ]; then
  echo "[$(date)] [WARN] Neon Project 1 tidak merespons (mungkin ter-lock/gangguan). Backup Project 2 & lokal tetap aman." >> "$LOG_FILE"
  exit 0
fi

LAST_MUTATIONS=0
if [ -f "$STATE_FILE" ]; then
  LAST_MUTATIONS=$(cat "$STATE_FILE" 2>/dev/null || echo 0)
fi

if [ "$MUTATIONS" != "$LAST_MUTATIONS" ]; then
  TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
  DUMP_NAME="cbt_neon_backup_${TIMESTAMP}.dump"
  OUTPUT_FILE="$BACKUP_DIR/$DUMP_NAME"

  docker run --rm -v "$BACKUP_DIR:/backups" postgres:18-alpine \
    pg_dump "$DATABASE_URL" -Fc --no-owner --no-acl -f "/backups/$DUMP_NAME"

  FILE_SIZE=$(du -h "$OUTPUT_FILE" | cut -f1)
  DIFF=$((MUTATIONS - LAST_MUTATIONS))

  if [ -n "${BACKUP_DATABASE_URL:-}" ] && [ "${BACKUP_DATABASE_URL}" != "${DATABASE_URL}" ]; then
    docker run --rm -v "$BACKUP_DIR:/backups" postgres:18-alpine \
      pg_restore --clean --if-exists --no-owner --no-acl --single-transaction --exit-on-error \
      -d "$BACKUP_DATABASE_URL" "/backups/$DUMP_NAME"
    echo "[$(date)] [SYNC OK | Mutasi: $DIFF] Dump lokal ($FILE_SIZE) & overwrite ke Neon Project 2 berhasil: $DUMP_NAME" >> "$LOG_FILE"
  else
    echo "[$(date)] [BACKUP LOKAL OK | Mutasi: $DIFF] Tersimpan: $OUTPUT_FILE ($FILE_SIZE)" >> "$LOG_FILE"
  fi

  echo "$MUTATIONS" > "$STATE_FILE"

  # Simpan 30 snapshot harian terbaru di laptop (hemat ruang disk lokal)
  ls -t "$BACKUP_DIR"/cbt_neon_backup_*.dump 2>/dev/null | tail -n +31 | xargs -r rm -f
else
  echo "[$(date)] [SKIP] Tidak ada perubahan data ($MUTATIONS mutasi), kuota transfer 5 GB aman." >> "$LOG_FILE"
fi
