#!/usr/bin/env bash
# Canlıda gece yedeği: yedek al, şifrele, sunucu dışındaki kovaya yükle.
#   30 3 * * * cd /srv/zindan && bash scripts/db-backup-offsite.sh >> backups/cron.log 2>&1
# Sunucuda pnpm veya Node gerekmez: pg_dump PostgreSQL kapsayıcısında, yükleme
# worker kapsayıcısında çalışır. Ayarlar .env.production'da (BACKUP_S3_*,
# BACKUP_ENCRYPTION_KEY). Yükleme düşerse 1 ile çıkar; cron e-postası ya da
# günlük denetimi bunu yakalar.
source "$(dirname "$0")/prod-lib.sh"

out="$(bash scripts/db-backup.sh)"
echo "$out"
file="$(sed -n 's/^Yedek: \(.*\.dump\) (.*/\1/p' <<<"$out" | head -1)"
[[ -f "$file" ]] || { echo "Yedek dosyası bulunamadı" >&2; exit 1; }

# Yedek klasörü salt okunur bağlanır; worker imajındaki komut şifreleyip yükler.
# Yedekler yalnızca sahibine okunur (600); kapsayıcıdaki node kullanıcısı
# okuyamayacağı için bu tek komut root olarak çalışır. `z`: SELinux'lu sunucuda
# (Fedora, RHEL) kapsayıcı klasörü okuyabilsin; SELinux yoksa etkisizdir.
worker_run --user 0 \
  -v "$PWD/$BACKUP_DIR:/backups:ro,z" \
  worker node_modules/.bin/tsx src/ops/offsite-backup.ts upload "/backups/$(basename "$file")"
