import { describe, expect, it } from "vitest";
import tr from "@/messages/tr.json";

function emptyKeys(node: unknown, path = ""): string[] {
  if (typeof node === "string") return node.trim() ? [] : [path];
  if (typeof node !== "object" || node === null) return [path];
  return Object.entries(node).flatMap(([key, value]) =>
    emptyKeys(value, path ? `${path}.${key}` : key),
  );
}

describe("messages/tr.json", () => {
  it("boş veya metin olmayan değer içermez", () => {
    expect(emptyKeys(tr)).toEqual([]);
  });
});
