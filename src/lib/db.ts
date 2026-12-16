import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

function createClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL tanımlı değil.");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

// Geliştirmede her yeniden derlemede yeni bağlantı havuzu açılmasını önler.
const globalForDb = globalThis as typeof globalThis & { db?: PrismaClient };

export const db = globalForDb.db ?? createClient();

if (process.env.NODE_ENV !== "production") globalForDb.db = db;
