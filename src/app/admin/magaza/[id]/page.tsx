import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import {
  ClearLicenseButton,
  LicenseForm,
  NewVariantForm,
  ProductForm,
  ProductImages,
  StatusButtons,
  VariantEditor,
} from "@/components/admin/shop-forms";
import { Badge } from "@/components/ui/badge";
import { Role } from "@/generated/prisma/enums";
import { formatDate } from "@/lib/format-date";
import tr from "@/messages/tr.json";
import { requireStaff } from "@/server/guards";
import { getAdminProduct } from "@/server/shop-admin";

const t = tr.admin.shop;

export const metadata: Metadata = { title: tr.admin.tabs.shop };
export const instant = false;

export default async function AdminProductPage({
  params,
}: PageProps<"/admin/magaza/[id]">) {
  const { id } = await params;
  await requireStaff(`/admin/magaza/${id}`, Role.SHOP_MANAGER);
  const parsed = z.uuid().safeParse(id);
  const product = parsed.success ? await getAdminProduct(parsed.data) : null;
  if (!product) notFound();
  const { work } = product;

  return (
    <>
      <p className="mt-8">
        <Link
          href="/admin/magaza"
          className="rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {t.back}
        </Link>
      </p>
      <SettingsSection title={product.name}>
        <div className="grid gap-4">
          <p className="flex flex-wrap items-center gap-3">
            <span className="font-medium">{t.statusLabel}</span>
            <Badge
              variant={product.status === "PUBLISHED" ? "default" : "secondary"}
            >
              {t.status[product.status]}
            </Badge>
            {product.status === "PUBLISHED" && (
              <Link
                href={`/magaza/${product.slug}`}
                className="rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {t.view}
              </Link>
            )}
          </p>
          <StatusButtons productId={product.id} status={product.status} />
        </div>
      </SettingsSection>
      {work && (
        <SettingsSection
          title={t.license.title}
          lead={t.license.lead
            .replace("{title}", () => work.title)
            .replace("{author}", () => work.author.name)}
        >
          {product.licensedAt ? (
            <div className="grid gap-3">
              <p>
                {t.license.given
                  .replace("{author}", () => work.author.name)
                  .replace("{date}", formatDate(product.licensedAt))}
              </p>
              <p className="text-sm wrap-anywhere text-muted-foreground">
                {product.licenseReference}
              </p>
              <div>
                <ClearLicenseButton productId={product.id} />
              </div>
            </div>
          ) : (
            <LicenseForm productId={product.id} />
          )}
        </SettingsSection>
      )}
      <SettingsSection title={t.variants.title}>
        <div className="grid gap-6">
          {product.variants.length === 0 ? (
            <p className="text-muted-foreground">{t.variants.empty}</p>
          ) : (
            product.variants.map((variant) => (
              <VariantEditor
                key={variant.id}
                productId={product.id}
                variant={variant}
              />
            ))
          )}
          <h3 className="mt-4 text-lg font-semibold">{t.variants.add}</h3>
          <NewVariantForm productId={product.id} />
        </div>
      </SettingsSection>
      <SettingsSection title={t.images.title}>
        <ProductImages productId={product.id} images={product.images} />
      </SettingsSection>
      <SettingsSection title={t.save}>
        <ProductForm
          product={{
            id: product.id,
            name: product.name,
            description: product.description,
            category: product.category,
            workSlug: work?.slug ?? "",
          }}
        />
      </SettingsSection>
    </>
  );
}
