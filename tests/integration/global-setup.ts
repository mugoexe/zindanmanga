import { execFileSync } from "node:child_process";

function prisma(...args: string[]): void {
  execFileSync("pnpm", ["exec", "prisma", ...args], {
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
    stdio: ["ignore", "ignore", "inherit"],
  });
}

export default function setup(): void {
  // Veritabanı yoksa oluşturur, sonra migrasyonları uygular.
  prisma("migrate", "deploy");
  // Şema değişip migrasyonu unutulduysa burada hata verir.
  prisma(
    "migrate",
    "diff",
    "--from-config-datasource",
    "--to-schema",
    "prisma/schema.prisma",
    "--exit-code",
  );
}
