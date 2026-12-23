import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductGallery } from "@/components/shop/product-gallery";
import { VariantPicker } from "@/components/shop/variant-picker";
import { JsonLd } from "@/components/seo/json-ld";
import { Badge } from "@/components/ui/badge";
import { env } from "@/lib/env";
import { productJsonLd } from "@/lib/structured-data";
import { CATEGORY_SLUGS } from "@/lib/shop";
import tr from "@/messages/tr.json";
import { getPublicProduct } from "@/server/shop";

type Props = PageProps<"/magaza/[slug]">;

const t = tr.shop;

export const instant = false;

async function loadProduct({ params }: Pick<Props, "params">) {
  const { slug } = await params;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 140) notFound();
  return (await getPublicProduct(slug)) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const product = await loadProduct(props);
  const path = `/magaza/${product.slug}`;
  const description = product.description.replace(/\s+/g, " ").slice(0, 200);
  const image = product.images[0];
  return {
    title: product.name,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: tr.site.name,
      locale: "tr_TR",
      title: product.name,
      description,
      url: path,
      ...(image && {
        images: [
          {
            url: `/api/products/${image.key}`,
            type: "image/webp",
            width: 1200,
            height: 1200,
            alt: image.alt,
          },
        ],
      }),
    },
  };
}

export default async function ProductPage(props: Props) {
  const product = await loadProduct(props);
  const { work } = product;

  return (
    <article className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <JsonLd data={productJsonLd(env.AUTH_URL, product)} />
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,35rem)_1fr] lg:gap-14">
        <ProductGallery images={product.images} name={product.name} />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Link
              href={`/magaza?kategori=${CATEGORY_SLUGS[product.category]}`}
              className="rounded-sm text-muted-foreground underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {t.categories[product.category]}
            </Link>
            <Badge variant="secondary">{work ? t.licensed : t.original}</Badge>
          </p>
          <h1 className="mt-3 text-4xl leading-tight font-bold tracking-tight text-balance wrap-break-word">
            {product.name}
          </h1>
          {work && (
            <p className="mt-3 text-lg">
              <Link
                href={`/eser/${work.slug}`}
                className="rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {t.fromWork.replace("{title}", () => work.title)}
              </Link>
              <span className="text-muted-foreground">
                {", "}
                {t.workBy.replace("{author}", () => work.author.name)}
              </span>
            </p>
          )}
          <div className="mt-8">
            <VariantPicker variants={product.variants} />
          </div>
          <p className="mt-10 max-w-prose text-lg leading-relaxed wrap-break-word whitespace-pre-line">
            {product.description}
          </p>
        </div>
      </div>
    </article>
  );
}
