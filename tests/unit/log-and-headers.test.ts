import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { describeError, formatLog } from "@/lib/log";
import { contentSecurityPolicy, securityHeaders } from "@/lib/security/headers";
import { isStagingUrl } from "@/lib/site-env";
import { scrubEvent } from "@/lib/sentry-options";

describe("kayıt", () => {
  it("sırları ve e-postaları yazmaz", () => {
    const line = formatLog("error", "deneme ali@ornek.com", {
      userId: "u1",
      password: "gizli-sifre",
      details: [{ accessToken: "jeton-degeri", note: "ayse@ornek.com geldi" }],
      url: "https://zindan.example/sifre-sifirla?token=jeton-degeri",
    });
    expect(line).not.toMatch(/ornek\.com|gizli-sifre|jeton-degeri/);
    expect(JSON.parse(line)).toMatchObject({ level: "error", userId: "u1" });
    expect(line).not.toContain("\n");
  });

  it("Prisma hatasında sorgu değerlerini atar, nedeni tutar", () => {
    const error = new Error(
      'Invalid `db.user.update()`:\n{ data: { bio: "özel metin" } }\n\nUnknown field.',
    );
    error.name = "PrismaClientValidationError";
    const described = JSON.stringify(describeError(error));
    expect(described).toContain("Unknown field.");
    expect(described).not.toContain("özel metin");
  });

  it("döngülü veride takılmaz", () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(() => formatLog("info", "x", loop)).not.toThrow();
  });
});

describe("CSP", () => {
  it("eval yalnızca geliştirmede açık", () => {
    expect(contentSecurityPolicy({ dev: true })).toContain("'unsafe-eval'");
    expect(contentSecurityPolicy({ dev: false })).not.toContain("eval");
  });

  it("Sentry adresini anahtarı olmadan ekler", () => {
    const csp = contentSecurityPolicy({
      dev: false,
      sentryDsn: "https://anahtar@o1.ingest.example/2",
    });
    expect(csp).toContain(" https://o1.ingest.example;");
    expect(csp).not.toContain("anahtar");
  });

  it("depo adresini yalnızca bağlantı ve görsel kurallarına ekler", () => {
    const csp = contentSecurityPolicy({
      dev: false,
      storageEndpoint: "https://hesap.r2.example/kova",
    });
    expect(csp).toMatch(/connect-src [^;]* https:\/\/hesap\.r2\.example(;|$)/);
    expect(csp).toMatch(/img-src [^;]* https:\/\/hesap\.r2\.example(;|$)/);
    expect(csp).not.toMatch(/script-src [^;]*r2/);
  });
});

it("Sentry olayından kişisel veri çıkarılır", () => {
  const event = scrubEvent({
    type: undefined,
    user: { email: "ali@ornek.com" },
    request: {
      method: "POST",
      url: "https://zindan.example/a?token=jeton",
      cookies: { oturum: "jeton" },
      headers: { cookie: "jeton" },
      data: { password: "jeton" },
    },
    exception: { values: [{ type: "Error", value: "ali@ornek.com yok" }] },
  } satisfies ErrorEvent);
  expect(JSON.stringify(event)).not.toMatch(/jeton|ornek\.com/);
  expect(event.request?.method).toBe("POST");
});

describe("staging", () => {
  it("yalnızca staging alan adını tanır", () => {
    expect(isStagingUrl("https://staging.zindan.shvazar.com")).toBe(true);
    expect(isStagingUrl("https://zindan.shvazar.com")).toBe(false);
    expect(isStagingUrl("https://staging-yok.example.com")).toBe(false);
    expect(isStagingUrl(undefined)).toBe(false);
    expect(isStagingUrl("gecersiz")).toBe(false);
  });

  it("staging yanıtına noindex başlığı ekler, canlıya eklemez", () => {
    const keys = (noindex: boolean) =>
      securityHeaders({ dev: false, noindex }).map((h) => h.key);
    expect(keys(true)).toContain("X-Robots-Tag");
    expect(keys(false)).not.toContain("X-Robots-Tag");
  });
});
