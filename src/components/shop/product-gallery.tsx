"use client";

import { cn } from "cn";
import { useState } from "react";
import { ProductPicture } from "@/components/shop/product-picture";
import tr from "@/messages/tr.json";

const t = tr.shop;

/** Büyük görsel ve küçük resimler. Küçük resim düğmedir, klavyeyle seçilir. */
export function ProductGallery({
  images,
  name,
}: {
  images: { id: string; key: string; alt: string }[];
  name: string;
}) {
  const [current, setCurrent] = useState(0);
  const shown = images[current];
  return (
    <section aria-label={t.gallery} className="grid w-full max-w-xl gap-3">
      <ProductPicture
        imageKey={shown?.key ?? null}
        alt={shown?.alt ?? name}
        sizes="(min-width: 1024px) 560px, 100vw"
        preload
      />
      {images.length > 1 && (
        <ul className="grid grid-cols-5 gap-2 sm:grid-cols-6">
          {images.map((image, index) => (
            <li key={image.id}>
              <button
                type="button"
                aria-label={t.showImage.replace("{n}", String(index + 1))}
                aria-pressed={index === current}
                onClick={() => setCurrent(index)}
                className={cn(
                  "block w-full rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  index === current && "ring-2 ring-primary",
                )}
              >
                <ProductPicture imageKey={image.key} sizes="96px" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
