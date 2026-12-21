import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  processPageImage,
  SEGMENT_MAX_HEIGHT,
  segmentHeights,
  variantWidths,
} from "@/lib/page-images";
import { pageFileKey } from "@/lib/page-segments";
import {
  PAGE_URL_WINDOW,
  pageUrlExpiry,
  signPagePath,
  verifyPagePath,
} from "@/lib/page-url-signing";

const image = (width: number, height: number) =>
  sharp({
    create: { width, height, channels: 3, background: "#3a5f8a" },
  });

/**
 * İki kareli hareketli WebP. Bu sharp sürümü hareketli WebP yazamadığı için
 * biçim tanımına göre elle kurulur: VP8X (animasyon bayrağı), ANIM, iki ANMF.
 */
async function animatedWebp(width: number, height: number): Promise<Buffer> {
  const u24 = (value: number) =>
    Buffer.from([value & 255, (value >> 8) & 255, (value >> 16) & 255]);
  const chunk = (id: string, data: Buffer) => {
    const size = Buffer.alloc(4);
    size.writeUInt32LE(data.length);
    const pad = Buffer.alloc(data.length % 2);
    return Buffer.concat([Buffer.from(id), size, data, pad]);
  };
  const still = await image(width, height).webp({ lossless: true }).toBuffer();
  const frame = still.subarray(12);
  const size = [u24(width - 1), u24(height - 1)];
  const body = Buffer.concat([
    Buffer.from("WEBP"),
    chunk("VP8X", Buffer.concat([Buffer.from([0x02, 0, 0, 0]), ...size])),
    chunk("ANIM", Buffer.alloc(6)),
    ...[0, 1].map(() =>
      chunk(
        "ANMF",
        Buffer.concat([
          u24(0),
          u24(0),
          ...size,
          u24(100),
          Buffer.alloc(1),
          frame,
        ]),
      ),
    ),
  ]);
  const length = Buffer.alloc(4);
  length.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from("RIFF"), length, body]);
}

describe("bölme hesabı", () => {
  it("varyantlar görselden geniş olmaz", () => {
    expect(variantWidths(500)).toEqual([500]);
    expect(variantWidths(800)).toEqual([720, 800]);
    expect(variantWidths(1440)).toEqual([720, 1080, 1440]);
    expect(variantWidths(3000)).toEqual([720, 1080, 1440]);
  });

  it("parçalar sınırı aşmaz ve toplamı korur", () => {
    expect(segmentHeights(1000)).toEqual([1000]);
    expect(segmentHeights(SEGMENT_MAX_HEIGHT)).toEqual([SEGMENT_MAX_HEIGHT]);
    for (const height of [1801, 5000, 12_345]) {
      const parts = segmentHeights(height);
      expect(parts.reduce((total, part) => total + part, 0)).toBe(height);
      expect(Math.max(...parts)).toBeLessThanOrEqual(SEGMENT_MAX_HEIGHT);
      expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
    }
  });
});

describe("sayfa görseli", () => {
  it("uzun şeridi parçalara böler, her parçaya varyant ve blurhash üretir", async () => {
    const input = await image(900, 4000).png().toBuffer();
    const page = await processPageImage(input);
    if ("error" in page) throw new Error(page.error);

    expect(page).toMatchObject({ width: 900, height: 4000 });
    expect(page.segments.map(({ height }) => height)).toEqual([
      1334, 1333, 1333,
    ]);
    for (const segment of page.segments) {
      expect(segment.blurhash.length).toBeGreaterThan(6);
      expect(
        segment.files.map(({ width, format }) => `${width}-${format}`),
      ).toEqual(["720-webp", "720-avif", "900-webp", "900-avif"]);
      const avif = await sharp(segment.files[1]?.data).metadata();
      expect(avif.format).toBe("heif");
    }
  });

  it("geniş görseli 1440'a küçültür, EXIF ve konumu siler", async () => {
    const input = await image(2400, 1200)
      .jpeg()
      .withExif({ IFD0: { Copyright: "gizli" }, IFD3: { GPSLatitudeRef: "N" } })
      .toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();

    const page = await processPageImage(input);
    if ("error" in page) throw new Error(page.error);
    expect(page).toMatchObject({ width: 1440, height: 720 });
    for (const file of page.segments[0]?.files ?? []) {
      const meta = await sharp(file.data).metadata();
      expect(meta.exif).toBeUndefined();
      expect(file.data.includes("gizli")).toBe(false);
    }
  });

  it("yön bilgisini uygular", async () => {
    // 6: 90 derece döndürülmüş fotoğraf. Çevrilince en ve boy yer değiştirir.
    const input = await image(600, 300)
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const page = await processPageImage(input);
    if ("error" in page) throw new Error(page.error);
    expect(page).toMatchObject({ width: 300, height: 600 });
  });

  it("görsel olmayanı, hareketliyi, dar ve aşırı uzun görseli reddeder", async () => {
    const html = Buffer.from("<html><script>alert(1)</script></html>");
    expect(await processPageImage(html)).toEqual({ error: "INVALID_IMAGE" });

    const gif = await image(300, 300).gif().toBuffer();
    expect(await processPageImage(gif)).toEqual({ error: "INVALID_IMAGE" });

    const animated = await animatedWebp(300, 600);
    expect((await sharp(animated).metadata()).pages).toBe(2);
    expect(await processPageImage(animated)).toEqual({ error: "ANIMATED" });

    const narrow = await image(150, 600).png().toBuffer();
    expect(await processPageImage(narrow)).toEqual({ error: "TOO_SMALL" });

    const tall = await image(300, 21_000).png().toBuffer();
    expect(await processPageImage(tall)).toEqual({ error: "TOO_LARGE" });
  });
});

describe("okur sayfa adresi", () => {
  const id = "01a29559-a2b9-708f-b1c8-b709bcd8c5d3";
  const file = "0-720-96e5943330e3a7ee.avif";

  it("işlenmiş dosyanın adresi depo anahtarına geri döner", () => {
    expect(pageFileKey(id, file)).toBe(`sayfalar/${id}/${file}`);
  });

  it.each([
    [id, "../../yuklemeler/x"],
    [id, "0-720-96e5943330e3a7ee.png"],
    [id, "0-720-96E5943330E3A7EE.webp"],
    ["yuklemeler", file],
    [`${id}/..`, file],
  ])("başka dosyaya çıkmaz: %s/%s", (page, name) => {
    expect(pageFileKey(page, name)).toBeNull();
  });
});

describe("imzalı sayfa adresi", () => {
  const key = Buffer.from("deneme-anahtari-deneme-anahtari-32");
  const path =
    "01a29559-a2b9-708f-b1c8-b709bcd8c5d3/0-720-96e5943330e3a7ee.avif";
  const now = Date.UTC(2026, 11, 21, 10, 7);

  function parts(url: string) {
    const query = new URL(url, "http://x").searchParams;
    return [query.get("e"), query.get("s")] as const;
  }

  it("aynı yarım saatte herkese aynı adres, 30 ile 60 dakika geçerli", () => {
    const expires = pageUrlExpiry(now);
    expect(pageUrlExpiry(now + 60_000)).toBe(expires);
    const remaining = expires * 1000 - now;
    expect(remaining).toBeGreaterThan(PAGE_URL_WINDOW);
    expect(remaining).toBeLessThanOrEqual(2 * PAGE_URL_WINDOW);
  });

  it("süresi içinde geçerli, sonra değil", () => {
    const [expires, signature] = parts(
      signPagePath(key, path, pageUrlExpiry(now)),
    );
    expect(verifyPagePath(key, path, expires, signature, now)).toBe("ok");
    const later = Number(expires) * 1000 + 1;
    expect(verifyPagePath(key, path, expires, signature, later)).toBe(
      "expired",
    );
  });

  it("başka dosya, uzatılmış süre ya da başka anahtarla geçmez", () => {
    const [expires, signature] = parts(
      signPagePath(key, path, pageUrlExpiry(now)),
    );
    const other = path.replace("0-720", "1-720");
    expect(verifyPagePath(key, other, expires, signature, now)).toBe("invalid");
    const longer = String(Number(expires) + 3600);
    expect(verifyPagePath(key, path, longer, signature, now)).toBe("invalid");
    const stranger = Buffer.from("baska-anahtar-baska-anahtar-baska");
    expect(verifyPagePath(stranger, path, expires, signature, now)).toBe(
      "invalid",
    );
    expect(verifyPagePath(key, path, null, signature, now)).toBe("invalid");
    expect(verifyPagePath(key, path, expires, null, now)).toBe("invalid");
  });

  it("çok ileri tarihli imza kabul edilmez", () => {
    const far = pageUrlExpiry(now) + 24 * 3600;
    const [expires, signature] = parts(signPagePath(key, path, far));
    expect(verifyPagePath(key, path, expires, signature, now)).toBe("invalid");
  });
});
