import { db } from "@/lib/db";
import { ADDRESS_LIMIT, type AddressInput } from "@/lib/validators/address";
import { failure, success, type ActionResult } from "@/server/result";

// Adres defteri. Her sorgu kullanıcının kendi kaydıyla sınırlıdır: başkasının
// adresi "bulunamadı" döner (IDOR). Sipariş adresi kopyalar; burada yapılan
// değişiklik geçmiş siparişi etkilemez.

const NOT_FOUND = failure(404, "NOT_FOUND");

const fields = {
  id: true,
  label: true,
  fullName: true,
  phone: true,
  city: true,
  district: true,
  line: true,
  postalCode: true,
  isDefault: true,
} as const;

export function listAddresses(userId: string) {
  return db.address.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: fields,
  });
}

export type AddressView = Awaited<ReturnType<typeof listAddresses>>[number];

const data = (input: AddressInput) => ({
  label: input.label,
  fullName: input.fullName,
  phone: input.phone,
  city: input.city,
  district: input.district,
  line: input.line,
  postalCode: input.postalCode ?? null,
});

/** İlk adres kendiliğinden varsayılan olur. */
export async function createAddress(
  userId: string,
  input: AddressInput,
): Promise<ActionResult> {
  const count = await db.address.count({ where: { userId } });
  if (count >= ADDRESS_LIMIT) return failure(409, "ADDRESS_LIMIT");
  const isDefault = input.isDefault || count === 0;
  await db.$transaction([
    ...(isDefault
      ? [
          db.address.updateMany({
            where: { userId, isDefault: true },
            data: { isDefault: false },
          }),
        ]
      : []),
    db.address.create({ data: { userId, ...data(input), isDefault } }),
  ]);
  return success;
}

export async function updateAddress(
  userId: string,
  id: string,
  input: AddressInput,
): Promise<ActionResult> {
  const { count } = await db.address.updateMany({
    where: { id, userId },
    data: data(input),
  });
  if (!count) return NOT_FOUND;
  // Varsayılanlık yalnızca açılır; kapatmak için başkası varsayılan yapılır.
  if (input.isDefault) return setDefaultAddress(userId, id);
  return success;
}

export async function setDefaultAddress(
  userId: string,
  id: string,
): Promise<ActionResult> {
  const owned = await db.address.count({ where: { id, userId } });
  if (!owned) return NOT_FOUND;
  await db.$transaction([
    db.address.updateMany({
      where: { userId, isDefault: true, id: { not: id } },
      data: { isDefault: false },
    }),
    db.address.updateMany({ where: { id, userId }, data: { isDefault: true } }),
  ]);
  return success;
}

/** Varsayılan silinirse en eski kalan adres varsayılan olur. */
export async function deleteAddress(
  userId: string,
  id: string,
): Promise<ActionResult> {
  const address = await db.address.findFirst({
    where: { id, userId },
    select: { isDefault: true },
  });
  if (!address) return NOT_FOUND;
  await db.address.delete({ where: { id } });
  if (address.isDefault) {
    const next = await db.address.findFirst({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (next) await setDefaultAddress(userId, next.id);
  }
  return success;
}
