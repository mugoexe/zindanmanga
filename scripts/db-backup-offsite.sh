#!/usr/bin/env bash
# Canlıda gece yedeği: yedek al, şifrele, sunucu dışındaki kovaya yükle.
#   30 3 * * * cd /srv/zindan && bash scripts/db-backup-offsite.sh >> backups/cron.log 2>&1
# Sunucuda pnpm veya Node gerekmez: pg_dump PostgreSQL kapsayıcısında, yükleme
# worker kapsayıcısında çalışır. Ayarlar .env.production'da (BACKUP_S3_*,
# BACKUP_ENCRYPTION_KEY). Yükleme düşerse 1 ile çıkar; cron e-postası ya da
# günlük denetimi bunu yakalar.
set -euo pipefail
cd "$(dirname "$0")/.."

RUNTIME="${CONTAINER_RUNTIME:-docker}"
COMPOSE=("$RUNTIME" compose -f compose.prod.yml --env-file .env.production)

# pg_dump kapsayıcının içinde çalıştığı için adres kapsayıcıdan görülen haliyle.
DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.production | head -1 | cut -d= -f2- | sed 's/@postgres:/@localhost:/')"
# Docker compose ve podman-compose ikisi de bu etiketleri koyar.
PG_CONTAINER="$("$RUNTIME" ps -q --filter label=com.docker.compose.project=zindan-prod \
  --filter label=com.docker.compose.service=postgres | head -1)"
[[ -n "$PG_CONTAINER" ]] || { echo "PostgreSQL kapsayıcısı çalışmıyor" >&2; exit 1; }
export DATABASE_URL PG_CONTAINER BACKUP_DIR="${BACKUP_DIR:-backups}"

out="$(bash scripts/db-backup.sh)"
echo "$out"
file="$(sed -n 's/^Yedek: \(.*\.dump\) (.*/\1/p' <<<"$out" | head -1)"
[[ -f "$file" ]] || { echo "Yedek dosyası bulunamadı" >&2; exit 1; }

# Yedek klasörü salt okunur bağlanır; worker imajındaki komut şifreleyip yükler.
# Yedekler yalnızca sahibine okunur (600); kapsayıcıdaki node kullanıcısı
# okuyamayacağı için bu tek komut root olarak çalışır. `z`: SELinux'lu sunucuda
# (Fedora, RHEL) kapsayıcı klasörü okuyabilsin; SELinux yoksa etkisizdir.
"${COMPOSE[@]}" run --rm --no-deps -T --user 0 \
  -v "$PWD/$BACKUP_DIR:/backups:ro,z" \
  worker node_modules/.bin/tsx src/ops/offsite-backup.ts upload "/backups/$(basename "$file")"
