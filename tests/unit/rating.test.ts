import { describe, expect, it } from "vitest";
import { ratingSchema } from "@/lib/validators/rating";

const parse = (input: Record<string, unknown>) =>
  ratingSchema.safeParse({ review: "", ...input });

describe("puan doğrulama", () => {
  it("formdan gelen yazıyı sayıya çevirir, incelemesiz puanı kabul eder", () => {
    expect(parse({ score: "4" }).data).toEqual({
      score: 4,
      review: "",
      isSpoiler: false,
    });
    expect(parse({ score: 5, review: " ​ " }).data?.review).toBe("");
  });

  it("1-5 dışındaki, kesirli ve eksik puanı reddeder", () => {
    for (const score of ["0", "6", "4.5", "", "beş", undefined, null]) {
      expect(parse({ score }).success).toBe(false);
    }
    expect(parse({ score: 3, review: "a".repeat(4001) }).success).toBe(false);
  });
});
