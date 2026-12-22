import Link from "next/link";
import { ProductPicture } from "@/components/shop/product-picture";
import { formatKurus } from "@/lib/money";
import { priceSummary } from "@/lib/shop";
import tr from "@/messages/tr.json";
import type { ProductCard as Card } from "@/server/shop";

const t = tr.shop;

export function ProductGrid({ children }: { children: React.ReactNode }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-5 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]">
      {children}
    </ul>
  );
}

export function ProductCard({ product }: { product: Card }) {
  const price = priceSummary(product.variants);
  return (
    <li className="min-w-0">
      <Link
        href={`/magaza/${product.slug}`}
        className="group block rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ProductPicture
          imageKey={product.images[0]?.key ?? null}
          sizes="(min-width: 640px) 240px, 50vw"
        />
        <span className="mt-3 line-clamp-2 font-semibold wrap-break-word underline-offset-4 group-hover:underline">
          {product.name}
        </span>
      </Link>
      <p className="mt-1 text-sm text-muted-foreground">
        {tr.shop.categories[product.category]}
        {" · "}
        {product.workId ? t.licensed : t.original}
      </p>
      {price && (
        <p className="mt-1 font-medium">
          {price.isSoldOut ? (
            <span className="text-muted-foreground">{t.soldOut}</span>
          ) : price.isRange ? (
            t.from.replace("{price}", formatKurus(price.minKurus))
          ) : (
            formatKurus(price.minKurus)
          )}
        </p>
      )}
    </li>
  );
}
