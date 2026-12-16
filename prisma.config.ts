import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Prisma 7 .env dosyasını kendisi okumaz. Tanımlı ortam değişkenleri ezilmez.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // `prisma generate` adres istemez, bu yüzden boş olabilir.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
