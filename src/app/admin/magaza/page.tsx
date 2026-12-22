import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { SettingsSection } from "@/components/account/settings-section";
import { ProductForm } from "@/components/admin/shop-forms";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { Role } from "@/generated/prisma/enums";
import tr from "@/messages/tr.json";
import { requireStaff } from "@/server/guards";
import { listAdminProducts } from "@/server/shop-admin";

const t = tr.admin.shop;

export const metadata: Metadata = { title: tr.admin.tabs.shop };
export const instant = false;

const searchSchema = z.object({ imlec: z.uuid().optional().catch(undefined) });

export default async function AdminShopPage({
  searchParams,
}: PageProps<"/admin/magaza">) {
  await requireStaff("/admin/magaza", Role.SHOP_MANAGER);
  const { imlec } = searchSchema.parse(await searchParams);
  const { items, next } = await listAdminProducts(imlec);

  return (
    <>
      <SettingsSection title={t.title} lead={t.lead}>
        {items.length === 0 ? (
          <p className="text-muted-foreground">{t.empty}</p>
        ) : (
          <ul className="grid gap-3">
            {items.map((product) => (
              <li
                key={product.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border p-4"
              >
                <Link
                  href={`/admin/magaza/${product.id}`}
                  className="rounded-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {product.name}
                </Link>
                <Badge
                  variant={
                    product.status === "PUBLISHED" ? "default" : "secondary"
                  }
                >
                  {t.status[product.status]}
                </Badge>
                <span className="text-sm text-muted-foreground">
                  {tr.shop.categories[product.category]}
                  {" · "}
                  {product.work?.title ?? t.noWork}
                  {" · "}
                  {t.variantCount.replace(
                    "{count}",
                    String(product.variants.length),
                  )}
                  {" · "}
                  {t.stockTotal.replace(
                    "{count}",
                    String(
                      product.variants.reduce((sum, v) => sum + v.stock, 0),
                    ),
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {next && (
          <ButtonLink
            href={`/admin/magaza?imlec=${next}`}
            variant="outline"
            className="mt-6"
          >
            {t.more}
          </ButtonLink>
        )}
      </SettingsSection>
      <SettingsSection title={t.new}>
        <ProductForm />
      </SettingsSection>
    </>
  );
}
