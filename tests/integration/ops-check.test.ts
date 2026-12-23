import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { db } from "@/lib/db";
import { countEvent, recentEvents } from "@/lib/event-counter";
import { redis } from "@/lib/redis";
import {
  LIMITS,
  collectMetrics,
  evaluateAlerts,
  notifyAlerts,
  recordRestoreDrill,
  runBackupCheck,
  runOpsCheck,
  runRestoreDrillCheck,
  runUsageCheck,
  type Metrics,
} from "@/server/ops-check";
import { getOpsStatus } from "@/server/ops-status";
import { createWork } from "@/server/works";
import { resetDatabase } from "./reset";

const sendMail = vi.hoisted(() => vi.fn());
vi.mock("@/lib/mail", () => ({ sendMail }));
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
const env = vi.hoisted(() => ({
  OPS_ALERT_EMAIL: "ekip@example.com" as string | undefined,
  STORAGE_BUDGET_GB: 1,
  BACKUP_S3_BUCKET: "yedek" as string | undefined,
}));
vi.mock("@/lib/env", async (original) => {
  const actual = await original<typeof import("@/lib/env")>();
  return {
    env: new Proxy(actual.env, {
      get: (t, k) =>
        k in env ? env[k as keyof typeof env] : t[k as keyof typeof t],
    }),
  };
});

const calm: Metrics = {
  queueWaiting: 0,
  jobFailures: 0,
  pagesStuck: 0,
  diskUsedRatio: 0.4,
  requestErrors: 0,
  healthMs: 120,
};

async function clearOpsKeys() {
  const keys = await redis.keys("ops:*");
  if (keys.length > 0) await redis.del(...keys);
}

async function pageWith(bytes: number, status: "UPLOADED" | "READY") {
  const user = await db.user.create({
    data: {
      name: "A",
      email: `${crypto.randomUUID()}@example.com`,
      username: `u${crypto.randomUUID().slice(0, 8)}`,
    },
  });
  const { workId } = await createWork(user, {
    title: `Eser ${Math.random()}`,
    genre: "fantastik",
    synopsis: "Özet",
    tags: [],
    ageRating: "GENERAL",
    stage: "ONGOING",
    warnings: [],
  });
  if (!workId) throw new Error("Eser oluşmadı.");
  const chapter = await db.chapter.create({
    data: { workId, number: 1, title: "Bir" },
  });
  return db.chapterPage.create({
    data: {
      chapterId: chapter.id,
      position: 1,
      sourceKey: `yuklemeler/${user.id}/${crypto.randomUUID()}`,
      contentType: "image/png",
      bytes,
      status,
    },
  });
}

beforeEach(async () => {
  await resetDatabase();
  await clearOpsKeys();
  sendMail.mockReset();
  env.OPS_ALERT_EMAIL = "ekip@example.com";
  env.BACKUP_S3_BUCKET = "yedek";
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await clearOpsKeys();
  await db.$disconnect();
  redis.disconnect();
});

describe("eşikler", () => {
  it("sakin ölçümde alarm yok, aşılan her eşik ayrı alarm", () => {
    expect(evaluateAlerts(calm)).toEqual([]);
    const alerts = evaluateAlerts({
      ...calm,
      queueWaiting: LIMITS.queueWaiting + 1,
      diskUsedRatio: 0.9,
      healthMs: null,
    });
    expect(alerts.map(({ key }) => key)).toEqual([
      "queueWaiting",
      "diskUsedRatio",
      "healthMs",
    ]);
    // Eşiğin kendisi alarm değildir.
    expect(
      evaluateAlerts({ ...calm, requestErrors: LIMITS.requestErrors }),
    ).toEqual([]);
  });
});

describe("olay sayacı", () => {
  it("son dakikaları toplar, eskileri saymaz", async () => {
    const now = new Date("2026-12-23T10:10:30Z");
    await countEvent("request_error", now);
    await countEvent("request_error", new Date(now.getTime() - 3 * 60_000));
    await countEvent("request_error", new Date(now.getTime() - 9 * 60_000));
    await countEvent("job_failed", now);
    expect(await recentEvents("request_error", 5, now)).toBe(2);
    expect(await recentEvents("job_failed", 5, now)).toBe(1);
  });
});

describe("bildirim", () => {
  it("alarm bir saat içinde bir kez gider, e-posta adresi yoksa yalnızca günlük", async () => {
    const alert = { key: "diskUsedRatio" as const, value: 0.91, limit: 0.85 };
    expect(await notifyAlerts([alert])).toHaveLength(1);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0]?.[0] as { to: string; text: string };
    expect(mail.to).toBe("ekip@example.com");
    expect(mail.text).toContain("%91");
    expect(await notifyAlerts([alert])).toHaveLength(0);
    expect(sendMail).toHaveBeenCalledTimes(1);

    env.OPS_ALERT_EMAIL = undefined;
    const other = { key: "healthMs" as const, value: null, limit: 2000 };
    expect(await notifyAlerts([other])).toHaveLength(1);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it("e-posta gönderilemese de denetim düşmez", async () => {
    sendMail.mockRejectedValueOnce(new Error("SMTP kapalı"));
    const alert = { key: "queueWaiting" as const, value: 80, limit: 50 };
    await expect(notifyAlerts([alert])).resolves.toHaveLength(1);
  });
});

describe("ölçüm", () => {
  it("kuyruk, takılan sayfa, hata sayısı ve sağlık süresini toplar", async () => {
    const now = new Date();
    const stuck = await pageWith(100, "UPLOADED");
    await db.chapterPage.update({
      where: { id: stuck.id },
      data: { updatedAt: new Date(now.getTime() - 20 * 60_000) },
    });
    await pageWith(100, "UPLOADED");
    await countEvent("request_error", now);
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 200 }));
    const queue = { getJobCounts: async () => ({ wait: 7 }) };
    const metrics = await collectMetrics(queue, now);
    expect(metrics).toMatchObject({
      queueWaiting: 7,
      pagesStuck: 1,
      requestErrors: 1,
      jobFailures: 0,
    });
    expect(metrics.healthMs).toBeTypeOf("number");
    expect(metrics.diskUsedRatio).toBeGreaterThan(0);
    expect(metrics.diskUsedRatio).toBeLessThan(1);

    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls++;
      return new Response("{}", { status: 503 });
    });
    expect((await collectMetrics(queue, now, 0)).healthMs).toBeNull();
    expect(calls).toBe(3);
  });

  it("açılışta tek düşen sağlık isteği alarm sayılmaz", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls++;
      if (calls === 1) throw new TypeError("fetch failed");
      return new Response("{}", { status: 200 });
    });
    const queue = { getJobCounts: async () => ({ wait: 0 }) };
    expect((await collectMetrics(queue, new Date(), 0)).healthMs).toBeTypeOf(
      "number",
    );
    expect(calls).toBe(2);
  });

  it("depolama bütçesi aşılınca alarm verir", async () => {
    await pageWith(600_000_000, "READY");
    expect(await runUsageCheck()).toEqual({
      pages: 1,
      sourceBytes: 600_000_000,
    });
    expect(sendMail).not.toHaveBeenCalled();
    await pageWith(600_000_000, "READY");
    await runUsageCheck();
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0]?.[0] as { text: string };
    expect(mail.text).toContain("1.2 GB");
  });
});

describe("yedek tazeliği", () => {
  const now = new Date("2026-12-23T12:00:00Z");
  const hoursAgo = (h: number) => async () =>
    new Date(now.getTime() - h * 3_600_000);
  const mailText = () =>
    (sendMail.mock.calls.at(-1)?.[0] as { text: string } | undefined)?.text;

  it("dünkü gece yedeği alarm değil", async () => {
    expect(await runBackupCheck(now, hoursAgo(8.5))).toBe(8.5);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("26 saatten eski yedek bir kez alarm verir", async () => {
    expect(await runBackupCheck(now, hoursAgo(30))).toBe(30);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(mailText()).toContain("30 saat önce");
    await runBackupCheck(now, hoursAgo(31));
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it("kovada yedek yoksa ya da kovaya ulaşılamazsa alarm", async () => {
    expect(await runBackupCheck(now, async () => null)).toBeNull();
    expect(mailText()).toContain("yedek yok");
    await clearOpsKeys();
    expect(
      await runBackupCheck(now, async () => {
        throw new Error("ECONNREFUSED");
      }),
    ).toBeNull();
    expect(sendMail).toHaveBeenCalledTimes(2);
  });

  it("kova tanımlı değilse denetim kapalı", async () => {
    expect(await runBackupCheck(now, async () => undefined)).toBeUndefined();
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe("geri yükleme tatbikatı", () => {
  const day = 86_400_000;
  const start = new Date("2026-12-01T05:00:00Z");
  const later = (days: number) => new Date(start.getTime() + days * day);
  const mailText = () =>
    (sendMail.mock.calls.at(-1)?.[0] as { text: string } | undefined)?.text;

  it("hiç yapılmadıysa alarm, başarılı tatbikattan sonra 35 gün sessiz", async () => {
    expect(await runRestoreDrillCheck(start)).toBeNull();
    expect(mailText()).toContain("hiç yapılmadı");
    await clearOpsKeys();
    sendMail.mockReset();

    await recordRestoreDrill(true, "62 tablo, 144 satır", start);
    expect(sendMail).not.toHaveBeenCalled();
    expect(await runRestoreDrillCheck(later(35))).toBe(35);
    expect(sendMail).not.toHaveBeenCalled();
    expect(await runRestoreDrillCheck(later(36))).toBe(36);
    expect(mailText()).toContain("36 gün önce");
  });

  it("başarısız tatbikat hemen alarm verir, son başarılı zaman korunur", async () => {
    await recordRestoreDrill(true, "ilk", start);
    await recordRestoreDrill(false, "Geri yükleme başarısız", later(30));
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(mailText()).toContain("başarısız");
    const row = await db.siteSetting.findUniqueOrThrow({
      where: { key: "ops.restoreDrill" },
    });
    expect(row.value).toMatchObject({ ok: false, at: start.toISOString() });
    await clearOpsKeys();
    expect(await runRestoreDrillCheck(later(31))).toBe(31);
    expect(sendMail).toHaveBeenCalledTimes(2);
  });

  it("sunucu dışı yedek tanımlı değilse denetim kapalı", async () => {
    env.BACKUP_S3_BUCKET = undefined;
    expect(await runRestoreDrillCheck(start)).toBeUndefined();
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe("işletim durumu kartı", () => {
  const now = new Date("2026-12-23T12:00:00Z");
  const queue = { getJobCounts: async () => ({ wait: 3 }) };
  const byKey = async (at: Date) =>
    Object.fromEntries((await getOpsStatus(at)).map((row) => [row.key, row]));

  it("worker ölçmediyse değerler bilinmiyor, yedek ve tatbikat uyarıda", async () => {
    const rows = await byKey(now);
    expect(rows.worker).toMatchObject({ value: null, ok: false });
    expect(rows.queueWaiting).toMatchObject({ value: null, ok: false });
    expect(rows.backupAgeHours).toMatchObject({ value: null, ok: false });
    expect(rows.restoreDrillDays).toMatchObject({ value: null, ok: false });
  });

  it("worker'ın son ölçümünü, yedek yaşını ve tatbikatı gösterir", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("ok")),
    );
    await runOpsCheck(queue, now);
    await runBackupCheck(
      now,
      async () => new Date(now.getTime() - 30 * 3_600_000),
    );
    await recordRestoreDrill(true, "62 tablo", now);

    const rows = await byKey(new Date(now.getTime() + 4 * 60_000));
    expect(rows.worker).toMatchObject({ value: 4, ok: true });
    expect(rows.queueWaiting).toMatchObject({ value: 3, ok: true });
    expect(rows.healthMs?.ok).toBe(true);
    expect(rows.backupAgeHours).toMatchObject({ value: 30, ok: false });
    expect(rows.restoreDrillDays).toMatchObject({ value: 0, ok: true });

    // 16 dakika sonra worker durmuş sayılır, eski ölçüm gösterilmez.
    const stale = await byKey(new Date(now.getTime() + 16 * 60_000));
    expect(stale.worker).toMatchObject({ value: 16, ok: false });
    expect(stale.queueWaiting?.value).toBeNull();
  });

  it("sunucu dışı yedek tanımlı değilse yedek satırları yok", async () => {
    env.BACKUP_S3_BUCKET = undefined;
    const rows = await byKey(now);
    expect(rows.backupAgeHours).toBeUndefined();
    expect(rows.restoreDrillDays).toBeUndefined();
  });
});

describe("sağlık ucu", () => {
  it("veritabanı ve Redis açıkken 200, önbelleklenmez", async () => {
    const response = await health();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      ok: true,
      database: true,
      redis: true,
    });
  });
});
