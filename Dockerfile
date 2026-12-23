# syntax=docker/dockerfile:1
# Zindan üretim imajları, tek derlemeden üç hedef:
#   deps    migrasyon (prisma CLI dahil tüm paketler)
#   worker  yalnızca üretim paketleri ve kaynak kod (tsx ile çalışır)
#   runtime web: Next.js standalone çıktısı, yalnızca izlenen dosyalar (varsayılan)
# Derleme: docker build --secret id=env,src=.env.production -t zindan .
# Ortam değişkenleri derlemede yalnızca gizli bağlama ile okunur, imaja girmez.

FROM docker.io/library/node:22-bookworm-slim AS os
# Prisma'nın sorgu motoru OpenSSL ister.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && apt-get clean && rm -rf /var/lib/apt/lists/*

FROM os AS base
ENV CI=true NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
# Paket deposu derlemeler arasında korunur: migrasyon eklenince bu katman
# yeniden kurulur ama paketler yeniden indirilmez.
RUN --mount=type=cache,id=zindan-pnpm,target=/pnpm-store \
  pnpm install --frozen-lockfile --store-dir /pnpm-store

FROM deps AS build
COPY . .
RUN --mount=type=secret,id=env,target=/app/.env NEXT_STANDALONE=1 pnpm build

# Worker Next sunucusu değil: yalnızca üretim paketleri temiz kurulur (pnpm prune
# .pnpm deposunu boşaltmıyor). Kurulum betikleri gerekmez: argon2 ve sharp hazır
# ikili taşır, Prisma istemcisi derleme aşamasından kopyalanır.
FROM base AS worker-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=zindan-pnpm,target=/pnpm-store \
  pnpm install --frozen-lockfile --prod --ignore-scripts --store-dir /pnpm-store

FROM os AS worker
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json /app/tsconfig.json ./
COPY --from=worker-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/src ./src
USER node
CMD ["node_modules/.bin/tsx", "src/workers/index.ts"]

FROM os AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
# standalone sunucu yalnızca kodun kullandığı paketleri taşır; statik dosyalar ayrı kopyalanır.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
