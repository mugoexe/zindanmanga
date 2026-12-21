import { describe, expect, it } from "vitest";
import {
  isJunk,
  isSafePath,
  naturalCompare,
  pageTypeOf,
  readZip,
  ZIP_LIMITS,
  ZipError,
  type ZipLimits,
} from "@/lib/zip-import";
import { makeZip, type ZipEntry } from "../zip-fixture";

const blob = (entries: ZipEntry[]) => new Blob([makeZip(entries)]);
const png = (text: string) => ({ data: `png:${text}` });

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
    return "ok";
  } catch (error) {
    return error instanceof ZipError ? error.code : String(error);
  }
}

describe("arşivdeki adlar", () => {
  it("yalnızca arşiv içinde kalan yollar güvenli", () => {
    for (const name of ["01.png", "bolum 1/02.jpg", "a/b/c.webp", "..x.png"]) {
      expect(isSafePath(name), name).toBe(true);
    }
    for (const name of [
      "../evil.png",
      "a/../../evil.png",
      "/etc/passwd",
      "C:/Windows/x.png",
      "a\u0000.png",
      "",
    ]) {
      expect(isSafePath(name), name).toBe(false);
    }
  });

  it("yalnızca görsel uzantıları alınır, büyük harf de", () => {
    expect(pageTypeOf("a/01.JPG")).toBe("image/jpeg");
    expect(pageTypeOf("01.jpeg")).toBe("image/jpeg");
    expect(pageTypeOf("01.png")).toBe("image/png");
    expect(pageTypeOf("01.webp")).toBe("image/webp");
    expect(pageTypeOf("01.gif")).toBeUndefined();
    expect(pageTypeOf("png")).toBeUndefined();
    expect(pageTypeOf("01.png.exe")).toBeUndefined();
  });

  it("arşiv yazılımı artıkları sessizce atlanır", () => {
    expect(isJunk("__MACOSX/._01.png")).toBe(true);
    expect(isJunk("bolum/.DS_Store")).toBe(true);
    expect(isJunk("Thumbs.db")).toBe(true);
    expect(isJunk("bolum/")).toBe(true);
    expect(isJunk("bolum/01.png")).toBe(false);
  });

  it("doğal sıra sayıları sayı gibi, klasörü de yolla sıralar", () => {
    const names = ["b/1.png", "a/10.png", "a/2.png", "a/1.png", "A/3.png"];
    expect([...names].sort(naturalCompare)).toEqual([
      "a/1.png",
      "a/2.png",
      "A/3.png",
      "a/10.png",
      "b/1.png",
    ]);
  });
});

describe("ZIP içe aktarma", () => {
  it("görseller doğal sırayla, türüyle ve içeriğiyle çıkar", async () => {
    const result = await readZip(
      blob([
        { name: "bolum/10.png", ...png("10") },
        { name: "bolum/2.jpg", ...png("2"), store: true },
        { name: "bolum/1.webp", ...png("1") },
        { name: "bolum/", data: "" },
        { name: "__MACOSX/bolum/._1.webp", data: "x" },
      ]),
    );
    expect(result.skipped).toEqual([]);
    expect(result.files.map(({ name, type }) => [name, type])).toEqual([
      ["bolum/1.webp", "image/webp"],
      ["bolum/2.jpg", "image/jpeg"],
      ["bolum/10.png", "image/png"],
    ]);
    expect(await result.files[2]!.text()).toBe("png:10");
  });

  it("yol geçişi, görsel olmayan ve şifreli kayıt gerekçesiyle atlanır", async () => {
    const result = await readZip(
      blob([
        { name: "01.png", ...png("1") },
        { name: "../../kacak.png", ...png("x") },
        { name: "..\\kacak.png", ...png("x") },
        { name: "notlar.txt", data: "merhaba" },
        { name: "gizli.png", ...png("x"), flags: 1 },
        { name: "bzip.png", ...png("x"), method: 12 },
      ]),
    );
    expect(result.files.map(({ name }) => name)).toEqual(["01.png"]);
    expect(result.skipped).toEqual([
      { name: "../../kacak.png", reason: "UNSAFE_PATH" },
      { name: "../kacak.png", reason: "UNSAFE_PATH" },
      { name: "notlar.txt", reason: "NOT_IMAGE" },
      { name: "gizli.png", reason: "UNSUPPORTED" },
      { name: "bzip.png", reason: "UNSUPPORTED" },
    ]);
  });

  it("zip bombası: açılan bayt sayılır, sınırı aşan sayfa alınmaz", async () => {
    // 5 MB sıfır birkaç KB'a sıkışır; beyana bakılmaz, açılırken kesilir.
    const bomb = new Uint8Array(5 * 1024 * 1024);
    const zip = makeZip([
      { name: "01.png", ...png("1") },
      { name: "02.png", data: bomb },
    ]);
    expect(zip.length).toBeLessThan(20_000);
    const limits: ZipLimits = { ...ZIP_LIMITS, pageBytes: 1024 * 1024 };
    const result = await readZip(new Blob([zip]), limits);
    expect(result.files.map(({ name }) => name)).toEqual(["01.png"]);
    expect(result.skipped).toEqual([
      { name: "02.png", reason: "FILE_TOO_LARGE" },
    ]);
  });

  it("açılmış toplam bölüm sınırını aşarsa arşiv reddedilir", async () => {
    const page = new Uint8Array(600);
    const zip = blob(
      ["1", "2", "3"].map((n) => ({ name: `${n}.png`, data: page })),
    );
    const limits = { ...ZIP_LIMITS, pageBytes: 1000, totalBytes: 1500 };
    expect(await codeOf(readZip(zip, limits))).toBe("CHAPTER_TOO_LARGE");
    expect(await codeOf(readZip(zip, { ...limits, totalBytes: 1800 }))).toBe(
      "ok",
    );
  });

  it("sayfa, kayıt ve arşiv boyutu sınırları", async () => {
    const zip = blob(
      ["1", "2", "3"].map((n) => ({ name: `${n}.png`, ...png(n) })),
    );
    expect(await codeOf(readZip(zip, { ...ZIP_LIMITS, pages: 2 }))).toBe(
      "TOO_MANY_PAGES",
    );
    expect(await codeOf(readZip(zip, { ...ZIP_LIMITS, entries: 2 }))).toBe(
      "ZIP_TOO_MANY_ENTRIES",
    );
    expect(
      await codeOf(readZip(zip, { ...ZIP_LIMITS, archiveBytes: 100 })),
    ).toBe("ZIP_TOO_LARGE");
  });

  it("ZIP olmayan, bozuk ve boş arşiv", async () => {
    expect(await codeOf(readZip(new Blob(["merhaba dünya"])))).toBe("NOT_ZIP");
    const zip = makeZip([{ name: "01.png", data: new Uint8Array(4000) }]);
    // Sıkıştırılmış verinin ortası bozulur.
    zip.fill(0xff, 40, 60);
    expect(await codeOf(readZip(new Blob([zip])))).toBe("NOT_ZIP");
    expect(await codeOf(readZip(blob([{ name: "bolum/", data: "" }])))).toBe(
      "ZIP_EMPTY",
    );
  });

  it("ZIP64 işaretli arşiv desteklenmez", async () => {
    const zip = makeZip([{ name: "01.png", ...png("1") }]);
    zip.writeUInt32LE(0xffffffff, zip.length - 6);
    expect(await codeOf(readZip(new Blob([zip])))).toBe("ZIP_UNSUPPORTED");
  });
});
