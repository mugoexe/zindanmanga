import Link from "next/link";
import { ProductCard, ProductGrid } from "@/components/shop/product-card";
import tr from "@/messages/tr.json";
import { listWorkProducts } from "@/server/shop";

/** Eser sayfasında: yazar onaylı ürünler. Yoksa hiçbir şey çizmez. */
export async function WorkProducts({ workId }: { workId: string }) {
  const products = await listWorkProducts(workId);
  if (products.length === 0) return null;
  return (
    <section aria-labelledby="eser-urunleri">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="eser-urunleri" className="text-2xl font-bold tracking-tight">
          {tr.shop.workProducts}
        </h2>
        <Link
          href="/magaza"
          className="rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {tr.shop.workProductsAll}
        </Link>
      </div>
      <div className="mt-6">
        <ProductGrid>
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </ProductGrid>
      </div>
    </section>
  );
}
