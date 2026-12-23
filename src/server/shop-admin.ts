import { randomBytes } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { AgeRating, ProductStatus } from "@/generated/prisma/enums";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { PRODUCT_IMAGE_SIZE } from "@/lib/images";
import { PRODUCT_IMAGE_LIMIT } from "@/lib/shop";
import { slugify } from "@/lib/slug";
import type {
  NewVariantInput,
  ProductInput,
  VariantInput,
} from "@/lib/validators/shop";
import { discardImage, storeImage } from "@/server/images";
import { publicWorkFilter } from "@/server/public-works";
import { failure, success, type ActionResult } from "@/server/result";
import { expireShop } from "@/server/work-cache";

// Mağaza yönetimi. Çağıran sunucu işlemi rolü denetler (requireStaff ile
// SHOP_MANAGER ya da ADMIN); ürünler bir kişiye ait değil, mağazanındır.
// Kırmızı çizgi iki katmanda: burada anlaşılır hata, veritabanında kısıt.

const NOT_FOUND = failure(404, "NOT_FOUND");
const ADMIN_PAGE_SIZE = 50;

const isCode = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

const liveProduct = (id: string) => ({ id, deletedAt: null });

/** Ürün yalnızca okura açık ve 18 yaş altına uygun esere bağlanabilir. */
async function eligibleWork(slug: string) {
  return db.work.findFirst({
    where: { slug, ...publicWorkFilter, ageRating: { not: AgeRating.AGE_18 } },
    select: { id: true, authorId: true },
  });
}

async function availableSlug(name: string): Promise<string> {
  const base = slugify(name, 120) || "urun";
  const taken = await db.product.count({ where: { slug: base } });
  return taken ? `${base}-${randomBytes(3).toString("hex")}` : base;
}

export async function listAdminProducts(cursor?: string) {
  const rows = await db.product.findMany({
    where: { deletedAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: ADMIN_PAGE_SIZE + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      category: true,
      work: { select: { title: true } },
      variants: {
        where: { archivedAt: null },
        select: { stock: true },
      },
    },
  });
  const items = rows.slice(0, ADMIN_PAGE_SIZE);
  return {
    items,
    next: rows.length > ADMIN_PAGE_SIZE ? items.at(-1)?.id : undefined,
  };
}

export async function getAdminProduct(id: string) {
  return db.product.findFirst({
    where: liveProduct(id),
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      category: true,
      status: true,
      licensedAt: true,
      licenseReference: true,
      work: {
        select: {
          slug: true,
          title: true,
          author: { select: { name: true } },
        },
      },
      images: {
        orderBy: { position: "asc" },
        select: { id: true, key: true },
      },
      variants: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          sku: true,
          name: true,
          priceKurus: true,
          stock: true,
          weightGrams: true,
          archivedAt: true,
        },
      },
    },
  });
}

export async function createProduct(
  actorId: string,
  input: ProductInput,
): Promise<ActionResult & { id?: string }> {
  const work = input.work ? await eligibleWork(input.work) : null;
  if (input.work && !work) return failure(400, "WORK_NOT_ELIGIBLE");

  const data = {
    name: input.name,
    description: input.description,
    category: input.category,
    workId: work?.id ?? null,
  };
  let product;
  try {
    product = await db.product.create({
      data: { ...data, slug: await availableSlug(input.name) },
    });
  } catch (error) {
    // Adres aynı anda alındıysa bir kez daha.
    if (!isCode(error, "P2002")) throw error;
    product = await db.product.create({
      data: { ...data, slug: await availableSlug(`${input.name}-2`) },
    });
  }
  await recordAudit(actorId, "product.create", "PRODUCT", product.id);
  expireShop();
  return { ...success, id: product.id };
}

/** Adres (slug) değişmez: paylaşılan bağlantılar bozulmasın. */
export async function updateProduct(
  actorId: string,
  id: string,
  input: ProductInput,
): Promise<ActionResult> {
  const current = await db.product.findFirst({
    where: liveProduct(id),
    select: { status: true, work: { select: { slug: true } } },
  });
  if (!current) return NOT_FOUND;

  const workChanged = (current.work?.slug ?? "") !== input.work;
  let workId: string | null | undefined;
  if (workChanged) {
    if (current.status === ProductStatus.PUBLISHED) {
      return failure(409, "UNPUBLISH_FIRST");
    }
    const work = input.work ? await eligibleWork(input.work) : null;
    if (input.work && !work) return failure(400, "WORK_NOT_ELIGIBLE");
    workId = work?.id ?? null;
  }

  await db.product.update({
    where: { id },
    data: {
      name: input.name,
      description: input.description,
      category: input.category,
      // Başka esere geçen ürünün eski onayı geçmez.
      ...(workChanged && {
        workId,
        licensedById: null,
        licensedAt: null,
        licenseReference: null,
      }),
    },
  });
  await recordAudit(actorId, "product.update", "PRODUCT", id);
  expireShop();
  return success;
}

/**
 * Eserin yazarının yazılı onayını kaydeder. Onayı veren kişi her zaman eserin
 * yazarıdır; yönetici yalnızca belgenin nerede olduğunu yazar.
 */
export async function recordLicense(
  actorId: string,
  id: string,
  reference: string,
): Promise<ActionResult> {
  const product = await db.product.findFirst({
    where: liveProduct(id),
    select: { work: { select: { authorId: true } } },
  });
  if (!product) return NOT_FOUND;
  if (!product.work) return failure(400, "INVALID_INPUT");

  await db.product.update({
    where: { id },
    data: {
      licensedById: product.work.authorId,
      licensedAt: new Date(),
      licenseReference: reference,
    },
  });
  await recordAudit(actorId, "product.license", "PRODUCT", id, { reference });
  return success;
}

export async function clearLicense(
  actorId: string,
  id: string,
): Promise<ActionResult> {
  const { count } = await db.product.updateMany({
    where: { ...liveProduct(id), status: { not: ProductStatus.PUBLISHED } },
    data: { licensedById: null, licensedAt: null, licenseReference: null },
  });
  if (!count) {
    const exists = await db.product.count({ where: liveProduct(id) });
    return exists ? failure(409, "UNPUBLISH_FIRST") : NOT_FOUND;
  }
  await recordAudit(actorId, "product.license_clear", "PRODUCT", id);
  return success;
}

export async function setProductStatus(
  actorId: string,
  id: string,
  status: ProductStatus,
): Promise<ActionResult> {
  const product = await db.product.findFirst({
    where: liveProduct(id),
    select: {
      publishedAt: true,
      licensedAt: true,
      work: { select: { slug: true } },
      _count: { select: { variants: { where: { archivedAt: null } } } },
    },
  });
  if (!product) return NOT_FOUND;

  if (status === ProductStatus.PUBLISHED) {
    if (product._count.variants === 0) return failure(400, "NO_VARIANTS");
    if (product.work) {
      if (!product.licensedAt) return failure(400, "LICENSE_REQUIRED");
      if (!(await eligibleWork(product.work.slug))) {
        return failure(400, "WORK_NOT_ELIGIBLE");
      }
    }
  }
  await db.product.update({
    where: { id },
    data: {
      status,
      // İlk yayın tarihi kalır: sıralama yeniden yayımlamada değişmez.
      ...(status === ProductStatus.PUBLISHED &&
        !product.publishedAt && { publishedAt: new Date() }),
    },
  });
  await recordAudit(actorId, "product.status", "PRODUCT", id, { status });
  expireShop();
  return success;
}

export async function addVariant(
  actorId: string,
  productId: string,
  input: NewVariantInput,
): Promise<ActionResult> {
  const exists = await db.product.count({ where: liveProduct(productId) });
  if (!exists) return NOT_FOUND;
  try {
    await db.productVariant.create({
      data: {
        productId,
        sku: input.sku,
        name: input.name,
        priceKurus: input.price,
        stock: input.stock,
        weightGrams: input.weightGrams,
        position: await db.productVariant.count({ where: { productId } }),
      },
    });
  } catch (error) {
    if (isCode(error, "P2002")) return failure(409, "SKU_TAKEN");
    throw error;
  }
  await recordAudit(actorId, "product.variant_add", "PRODUCT", productId, {
    sku: input.sku,
  });
  expireShop();
  return success;
}

/** Fiyat değişikliği yalnızca yeni siparişleri etkiler: kalem fiyatı kopyalar. */
export async function updateVariant(
  actorId: string,
  variantId: string,
  input: VariantInput,
): Promise<ActionResult> {
  const { count } = await db.productVariant.updateMany({
    where: { id: variantId, product: { deletedAt: null } },
    data: {
      name: input.name,
      priceKurus: input.price,
      stock: input.stock,
      weightGrams: input.weightGrams,
    },
  });
  if (!count) return NOT_FOUND;
  await recordAudit(actorId, "product.variant_update", "VARIANT", variantId, {
    priceKurus: input.price,
    stock: input.stock,
  });
  expireShop();
  return success;
}

export async function setVariantArchived(
  actorId: string,
  variantId: string,
  archived: boolean,
): Promise<ActionResult> {
  const variant = await db.productVariant.findFirst({
    where: { id: variantId, product: { deletedAt: null } },
    select: {
      product: {
        select: {
          status: true,
          _count: { select: { variants: { where: { archivedAt: null } } } },
        },
      },
      archivedAt: true,
    },
  });
  if (!variant) return NOT_FOUND;
  const { product } = variant;
  if (
    archived &&
    !variant.archivedAt &&
    product.status === ProductStatus.PUBLISHED &&
    product._count.variants <= 1
  ) {
    return failure(409, "LAST_VARIANT");
  }
  await db.productVariant.update({
    where: { id: variantId },
    data: { archivedAt: archived ? new Date() : null },
  });
  await recordAudit(actorId, "product.variant_archive", "VARIANT", variantId, {
    archived,
  });
  expireShop();
  return success;
}

export async function addProductImage(
  actorId: string,
  productId: string,
  file: File,
): Promise<ActionResult> {
  const product = await db.product.findFirst({
    where: liveProduct(productId),
    select: { name: true, _count: { select: { images: true } } },
  });
  if (!product) return NOT_FOUND;
  if (product._count.images >= PRODUCT_IMAGE_LIMIT) {
    return failure(400, "TOO_MANY_IMAGES");
  }
  const { name, error } = await storeImage(
    "products",
    actorId,
    file,
    PRODUCT_IMAGE_SIZE,
  );
  if (!name) return { error };
  await db.productImage.create({
    data: {
      productId,
      key: name,
      ...PRODUCT_IMAGE_SIZE,
      alt: product.name.slice(0, 200),
      position: product._count.images,
    },
  });
  await recordAudit(actorId, "product.image_add", "PRODUCT", productId, {
    key: name,
  });
  expireShop();
  return success;
}

export async function removeProductImage(
  actorId: string,
  imageId: string,
): Promise<ActionResult> {
  const image = await db.productImage.findUnique({
    where: { id: imageId },
    select: { key: true, productId: true },
  });
  if (!image) return NOT_FOUND;
  await db.productImage.delete({ where: { id: imageId } });
  await discardImage("products", image.key);
  await recordAudit(
    actorId,
    "product.image_remove",
    "PRODUCT",
    image.productId,
  );
  expireShop();
  return success;
}
