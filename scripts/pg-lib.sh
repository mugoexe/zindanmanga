# Yedek betiklerinin ortak parçası. Doğrudan çalıştırılmaz, source edilir.
set -euo pipefail

# Adres ortamdan, yoksa .env'den. Değeri hiçbir zaman ekrana yazılmaz.
if [[ -z "${DATABASE_URL:-}" && -f .env ]]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2-)"
fi
: "${DATABASE_URL:?DATABASE_URL tanımlı değil}"
# Prisma'ya özgü ?schema= gibi ekler psql'de geçersiz.
DB_URL="${DATABASE_URL%%\?*}"
DB_NAME="${DB_URL##*/}"
BACKUP_DIR="${BACKUP_DIR:-backups}"

# pg_dump/psql bu makinede yoksa yerel PostgreSQL kapsayıcısındakiler kullanılır.
PG_CONTAINER="${PG_CONTAINER:-zindan_postgres_1}"
pg() {
  local tool="$1"
  shift
  if command -v "$tool" >/dev/null 2>&1; then
    "$tool" "$@"
  else
    local runtime
    runtime="$(command -v podman || command -v docker)"
    "$runtime" exec -i "$PG_CONTAINER" "$tool" "$@"
  fi
}

# Her tablonun satır sayısı, "tablo sayı" satırları olarak, ada göre sıralı.
row_counts() {
  pg psql "$1" -At -F ' ' -c "
    SELECT table_name,
      (xpath('/row/c/text()', query_to_xml(
        format('SELECT count(*) AS c FROM %I.%I', table_schema, table_name),
        false, true, '')))[1]::text
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name"
}
