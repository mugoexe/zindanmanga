import { ProductCategory, ProductStatus } from "@/generated/prisma/enums";
import { parseTl } from "@/lib/money";
import { CATEGORY_SLUGS, workSlugFrom } from "@/lib/shop";
import { multiLine, singleLine } from "@/lib/validators/text";
import { z } from "@/lib/zod";
import tr from "@/messages/tr.json";

const t = tr.admin.shop.validation;

/** Mağaza adresindeki seçimler. Bozuk olan yok sayılır, sayfa yine açılır. */
export const catalogSchema = z.object({
  kategori: z.enum(Object.values(CATEGORY_SLUGS)).optional().catch(undefined),
  imlec: z.uuid().optional().catch(undefined),
});

export type CatalogQuery = z.output<typeof catalogSchema>;

export function catalogPath(query: Partial<CatalogQuery>): string {
  const params = new URLSearchParams();
  if (query.kategori) params.set("kategori", query.kategori);
  if (query.imlec) params.set("imlec", query.imlec);
  const search = params.toString();
  return search ? `/magaza?${search}` : "/magaza";
}

const workSlug = z
  .string()
  .max(300, t.work)
  .transform(workSlugFrom)
  .pipe(
    z.union([
      z.literal(""),
      z
        .string()
        .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, t.work)
        .max(140, t.work),
    ]),
  );

export const productSchema = z.object({
  name: singleLine(120, t.name),
  description: multiLine(5000, t.description).pipe(
    z.string().min(1, t.description),
  ),
  category: z.enum(ProductCategory, t.category),
  // Boşsa platformun kendi tasarımı.
  work: workSlug,
});

export type ProductInput = z.output<typeof productSchema>;

/** Sunucu, istemcinin doğruladığı değeri yeniden doğrular: iki biçim de geçer. */
const kurus = z.preprocess(
  (value) => (typeof value === "string" ? parseTl(value) : value),
  z.number(t.price).int(t.price).min(1, t.price).max(10_000_000, t.price),
);

const count = (message: string) =>
  z.coerce.number(message).int(message).min(0, message).max(100_000, message);

export const variantSchema = z.object({
  name: singleLine(80, t.variantName),
  price: kurus,
  stock: count(t.stock),
  weightGrams: count(t.weight),
});

export const newVariantSchema = variantSchema.extend({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .max(40, t.sku)
    .regex(/^[A-Z0-9]+(-[A-Z0-9]+)*$/, t.sku),
});

export type VariantInput = z.output<typeof variantSchema>;
export type NewVariantInput = z.output<typeof newVariantSchema>;

export const licenseSchema = z.object({
  reference: singleLine(500, t.license),
});

export const productStatusSchema = z.object({
  status: z.enum(ProductStatus, t.status),
});
