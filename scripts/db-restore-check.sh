#!/usr/bin/env bash
# Geri yükleme tatbikatı: pnpm db:restore-check [yedek.dump]
# Yedeği geçici, ayrı bir veritabanına yükler, satır sayılarını yedek anındakilerle
# karşılaştırır ve geçici veritabanını siler. Asıl veritabanına dokunmaz.
source "$(dirname "$0")/pg-lib.sh"

file="${1:-$(ls -t "$BACKUP_DIR"/"$DB_NAME"-*.dump 2>/dev/null | head -1)}"
[[ -f "$file" ]] || { echo "Yedek bulunamadı. Önce: pnpm db:backup" >&2; exit 1; }

temp="${DB_NAME}_geri_yukleme_$(date +%s)"
temp_url="${DB_URL%/*}/$temp"
cleanup() { pg psql "$DB_URL" -q -c "DROP DATABASE IF EXISTS \"$temp\"" || true; }
trap cleanup EXIT

started=$(date +%s)
pg psql "$DB_URL" -q -c "CREATE DATABASE \"$temp\""
pg pg_restore --dbname="$temp_url" --no-owner --no-acl --exit-on-error <"$file"
elapsed=$(($(date +%s) - started))

restored="$(row_counts "$temp_url")"
if [[ -f "$file.counts" ]]; then
  if ! diff <(cat "$file.counts") <(echo "$restored") >/dev/null; then
    echo "HATA: satır sayıları yedek anındakiyle aynı değil:" >&2
    diff <(cat "$file.counts") <(echo "$restored") >&2 || true
    exit 1
  fi
fi
tables=$(echo "$restored" | wc -l)
rows=$(echo "$restored" | awk '{ s += $2 } END { print s }')
last="$(pg psql "$temp_url" -At -c \
  'SELECT migration_name FROM _prisma_migrations ORDER BY finished_at DESC LIMIT 1')"
echo "Geri yükleme başarılı: $file"
echo "  $tables tablo, $rows satır, $elapsed sn sürdü"
echo "  son migrasyon: $last"
