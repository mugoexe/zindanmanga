# syntax=docker/dockerfile:1
# Zindan üretim imajı. Aynı imaj web (next start), worker ve migrasyon için kullanılır.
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
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN --mount=type=secret,id=env,target=/app/.env pnpm build

FROM os AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
