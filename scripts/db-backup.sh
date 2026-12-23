#!/usr/bin/env bash
# Günlük veritabanı yedeği: pnpm db:backup
# Sıkıştırılmış pg_dump (custom biçim) ve yanında satır sayıları. Eski yedekler
# BACKUP_KEEP_DAYS günden sonra silinir. Canlıda zamanlama ve başka yere kopya
# için docs/OPERATIONS.md.
source "$(dirname "$0")/pg-lib.sh"

# Yedekler kişisel veri içerir: yalnızca sahibi okuyabilsin.
umask 077
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$BACKUP_DIR/$DB_NAME-$stamp.dump"

started=$(date +%s)
pg pg_dump "$DB_URL" --format=custom --compress=9 --no-owner --no-acl >"$file.part"
row_counts "$DB_URL" >"$file.counts"
mv "$file.part" "$file"
echo "Yedek: $file ($(du -h "$file" | cut -f1), $(($(date +%s) - started)) sn)"

find "$BACKUP_DIR" -name "$DB_NAME-*.dump*" -mtime "+$KEEP_DAYS" -print -delete |
  sed 's/^/Silindi (eski): /'
