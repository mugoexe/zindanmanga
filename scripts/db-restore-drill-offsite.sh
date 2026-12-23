#!/usr/bin/env bash
# Canlıda aylık geri yükleme tatbikatı: kovadaki en yeni yedeği indirir, çözer,
# PostgreSQL kapsayıcısında geçici bir veritabanına yükler ve satır sayılarını
# yedek anındakilerle karşılaştırır (scripts/db-restore-check.sh). Sonuç
# veritabanına yazılır; başarısızsa alarm gider, worker da günde bir son başarılı
# tatbikatın 35 günden eski olmadığına bakar.
#   0 5 1 * * cd /srv/zindan && bash scripts/db-restore-drill-offsite.sh >> backups/cron.log 2>&1
# Asıl veritabanına dokunmaz. Çözülmüş yedek iş bitince silinir.
source "$(dirname "$0")/prod-lib.sh"

drill="$BACKUP_DIR/tatbikat-$(date +%s)"
umask 077
mkdir -p "$drill"
trap 'rm -rf "$drill"' EXIT

record() { worker_run worker node_modules/.bin/tsx src/ops/restore-drill.ts "$@"; }
fail() {
  echo "HATA: $1" >&2
  record fail "$1" || echo "Sonuç kaydedilemedi" >&2
  exit 1
}

# İndirilen dosyalar betiği çalıştıran kullanıcıya ait olsun ki okunup
# silinebilsin. Rootless podman'da kapsayıcıdaki root zaten bu kullanıcıdır.
if [[ "$RUNTIME" == podman ]]; then user=0; else user="$(id -u):$(id -g)"; fi
worker_run --user "$user" -v "$PWD/$drill:/drill:z" \
  worker node_modules/.bin/tsx src/ops/offsite-backup.ts fetch son /drill ||
  fail "Yedek kovadan indirilemedi ya da çözülemedi"

file="$(ls "$drill"/*.dump 2>/dev/null | head -1)"
[[ -f "$file" ]] || fail "İndirilen yedek bulunamadı"
[[ -f "$file.counts" ]] || fail "Satır sayısı dosyası yok, karşılaştırma yapılamaz"

if out="$(bash scripts/db-restore-check.sh "$file" 2>&1)"; then
  echo "$out"
  record ok "$(basename "$file"): $(sed -n 's/^ *\([0-9]* tablo, [0-9]* satır\).*/\1/p' <<<"$out")"
else
  echo "$out" >&2
  fail "Geri yükleme başarısız: $(tail -1 <<<"$out")"
fi
