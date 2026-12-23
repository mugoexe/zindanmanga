# Canlı sunucu betiklerinin ortak parçası (db-backup-offsite, db-restore-drill-offsite).
# Doğrudan çalıştırılmaz, source edilir. Sunucuda pnpm veya Node gerekmez:
# pg_* araçları PostgreSQL kapsayıcısında, Node işleri worker kapsayıcısında çalışır.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

RUNTIME="${CONTAINER_RUNTIME:-docker}"
COMPOSE=("$RUNTIME" compose -f compose.prod.yml --env-file .env.production)

# pg_* kapsayıcının içinde çalıştığı için adres kapsayıcıdan görülen haliyle.
DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.production | head -1 | cut -d= -f2- | sed 's/@postgres:/@localhost:/')"
# Docker compose ve podman-compose ikisi de bu etiketleri koyar.
PG_CONTAINER="$("$RUNTIME" ps -q --filter label=com.docker.compose.project=zindan-prod \
  --filter label=com.docker.compose.service=postgres | head -1)"
[[ -n "$PG_CONTAINER" ]] || { echo "PostgreSQL kapsayıcısı çalışmıyor" >&2; exit 1; }
export DATABASE_URL PG_CONTAINER BACKUP_DIR="${BACKUP_DIR:-backups}"

# Worker imajındaki bir komutu çalıştırır.
worker_run() { "${COMPOSE[@]}" run --rm --no-deps -T "$@"; }
