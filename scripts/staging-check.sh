#!/usr/bin/env bash
# Kurulum sonrası dıştan kontrol: pnpm staging:check https://staging.zindan.shvazar.com
# docs/DEPLOY.md §7'nin otomatik denetlenebilen kısmı. Hiçbir şey yazmaz, giriş yapmaz.
# Sunucudan değil, dışarıdan (kendi bilgisayarından) çalıştırılır.
#
# İsteğe bağlı:
#   INSECURE=1        kendinden imzalı sertifikayı kabul et (yerel deneme)
#   HTTP_URL=...      http yönlendirmesi için adres (varsayılan: aynı adres, http://)
#   ORIGIN_IP=1.2.3.4 sunucu IP'si; doğrudan bağlantının kapalı olduğu denenir
#   PAGE_URL=...      yayımlı bir görsel bölümün sayfa adresi (/api/pages/...?e=&s=)
set -uo pipefail

base="${1:?Kullanım: staging-check.sh https://alan.adı}"
base="${base%/}"
curl_opts=(-s --max-time 15)
[[ "${INSECURE:-}" == "1" ]] && curl_opts+=(-k)
fails=0

ok() { printf '  \033[32m✓\033[0m %s\n' "$1"; }
bad() { printf '  \033[31m✗\033[0m %s\n' "$1"; fails=$((fails + 1)); }
warn() { printf '  \033[33m!\033[0m %s\n' "$1"; }
code() { curl "${curl_opts[@]}" -o /dev/null -w '%{http_code}' "$@"; }

echo "Sağlık"
hfile="$(mktemp)"
trap 'rm -f "$hfile"' EXIT
health="$(curl "${curl_opts[@]}" -D "$hfile" "$base/api/health")"
if [[ "$health" == *'"ok":true'* ]]; then ok "/api/health: $health"; else bad "/api/health: ${health:-yanıt yok}"; fi
grep -qi '^cache-control:.*no-store' "$hfile" && ok "sağlık yanıtı önbelleklenmiyor" || bad "sağlık yanıtında cache-control: no-store yok"

echo "Sayfalar"
for path in / /kesfet /giris /kayit /sss /robots.txt /sitemap.xml /manifest.webmanifest; do
  read -r status total < <(curl "${curl_opts[@]}" -o /dev/null -w '%{http_code} %{time_total}' "$base$path")
  if [[ "$status" == "200" ]]; then ok "$path 200 (${total}s)"; else bad "$path $status"; fi
done
[[ "$(code "$base/bu-sayfa-yok-$$")" == "404" ]] && ok "olmayan sayfa 404" || bad "olmayan sayfa 404 dönmüyor"

echo "Yönlendirme"
http_url="${HTTP_URL:-${base/https:/http:}}"
redirect="$(curl "${curl_opts[@]}" -o /dev/null -w '%{http_code} %{redirect_url}' "$http_url/")"
if [[ "$redirect" =~ ^30[178]\ https:// ]]; then ok "http → https ($redirect)"; else bad "http https'e yönlenmiyor: $redirect"; fi

echo "Başlıklar"
headers="$(curl "${curl_opts[@]}" -D - -o /dev/null "$base/")"
for h in content-security-policy strict-transport-security x-frame-options x-content-type-options referrer-policy permissions-policy; do
  grep -qi "^$h:" <<<"$headers" && ok "$h" || bad "$h yok"
done
grep -qi '^x-powered-by:' <<<"$headers" && bad "x-powered-by sızıyor" || ok "x-powered-by yok"
grep -qiE '^server:.*[0-9]+\.[0-9]+' <<<"$headers" && bad "server başlığı sürüm veriyor" || ok "server başlığında sürüm yok"
if grep -qi '^cf-ray:' <<<"$headers"; then ok "Cloudflare arkasında"; else warn "cf-ray yok: Cloudflare arkasında değil (yerelde normal)"; fi

echo "Arama motorları"
robots="$(curl "${curl_opts[@]}" "$base/robots.txt")"
host="${base#*://}"; host="${host%%[:/]*}"
if [[ "$host" == staging.* ]]; then
  grep -qx 'Disallow: /' <<<"$robots" && ok "staging robots.txt tüm siteyi kapatıyor" || bad "staging robots.txt taramaya açık"
  grep -qi '^x-robots-tag:.*noindex' <<<"$headers" && ok "staging yanıtında X-Robots-Tag: noindex" || bad "staging yanıtında X-Robots-Tag yok"
else
  grep -qx 'Disallow: /' <<<"$robots" && bad "robots.txt tüm siteyi kapatıyor (canlıda olmamalı)" || ok "robots.txt taramaya açık"
  grep -qi '^sitemap:' <<<"$robots" && ok "robots.txt site haritasını gösteriyor" || bad "robots.txt'te Sitemap yok"
  grep -qi '^x-robots-tag:.*noindex' <<<"$headers" && bad "canlıda X-Robots-Tag: noindex var" || ok "canlıda noindex yok"
fi

echo "Görseller"
status="$(code -H 'Sec-Fetch-Site: cross-site' "$base/api/pages/x/y.webp")"
[[ "$status" == "403" ]] && ok "başka siteden gömülen sayfa görseli 403" || bad "başka siteden gömme $status dönüyor (403 bekleniyordu)"
if [[ -n "${PAGE_URL:-}" ]]; then
  [[ "$(code "$PAGE_URL")" == "200" ]] && ok "imzalı sayfa görseli 200" || bad "imzalı sayfa görseli açılmıyor"
  [[ "$(code "${PAGE_URL%%\?*}")" == "403" ]] && ok "imzasız sayfa görseli 403" || bad "imzasız sayfa görseli 403 dönmüyor"
else
  warn "PAGE_URL verilmedi: imzalı/imzasız sayfa görseli denenmedi"
fi

echo "Sunucu"
if [[ -n "${ORIGIN_IP:-}" ]]; then
  code=$(curl -sk --connect-timeout 5 --max-time 8 -o /dev/null -w '%{http_code}' "https://$ORIGIN_IP/")
  if [[ "$code" == "000" ]]; then
    ok "sunucu IP'sine doğrudan bağlantı kapalı"
  elif [[ "$code" == "400" ]]; then
    warn "doğrudan bağlantıyı yalnızca nginx reddediyor (Authenticated Origin Pulls); güvenlik duvarı da Cloudflare dışını kapatmalı"
  else
    bad "sunucu IP'sine doğrudan bağlanılabiliyor (HTTP $code): Authenticated Origin Pulls ve güvenlik duvarı"
  fi
else
  warn "ORIGIN_IP verilmedi: doğrudan bağlantı denenmedi"
fi

echo
if ((fails == 0)); then
  echo "Tüm otomatik kontroller geçti. Elle kalanlar: docs/DEPLOY.md §7."
else
  echo "$fails kontrol başarısız."
  exit 1
fi
