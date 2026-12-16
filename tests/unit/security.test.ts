import { describe, expect, it } from "vitest";
import { assertLocalDatabase } from "@/lib/security/local-database";
import { hashPassword, verifyPassword } from "@/lib/security/password";

describe("şifre özeti", () => {
  it("argon2id kullanır, yalnızca doğru şifreyi kabul eder", async () => {
    const hash = await hashPassword("doğru şifre");

    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(hash, "doğru şifre")).toBe(true);
    expect(await verifyPassword(hash, "yanlış şifre")).toBe(false);
  });

  it("aynı şifre için her seferinde farklı özet üretir", async () => {
    expect(await hashPassword("x")).not.toBe(await hashPassword("x"));
  });
});

describe("assertLocalDatabase", () => {
  const local = "postgresql://u:p@localhost:5432/zindan";

  it("yerel veritabanına izin verir", () => {
    expect(() => assertLocalDatabase(local, "development")).not.toThrow();
    expect(() => assertLocalDatabase(local, undefined)).not.toThrow();
  });

  it.each([
    [local, "production"],
    ["postgresql://u:p@db.example.com:5432/zindan", "development"],
    ["postgresql://u:p@localhost.example.com/zindan", "development"],
    [`${local}?host=db.example.com`, "development"],
    ["", "development"],
    [undefined, "development"],
  ])("%s (%s) reddedilir", (url, env) => {
    expect(() => assertLocalDatabase(url, env)).toThrow();
  });
});
