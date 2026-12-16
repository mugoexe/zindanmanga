import { expect, it } from "vitest";
import { slugify } from "@/lib/slug";

it.each([
  ["Işığın Gölgesi", "isigin-golgesi"],
  ["İSTANBUL'da Çığ & Öfke", "istanbul-da-cig-ofke"],
  ["  --Son Vapur 23.40!  ", "son-vapur-23-40"],
  ["Café", "cafe"],
  ["魔王", ""],
])("%s → %s", (text, slug) => {
  expect(slugify(text)).toBe(slug);
});

it("kesilince tireyle bitmez", () => {
  expect(slugify("abc def", 4)).toBe("abc");
});
