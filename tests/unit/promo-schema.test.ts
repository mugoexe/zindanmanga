import { describe, expect, it } from "vitest";
import { promoSchema } from "@/lib/validators/admin";

const base = { title: "Başlık", body: "Metin", placement: "WORK_PAGE" };

describe("tanıtım kartı doğrulama", () => {
  it("bağlantı zorunlu; yalnızca site içi yol ya da https", () => {
    expect(promoSchema.safeParse({ ...base, href: "/kesfet" }).success).toBe(
      true,
    );
    expect(
      promoSchema.safeParse({ ...base, href: "https://ornek.com/a" }).success,
    ).toBe(true);
    for (const href of [
      "",
      "http://ornek.com",
      "javascript:alert(1)",
      "//kotu.com",
    ]) {
      expect(promoSchema.safeParse({ ...base, href }).success).toBe(false);
    }
  });
});
