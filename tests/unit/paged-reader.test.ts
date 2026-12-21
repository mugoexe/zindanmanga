import { describe, expect, it } from "vitest";
import {
  keyStep,
  pageToPosition,
  positionToPage,
  spreadOf,
  spreads,
  swipeStep,
  tapStep,
} from "@/lib/paged-reader";

describe("sayfa grupları", () => {
  it("tek sayfada her sayfa kendi başına durur", () => {
    expect(spreads(3, false)).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ]);
  });

  it("çift sayfada kapak tek, sonrası ikişer; tek kalan son sayfa yalnız", () => {
    expect(spreads(5, true)).toEqual([
      [0, 0],
      [1, 2],
      [3, 4],
    ]);
    expect(spreads(4, true)).toEqual([
      [0, 0],
      [1, 2],
      [3, 3],
    ]);
    expect(spreads(0, true)).toEqual([]);
  });

  it("düzen değişince okur aynı sayfanın grubunda kalır", () => {
    const double = spreads(6, true);
    expect(spreadOf(double, 0)).toBe(0);
    expect(spreadOf(double, 2)).toBe(1);
    expect(spreadOf(double, 3)).toBe(2);
    expect(spreadOf(double, 5)).toBe(3);
    expect(spreadOf(double, 99)).toBe(3);
    expect(spreadOf([], 0)).toBe(0);
  });
});

describe("kalınan yer", () => {
  it("ilk sayfa başta, son sayfa bitmiş sayılır", () => {
    expect(pageToPosition(0, 20)).toBe(0);
    expect(pageToPosition(19, 20)).toBe(1000);
    expect(pageToPosition(1, 1)).toBe(1000);
  });

  it("sayfa ile oran birbirine döner, kaydırmalı okuyucudan gelen oran da", () => {
    for (const page of [0, 3, 10, 19]) {
      expect(positionToPage(pageToPosition(page, 20), 20)).toBe(page);
    }
    expect(positionToPage(500, 21)).toBe(10);
    expect(positionToPage(985, 20)).toBe(19);
    expect(positionToPage(1000, 0)).toBe(0);
  });
});

describe("çevirme yönü", () => {
  it("sağdan sola okurken sol ok, sağa kaydırma ve sol kenar ilerletir", () => {
    expect(keyStep("ArrowLeft", "rtl")).toBe(1);
    expect(keyStep("ArrowRight", "rtl")).toBe(-1);
    expect(swipeStep(120, "rtl")).toBe(1);
    expect(swipeStep(-120, "rtl")).toBe(-1);
    expect(tapStep(0.1, "rtl")).toBe(1);
    expect(tapStep(0.9, "rtl")).toBe(-1);
  });

  it("soldan sağa okurken tersi", () => {
    expect(keyStep("ArrowRight", "ltr")).toBe(1);
    expect(keyStep("ArrowLeft", "ltr")).toBe(-1);
    expect(swipeStep(-120, "ltr")).toBe(1);
    expect(tapStep(0.9, "ltr")).toBe(1);
  });

  it("kısa kayma, ortaya dokunma ve başka tuş çevirmez", () => {
    expect(swipeStep(30, "rtl")).toBe(0);
    expect(tapStep(0.5, "ltr")).toBe(0);
    expect(keyStep("ArrowDown", "rtl")).toBe(0);
    expect(keyStep("PageDown", "rtl")).toBe(1);
  });
});
