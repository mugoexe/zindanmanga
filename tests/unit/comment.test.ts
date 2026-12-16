import { describe, expect, it } from "vitest";
import { commentSchema, repeatKey } from "@/lib/validators/comment";

const parse = (body: string, isSpoiler?: unknown) =>
  commentSchema.safeParse({ body, isSpoiler });

describe("yorum doğrulama", () => {
  it("metni sadeleştirir, kutuyu doğru/yanlışa çevirir", () => {
    expect(parse("  bir\r\n\r\n\r\n\r\niki‮ ", "on").data).toEqual({
      body: "bir\n\niki",
      isSpoiler: true,
    });
    expect(parse("bir").data?.isSpoiler).toBe(false);
    // Sunucu, formda çevrilmiş değeri yeniden doğrular.
    expect(parse("bir", true).data?.isSpoiler).toBe(true);
  });

  it("boş, görünmez, uzun ve çok bağlantılı metni reddeder", () => {
    for (const body of [
      "",
      " \n ",
      "​‍",
      "a".repeat(2001),
      "http://a.co https://b.co www.c.co",
    ]) {
      expect(parse(body).success).toBe(false);
    }
    expect(parse("http://a.co https://b.co").success).toBe(true);
    expect(parse("a".repeat(2000)).success).toBe(true);
  });
});

describe("tekrar anahtarı", () => {
  it("boşluk, harf büyüklüğü ve noktalama farkını görmez", () => {
    const key = repeatKey("Kanalıma bakın, çok İYİ videolar var!");
    expect(repeatKey("kanalıma  bakın çok iyi\nvideolar var…")).toBe(key);
    expect(key).not.toBeNull();
  });

  it("kısa metni tekrar saymaz", () => {
    expect(repeatKey("Teşekkürler!")).toBeNull();
  });
});
