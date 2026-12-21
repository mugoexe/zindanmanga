import { describe, expect, it } from "vitest";
import { newWorkSchema, workSchema } from "@/lib/validators/work";

const valid = {
  title: "Tuz Haritacısı",
  genre: "fantastik",
  synopsis: "",
  tags: "",
  ageRating: "GENERAL",
};
const parse = (input: object) => workSchema.safeParse({ ...valid, ...input });

describe("workSchema", () => {
  it("etiketleri ayırır, küçültür, aynı olanları atar", () => {
    expect(
      parse({ tags: "#Işık, KIŞ ,kis,, kayıp   şehir" }).data?.tags,
    ).toEqual(["ışık", "kış", "kayıp şehir"]);
  });

  it.each([
    { title: " " },
    { title: "a".repeat(121) },
    { title: "Tuz‮" },
    { genre: "" },
    { genre: "../x" },
    { ageRating: "" },
    { warnings: ["YOK"] },
    { synopsis: "a".repeat(2001) },
    { tags: "!!" },
    { tags: "a".repeat(31) },
    { tags: Array.from({ length: 11 }, (_, i) => `e${i}`).join() },
  ])("reddeder: %o", (input) => {
    expect(parse(input).success).toBe(false);
  });

  it("uyarıları tekli, çoklu veya boş kabul eder", () => {
    expect(parse({}).data?.warnings).toEqual([]);
    expect(parse({ warnings: "GORE" }).data?.warnings).toEqual(["GORE"]);
    expect(parse({ warnings: ["GORE", "ABUSE"] }).success).toBe(true);
  });

  it("cinsel içerik yalnızca 18 yaş ve üstünde olur", () => {
    const warnings = "SEXUAL_CONTENT";
    expect(parse({ warnings, ageRating: "AGE_16" }).success).toBe(false);
    expect(parse({ warnings, ageRating: "AGE_18" }).success).toBe(true);
  });

  it("seçilmemiş alanların uyarısı Türkçedir", () => {
    // Seçilmemiş liste ve işaret kutusu formdan hiç gelmez.
    const result = newWorkSchema.safeParse({
      title: "",
      synopsis: "",
      tags: "",
    });
    const messages = result.error?.issues.map(({ message }) => message) ?? [];
    expect(messages).toHaveLength(5);
    expect(messages.join()).not.toMatch(/invalid|expected/i);
  });

  it("yeni eser özgünlük onayı ve biçim ister", () => {
    const type = "WEBTOON";
    expect(newWorkSchema.safeParse({ ...valid, type }).success).toBe(false);
    expect(newWorkSchema.safeParse({ ...valid, original: "on" }).success).toBe(
      false,
    );
    const result = newWorkSchema.safeParse({ ...valid, type, original: "on" });
    expect(result.data?.type).toBe("WEBTOON");
    expect(
      newWorkSchema.safeParse({ ...valid, type: "COMIC", original: "on" })
        .success,
    ).toBe(false);
  });
});
