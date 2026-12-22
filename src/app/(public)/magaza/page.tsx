import { cn } from "cn";
import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard, ProductGrid } from "@/components/shop/product-card";
import { ButtonLink } from "@/components/ui/button-link";
import { ProductCategory } from "@/generated/prisma/enums";
import { CATEGORY_SLUGS, categoryOf } from "@/lib/shop";
import { catalogPath, catalogSchema } from "@/lib/validators/shop";
import tr from "@/messages/tr.json";
import { listCatalog } from "@/server/shop";

const t = tr.shop;

export const metadata: Metadata = {
  title: t.title,
  description: t.lead,
  alternates: { canonical: "/magaza" },
};
export const instant = false;

export default async function ShopPage({ searchParams }: PageProps<"/magaza">) {
  const { kategori, imlec } = catalogSchema.parse(await searchParams);
  const { items, next } = await listCatalog(
    kategori && categoryOf(kategori),
    imlec,
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight">{t.title}</h1>
      <p className="mt-3 max-w-prose text-lg text-muted-foreground">{t.lead}</p>
      <nav aria-label={t.categoryNav} className="mt-6 flex flex-wrap gap-2">
        {[undefined, ...Object.values(ProductCategory)].map((category) => {
          const slug = category && CATEGORY_SLUGS[category];
          return (
            <Link
              key={category ?? "hepsi"}
              href={catalogPath({ kategori: slug })}
              aria-current={slug === kategori ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-full border border-border px-4 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                slug === kategori &&
                  "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
              )}
            >
              {category ? t.categories[category] : t.all}
            </Link>
          );
        })}
      </nav>
      {items.length > 0 ? (
        <div className="mt-10">
          <ProductGrid>
            {items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </ProductGrid>
        </div>
      ) : (
        <p className="mt-12 text-xl font-semibold">
          {kategori ? t.empty : t.emptyAll}
        </p>
      )}
      {(imlec || next) && (
        <div className="mt-10 flex flex-wrap gap-2">
          {imlec && (
            <ButtonLink href={catalogPath({ kategori })} variant="outline">
              {t.first}
            </ButtonLink>
          )}
          {next && (
            <ButtonLink
              href={catalogPath({ kategori, imlec: next })}
              variant="outline"
            >
              {t.more}
            </ButtonLink>
          )}
        </div>
      )}
    </div>
  );
}
