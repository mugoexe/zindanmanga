import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Faz 9 Blok E: her sunucu işlemi ve API ucu bir yetki denetimiyle başlar.
// Yeni işlem denetimsiz eklenirse bu test kırılır. Bilinçli olarak herkese
// açık olanlar aşağıda gerekçesiyle listelenir.

const APP = "src/app";

function files(dir: string, name: RegExp): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return files(path, name);
    return name.test(entry) ? [path] : [];
  });
}

/** Dosyadaki `const staff = () => requireStaff(...)` gibi kısaltmalar. */
function aliases(source: string, guard: RegExp): string[] {
  return [
    ...source.matchAll(/const (\w+) = (?:async )?\([^)]*\) =>\s*(\w+)\(/g),
  ]
    .filter((m) => guard.test(`${m[2]}(`))
    .map((m) => m[1]!);
}

/** Dışa açık işlevlerin adı ve ilk satırları. */
function exported(source: string): { name: string; body: string }[] {
  return [
    ...source.matchAll(
      /export async function (\w+)\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g,
    ),
  ].map((m) => ({ name: m[1]!, body: m[2]! }));
}

const USER_GUARD =
  /\b(requireUser|requireStaff|requireRole|requireOwner|getCurrentUser)\(/;
const STAFF_GUARD = /\brequireStaff\(/;

/** Oturumsuz çalışan işlemler ve korumaları. */
const PUBLIC_ACTIONS: Record<string, RegExp> = {
  // E-postadaki imzalı bağlantı; jeton doğrulanmadan iş yapılmaz.
  turnOffDigestAction: /readUnsubscribeToken\(/,
};

/** Ekip sayfalarında okura açık işlemler (şikâyet ve itiraz). */
const READER_ACTIONS_IN_STAFF_AREA = new Set(["reportAction", "appealAction"]);

describe("sunucu işlemleri", () => {
  const actions = files(APP, /^actions\.ts$/);

  it("dosyalar bulunur", () => {
    expect(actions.length).toBeGreaterThan(15);
  });

  for (const file of actions) {
    const source = readFileSync(file, "utf8");
    const path = relative(APP, file);
    const staffArea = /^(admin|moderasyon)\//.test(path);
    const userAliases = aliases(source, USER_GUARD);
    const staffAliases = aliases(source, STAFF_GUARD);

    for (const { name, body } of exported(source)) {
      it(`${path} ${name} yetki denetler`, () => {
        const calls = (names: string[]) =>
          names.some((alias) => new RegExp(`\\b${alias}\\(`).test(body));
        const publicGuard = PUBLIC_ACTIONS[name];
        if (publicGuard) {
          expect(publicGuard.test(body)).toBe(true);
          return;
        }
        if (staffArea && !READER_ACTIONS_IN_STAFF_AREA.has(name)) {
          expect(STAFF_GUARD.test(body) || calls(staffAliases)).toBe(true);
          return;
        }
        expect(USER_GUARD.test(body) || calls(userAliases)).toBe(true);
      });
    }
  }
});

/** Sarmalayıcısız API uçları ve korumaları. */
const RAW_ROUTES: Record<string, RegExp> = {
  // Better Auth kendi köken ve oturum denetimini yapar.
  "api/auth/[...all]/route.ts": /toNextJsHandler\(auth\)/,
  // Ödeme dönüşü: hız sınırı ve sonucun iyzico'dan sunucuda sorgulanması.
  "api/odeme/iyzico/donus/route.ts": /consumeRateLimit[\s\S]*confirmPayment\(/,
  "api/cuzdan/iyzico/donus/route.ts":
    /consumeRateLimit[\s\S]*confirmTokenPurchase\(/,
  // iyzico bildirimi: imza doğrulanmadan iş yapılmaz.
  "api/odeme/iyzico/bildirim/route.ts": /verifyHex|signature/,
  // Worker'ın iç çağrısı: paylaşılan sır.
  "api/internal/works/route.ts": /isInternalRequest\(request\)/,
  // Abonelikten çıkış: imzalı jeton.
  "api/unsubscribe/route.ts": /readUnsubscribeToken\(/,
  // Hesap dökümü ve fatura: oturum ve sahiplik ya da ekip.
  "api/account/export/route.ts": /getCurrentUser\(/,
  "api/fatura/[numara]/route.ts": /getCurrentUser\([\s\S]*isStaff\(/,
  // Görseller: herkese açık dosyalar; serveImage dosya adını kalıpla
  // doğrular, depodaki başka dosyaya ulaşılamaz.
  "api/avatars/[file]/route.ts": /serveImage\("avatars"/,
  "api/covers/[file]/route.ts": /serveImage\("covers"/,
  "api/products/[file]/route.ts": /serveImage\("products"/,
  // Bölüm sayfası görseli: bölümün okura açık ve kilidinin açık olması.
  "api/pages/[page]/[file]/route.ts": /visible/,
  // Sağlık ucu: herkese açık, yalnızca açık/kapalı bilgisi döner.
  "api/health/route.ts": /checkHealth\(\)/,
};

describe("API uçları", () => {
  for (const file of files(join(APP, "api"), /^route\.tsx?$/)) {
    const path = relative(APP, file);
    const source = readFileSync(file, "utf8");
    it(`${path} korumalı`, () => {
      const handlers = [
        ...source.matchAll(
          /export (?:const \{? ?|async function )(GET|POST|PUT|PATCH|DELETE)\b/g,
        ),
      ];
      expect(handlers.length).toBeGreaterThan(0);
      const wrapped = /export const \w+ = (userRoute|publicRoute)\(/;
      const raw = RAW_ROUTES[path];
      if (raw) {
        expect(raw.test(source)).toBe(true);
        return;
      }
      // Her işleyici userRoute ya da publicRoute (köken, boyut, Zod) ile.
      for (const handler of handlers) {
        expect(handler[0].startsWith("export const")).toBe(true);
      }
      expect(wrapped.test(source)).toBe(true);
    });
  }
});

/** Okurun kendi adına yaptığı işler: yönetim kaydı gerekmez. */
const READER_WRITES = new Set([
  "moderation.report",
  "moderation.appeal",
  "ratings.saveRating",
  "ratings.deleteRating",
  "reading.answerAge",
]);

describe("yönetim yazma işlemleri denetim kaydı bırakır", () => {
  const staffActions = [
    ...files(join(APP, "admin"), /^actions\.ts$/),
    join(APP, "moderasyon/actions.ts"),
    join(APP, "(public)/eser/[slug]/actions.ts"),
  ];
  const called = new Map<string, string>();
  for (const file of staffActions) {
    const source = readFileSync(file, "utf8");
    for (const m of source.matchAll(
      /import \{([^}]*)\} from "@\/server\/([\w-]+)"/g,
    )) {
      for (const name of m[1]!.split(",").map((n) => n.trim())) {
        if (name) called.set(`${m[2]}.${name}`, `src/server/${m[2]}.ts`);
      }
    }
  }

  for (const [key, path] of called) {
    if (READER_WRITES.has(key)) continue;
    const name = key.split(".")[1]!;
    const source = readFileSync(path, "utf8");
    const body = new RegExp(
      `export async function ${name}\\b[\\s\\S]*?\\n\\}`,
    ).exec(source)?.[0];
    if (
      !body ||
      !/\.(create|update|upsert|delete)\w*\(|\$transaction/.test(body)
    ) {
      continue;
    }
    it(`${key} kayıt yazar`, () => {
      expect(/recordAudit\(|moderationAction\.create\(/.test(body)).toBe(true);
    });
  }
});
