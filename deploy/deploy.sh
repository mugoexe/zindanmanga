#!/usr/bin/env bash
# Kurulum ve güncelleme: bash deploy/deploy.sh (depo kökünde, .env.production hazırken)
# Sıra: veritabanı -> migrasyon -> imaj (veritabanı ağına bağlı) -> uygulama.
set -euo pipefail

RUNTIME="${CONTAINER_RUNTIME:-docker}"
COMPOSE=("$RUNTIME" compose -f compose.prod.yml --env-file .env.production)
PROJECT=zindan-prod

[[ -f .env.production ]] || { echo ".env.production yok (bkz. .env.production.example)" >&2; exit 1; }
[[ -f deploy/certs/origin.pem ]] || { echo "deploy/certs/origin.pem yok (Cloudflare origin sertifikası)" >&2; exit 1; }
[[ -f deploy/certs/origin-pull-ca.pem ]] || { echo "deploy/certs/origin-pull-ca.pem yok (Authenticated Origin Pulls sertifikası, docs/DEPLOY.md)" >&2; exit 1; }

echo "1/4 Veritabanı ve Redis"
"${COMPOSE[@]}" up -d --wait postgres redis

echo "2/4 Migrasyon"
"${COMPOSE[@]}" --profile migrate build migrate
"${COMPOSE[@]}" --profile migrate run --rm migrate

echo "3/4 Uygulama ve worker imajları"
# Derleme sayfa kabuklarını veritabanından çizer; bu yüzden veritabanı ağına bağlanır.
# İkinci komut aynı derleme katmanlarını önbellekten kullanır, yeniden derlemez.
build=("$RUNTIME" build --network "${BUILD_NETWORK:-${PROJECT}_default}"
  --secret id=env,src="${BUILD_ENV_FILE:-.env.production}")
"${build[@]}" -t zindan:latest .
"${build[@]}" --target worker -t zindan-worker:latest .

echo "4/4 Uygulama, worker, virüs tarayıcı, nginx"
# scanner hiçbir hizmetin bağımlılığı değil (ilk açılışta imzaları indirirken
# dakikalarca hazır olmaz); adıyla başlatılmazsa yüklenen sayfalar taranmaz.
"${COMPOSE[@]}" up -d --no-build app1 app2 worker scanner nginx
"${COMPOSE[@]}" ps
