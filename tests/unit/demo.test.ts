import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { demoEnv } from "../../demo/env";
import { totpCode } from "../../demo/totp";

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgresql://a:b@localhost:5432/zindan");
  vi.stubEnv("REDIS_URL", "redis://localhost:6379");
  vi.stubEnv("SEED_PASSWORD", "ornek-sifre");
  vi.stubEnv("STORAGE_ENDPOINT", "http://localhost:9000");
  vi.stubEnv("STORAGE_ACCESS_KEY", "a");
  vi.stubEnv("STORAGE_SECRET_KEY", "b");
});
afterEach(() => vi.unstubAllEnvs());

test("demo geliştirme verisinden ayrı yerlere bağlanır", () => {
  const env = demoEnv();
  expect(new URL(env.DATABASE_URL ?? "").pathname).toBe("/zindan_demo");
  expect(new URL(env.REDIS_URL ?? "").pathname).toBe("/2");
  expect(env.STORAGE_BUCKET).toBe("zindan-demo");
});

test.each([
  ["DATABASE_URL", "postgresql://a:b@db.example.com:5432/zindan"],
  [
    "DATABASE_URL",
    "postgresql://a:b@localhost:5432/zindan?host=db.example.com",
  ],
  ["REDIS_URL", "redis://redis.example.com:6379"],
  ["STORAGE_ENDPOINT", "https://depo.example.com"],
])("uzaktaki %s ile çalışmaz", (name, value) => {
  vi.stubEnv(name, value);
  expect(() => demoEnv()).toThrow("yalnızca bu bilgisayardaki");
});

test("giriş kodu RFC 6238 örneğiyle aynı", () => {
  expect(totpCode("12345678901234567890", 59_000)).toBe("287082");
});
