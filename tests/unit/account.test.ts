import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { AVATAR_SIZE, toWebp } from "@/lib/images";
import { describeDevice } from "@/lib/device";
import { safeNextPath } from "@/lib/next-path";
import { profileSchema } from "@/lib/validators/account";

describe("safeNextPath", () => {
  it.each([
    ["/hesap", "/hesap"],
    ["/hesap/guvenlik?a=1", "/hesap/guvenlik?a=1"],
    [null, "/"],
    ["", "/"],
    ["https://kotu.example", "/"],
    ["//kotu.example", "/"],
    ["/\\kotu.example", "/"],
    ["/\t/kotu.example", "/"],
    ["javascript:alert(1)", "/"],
  ])("%j → %s", (value, expected) => {
    expect(safeNextPath(value)).toBe(expected);
  });
});

describe("profileSchema", () => {
  const parse = (input: object) =>
    profileSchema.safeParse({ name: "Deniz", bio: "", links: "", ...input });

  it("bağlantıları satır satır okur, yinelenenleri atar", () => {
    const links = " https://a.com/x \r\n\nhttps://b.com\nhttps://b.com";
    expect(parse({ links }).data?.links).toEqual([
      "https://a.com/x",
      "https://b.com",
    ]);
  });

  it.each([
    "http://a.com",
    "javascript:alert(1)",
    "https://taninan.com@kotu.com",
    "https://localhost",
    "a.com",
    Array.from({ length: 6 }, (_, i) => `https://a${i}.com`).join("\n"),
  ])("bağlantıyı reddeder: %j", (links) => {
    expect(parse({ links }).success).toBe(false);
  });

  it.each(["", "   ", "a".repeat(51), "De​niz", "De‮niz", "De\nniz"])(
    "adı reddeder: %j",
    (name) => {
      expect(parse({ name }).success).toBe(false);
    },
  );

  it("Türkçe adı ve 500 karakterlik biyografiyi kabul eder", () => {
    expect(parse({ name: "Çağrı Işık", bio: "ğ".repeat(500) }).success).toBe(
      true,
    );
    expect(parse({ bio: "a".repeat(501) }).success).toBe(false);
  });
});

describe("toWebp", () => {
  const source = sharp({
    create: { width: 600, height: 300, channels: 3, background: "#3b3fd8" },
  });

  it("256 piksel WebP üretir, konum bilgisini siler", async () => {
    const input = await source
      .clone()
      .jpeg()
      .withExif({ IFD3: { GPSLatitudeRef: "N" } })
      .toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();

    const output = await toWebp(input, AVATAR_SIZE);
    const meta = await sharp(output ?? undefined).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 256, height: 256 });
    expect(meta.exif).toBeUndefined();
  });

  it("görsel olmayan veya izinsiz türdeki dosyayı reddeder", async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>';
    const gif = await source.clone().gif().toBuffer();
    const png = await source.clone().png().toBuffer();
    const script = Buffer.from("<script>alert(1)</script>");
    const truncated = png.subarray(0, 60);
    for (const input of [script, Buffer.from(svg), gif, truncated]) {
      expect(await toWebp(input, AVATAR_SIZE)).toBeNull();
    }
  });
});

it("cihazı tanır", () => {
  const webkit = "AppleWebKit/537.36 (KHTML, like Gecko)";
  expect(
    describeDevice(
      `Mozilla/5.0 (Windows NT 10.0) ${webkit} Chrome/140 Safari/537.36 Edg/140`,
    ),
  ).toBe("Edge, Windows");
  expect(
    describeDevice(`Mozilla/5.0 (Linux; Android 15) ${webkit} Chrome/140`),
  ).toBe("Chrome, Android");
  expect(describeDevice("curl/8")).toBeNull();
  expect(describeDevice(null)).toBeNull();
});
