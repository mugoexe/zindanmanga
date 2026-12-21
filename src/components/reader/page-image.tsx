"use client";

import { decode } from "blurhash";
import { useEffect, useRef } from "react";
import type { PageSegments } from "@/lib/page-segments";

type Segment = PageSegments[number];

// Okuma sütunu en fazla 720 px; yüksek yoğunluklu ekran büyük sürümü seçer.
export const SIZES = "(min-width: 768px) 720px, 100vw";
const PLACEHOLDER_WIDTH = 32;

export const srcSet = (segment: Segment, format: "webp" | "avif") =>
  segment.variants
    .map((variant) => `${variant[format]} ${variant.width}w`)
    .join(", ");

/**
 * Bir sayfa parçası. Görsel gelene dek arkasında blurhash'ten çizilen bulanık
 * önizleme durur; ölçüler önceden bilindiği için sayfa kaymaz.
 */
export function PageImage({
  segment,
  alt,
  eager = false,
  priority = false,
  saver = false,
  onError,
}: {
  segment: Segment;
  alt: string;
  eager?: boolean;
  /** Sayfanın en üstündeki görsel: tarayıcı önce bunu indirir. */
  priority?: boolean;
  /** Veri tasarrufu: yalnızca en küçük sürüm. */
  saver?: boolean;
  onError?: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const placeholderHeight = Math.max(
    1,
    Math.round((PLACEHOLDER_WIDTH * segment.height) / segment.width),
  );

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    try {
      const pixels = decode(
        segment.blurhash,
        PLACEHOLDER_WIDTH,
        placeholderHeight,
      );
      const image = context.createImageData(
        PLACEHOLDER_WIDTH,
        placeholderHeight,
      );
      image.data.set(pixels);
      context.putImageData(image, 0, 0);
    } catch {
      // Bozuk önizleme görseli engellemesin.
    }
  }, [segment.blurhash, placeholderHeight]);

  const shown = saver
    ? { ...segment, variants: segment.variants.slice(0, 1) }
    : segment;
  const largest = shown.variants.at(-1);
  return (
    <div
      className="relative w-full"
      style={{ aspectRatio: `${segment.width} / ${segment.height}` }}
    >
      <canvas
        ref={canvas}
        aria-hidden
        width={PLACEHOLDER_WIDTH}
        height={placeholderHeight}
        className="absolute inset-0 size-full"
      />
      <picture>
        <source
          type="image/avif"
          srcSet={srcSet(shown, "avif")}
          sizes={SIZES}
        />
        <img
          src={largest?.webp}
          srcSet={srcSet(shown, "webp")}
          sizes={SIZES}
          width={segment.width}
          height={segment.height}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          onError={onError}
          decoding="async"
          draggable={false}
          className="relative block h-auto w-full"
        />
      </picture>
    </div>
  );
}
