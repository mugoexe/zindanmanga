#!/usr/bin/env bash
# Staging için kişisel verisiz kopya: pnpm db:sanitize <yedek.dump> [çıktı.dump]
# Yedeği bu makinede geçici bir veritabanına yükler, src/ops/sanitize-db.ts ile
# maskeler, maskeli halini döker ve geçici veritabanını siler. Asıl veritabanına
# dokunmaz; maskesiz veri bu makineden çıkmaz. Ayrıntı: docs/OPERATIONS.md.
source "$(dirname "$0")/pg-lib.sh"

file="${1:-}"
[[ -f "$file" ]] || { echo "Kullanım: pnpm db:sanitize <yedek.dump> [çıktı.dump]" >&2; exit 1; }
out="${2:-${file%.dump}.maskeli.dump}"
[[ "$out" != "$file" ]] || { echo "Çıktı, yedeğin üzerine yazılamaz." >&2; exit 1; }

temp="${DB_NAME}_maskeleme_$(date +%s)"
temp_url="${DB_URL%/*}/$temp"
cleanup() { pg psql "$DB_URL" -q -c "DROP DATABASE IF EXISTS \"$temp\"" || true; }
trap cleanup EXIT

pg psql "$DB_URL" -q -c "CREATE DATABASE \"$temp\""
pg pg_restore --dbname="$temp_url" --no-owner --no-acl --exit-on-error <"$file"
DATABASE_URL="$temp_url" pnpm exec tsx src/ops/sanitize-db.ts

umask 077
pg pg_dump --format=custom --no-owner --no-acl "$temp_url" >"$out.part"
mv "$out.part" "$out"
echo "Maskeli kopya: $out ($(du -h "$out" | cut -f1))"
echo "Staging'e: pg_restore --clean --if-exists --no-owner --no-acl -d <staging-adresi> $out"
