"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { toast } from "sonner";
import {
  addProductImageAction,
  addVariantAction,
  clearLicenseAction,
  createProductAction,
  recordLicenseAction,
  removeProductImageAction,
  setProductStatusAction,
  setVariantArchivedAction,
  updateProductAction,
  updateVariantAction,
} from "@/app/admin/magaza/actions";
import {
  FormError,
  FormField,
  SelectField,
  TextareaField,
} from "@/components/forms/form-field";
import { ImageForm } from "@/components/forms/image-form";
import { useAction } from "@/components/forms/use-action";
import { useForm } from "@/components/forms/use-form";
import { ProductPicture } from "@/components/shop/product-picture";
import { Button } from "@/components/ui/button";
import {
  ProductCategory,
  ProductStatus,
  type ProductStatus as Status,
} from "@/generated/prisma/enums";
import { kurusToInput } from "@/lib/money";
import { PRODUCT_IMAGE_LIMIT } from "@/lib/shop";
import {
  licenseSchema,
  newVariantSchema,
  productSchema,
  variantSchema,
} from "@/lib/validators/shop";
import tr from "@/messages/tr.json";
import { success } from "@/server/result";

const t = tr.admin.shop;

type ProductValues = {
  id: string;
  name: string;
  description: string;
  category: ProductCategory;
  workSlug: string;
};

/** Yeni ürün ya da var olanın bilgileri. Yeni ürün oluşunca sayfası açılır. */
export function ProductForm({ product }: { product?: ProductValues }) {
  const router = useRouter();
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    productSchema,
    (values) =>
      product
        ? updateProductAction(product.id, values)
        : createProductAction(values),
    (_values, result) => {
      if (product) {
        toast.success(t.saved);
        return;
      }
      toast.success(t.created);
      if ("id" in result && typeof result.id === "string") {
        router.push(`/admin/magaza/${result.id}`);
      }
    },
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-2xl gap-4">
      <FormField
        name="name"
        label={t.name}
        maxLength={120}
        defaultValue={product?.name}
        error={errors.name}
      />
      <TextareaField
        name="description"
        label={t.description}
        hint={t.descriptionHint}
        rows={6}
        maxLength={5000}
        defaultValue={product?.description}
        error={errors.description}
      />
      <SelectField
        name="category"
        label={t.category}
        defaultValue={product?.category ?? ProductCategory.OTHER}
        error={errors.category}
      >
        {Object.values(ProductCategory).map((category) => (
          <option key={category} value={category}>
            {tr.shop.categories[category]}
          </option>
        ))}
      </SelectField>
      <FormField
        name="work"
        label={t.work}
        hint={t.workHint}
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={product?.workSlug}
        error={errors.work}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : product ? t.save : t.create}
      </Button>
    </form>
  );
}

export function LicenseForm({ productId }: { productId: string }) {
  const l = t.license;
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    licenseSchema,
    (values) => recordLicenseAction(productId, values),
    () => toast.success(l.recorded),
  );
  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-2xl gap-4">
      <FormField
        name="reference"
        label={l.reference}
        hint={l.referenceHint}
        maxLength={500}
        error={errors.reference}
      />
      <FormError message={formError} />
      <Button type="submit" disabled={disabled} className="justify-self-start">
        {pending ? tr.auth.working : l.record}
      </Button>
    </form>
  );
}

export function ClearLicenseButton({ productId }: { productId: string }) {
  const { disabled, run } = useAction();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={() =>
        run(
          () => clearLicenseAction(productId),
          () => toast(t.license.cleared),
        )
      }
    >
      {t.license.clear}
    </Button>
  );
}

export function StatusButtons({
  productId,
  status,
}: {
  productId: string;
  status: Status;
}) {
  const { disabled, run } = useAction();
  const set = (next: Status) =>
    run(
      () => setProductStatusAction(productId, { status: next }),
      () => toast.success(t.statusSaved),
    );
  return (
    <div className="flex flex-wrap gap-2">
      {status === ProductStatus.PUBLISHED ? (
        <Button
          variant="outline"
          disabled={disabled}
          onClick={() => set(ProductStatus.DRAFT)}
        >
          {t.unpublish}
        </Button>
      ) : (
        <Button
          disabled={disabled}
          onClick={() => set(ProductStatus.PUBLISHED)}
        >
          {t.publish}
        </Button>
      )}
      {status !== ProductStatus.ARCHIVED && (
        <Button
          variant="ghost"
          disabled={disabled}
          onClick={() => set(ProductStatus.ARCHIVED)}
        >
          {t.archive}
        </Button>
      )}
    </div>
  );
}

function VariantFields({
  errors,
  values,
}: {
  errors: Record<string, string | undefined>;
  values?: {
    name: string;
    priceKurus: number;
    stock: number;
    weightGrams: number;
  };
}) {
  const v = t.variants;
  return (
    <>
      <FormField
        name="name"
        label={v.name}
        maxLength={80}
        defaultValue={values?.name}
        error={errors.name}
      />
      <FormField
        name="price"
        label={v.price}
        hint={v.priceHint}
        inputMode="decimal"
        defaultValue={values && kurusToInput(values.priceKurus)}
        error={errors.price}
      />
      <FormField
        name="stock"
        label={v.stock}
        inputMode="numeric"
        defaultValue={values?.stock ?? 0}
        error={errors.stock}
      />
      <FormField
        name="weightGrams"
        label={v.weight}
        inputMode="numeric"
        defaultValue={values?.weightGrams ?? 0}
        error={errors.weightGrams}
      />
    </>
  );
}

export function NewVariantForm({ productId }: { productId: string }) {
  const form = useRef<HTMLFormElement>(null);
  const v = t.variants;
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    newVariantSchema,
    (values) => addVariantAction(productId, values),
    () => {
      form.current?.reset();
      toast.success(v.added);
    },
  );
  return (
    <form
      ref={form}
      onSubmit={onSubmit}
      noValidate
      aria-label={v.add}
      className="grid gap-4 sm:grid-cols-2"
    >
      <FormField
        name="sku"
        label={v.sku}
        hint={v.skuHint}
        maxLength={40}
        autoCapitalize="characters"
        spellCheck={false}
        error={errors.sku}
      />
      <VariantFields errors={errors} />
      <div className="grid gap-3 sm:col-span-2">
        <FormError message={formError} />
        <Button
          type="submit"
          disabled={disabled}
          className="justify-self-start"
        >
          {pending ? tr.auth.working : v.add}
        </Button>
      </div>
    </form>
  );
}

export function VariantEditor({
  productId,
  variant,
}: {
  productId: string;
  variant: {
    id: string;
    sku: string;
    name: string;
    priceKurus: number;
    stock: number;
    weightGrams: number;
    archivedAt: Date | null;
  };
}) {
  const v = t.variants;
  const archive = useAction();
  const { errors, formError, pending, disabled, onSubmit } = useForm(
    variantSchema,
    (values) => updateVariantAction(productId, variant.id, values),
    () => toast.success(v.saved),
  );
  const isArchived = variant.archivedAt !== null;
  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label={variant.sku}
      className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-2"
    >
      <p className="font-mono font-semibold sm:col-span-2">
        {variant.sku}
        {isArchived && (
          <span className="ml-2 font-sans text-sm font-normal text-muted-foreground">
            {v.archived}
          </span>
        )}
      </p>
      <VariantFields errors={errors} values={variant} />
      <div className="grid gap-3 sm:col-span-2">
        <FormError message={formError} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={disabled}>
            {pending ? tr.auth.working : v.save}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={archive.disabled}
            onClick={() =>
              archive.run(
                () =>
                  setVariantArchivedAction(productId, variant.id, !isArchived),
                () => toast(isArchived ? v.saved : v.archived),
              )
            }
          >
            {isArchived ? v.restore : v.archive}
          </Button>
        </div>
      </div>
    </form>
  );
}

export function ProductImages({
  productId,
  images,
}: {
  productId: string;
  images: { id: string; key: string }[];
}) {
  const i = t.images;
  const { disabled, run } = useAction();
  return (
    <div className="grid gap-6">
      {images.length === 0 ? (
        <p className="text-muted-foreground">{i.empty}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-4">
          {images.map((image, index) => (
            <li key={image.id} className="grid gap-2">
              <ProductPicture imageKey={image.key} sizes="160px" />
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled}
                aria-label={i.remove.replace("{n}", String(index + 1))}
                onClick={() =>
                  run(
                    () => removeProductImageAction(productId, image.id),
                    () => toast(i.removed),
                  )
                }
              >
                {tr.image.remove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {images.length < PRODUCT_IMAGE_LIMIT && (
        <ImageForm
          preview={null}
          hasImage={false}
          upload={(data) => addProductImageAction(productId, data)}
          remove={() => Promise.resolve(success)}
          text={i}
        />
      )}
    </div>
  );
}
