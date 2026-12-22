import { z } from "zod";
import { Role } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { isStaff } from "@/server/guards";
import { readInvoice } from "@/server/invoices";

// Faturanın PDF'i: yalnızca siparişin sahibi ve mağaza yönetimi indirir.

const numberSchema = z.coerce.number().int().positive().max(2_147_483_647);

const notFound = () => new Response(null, { status: 404 });

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/fatura/[numara]">,
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  const number = numberSchema.safeParse((await params).numara);
  if (!number.success) return notFound();
  const order = await db.order.findUnique({
    where: { number: number.data },
    select: { id: true, userId: true },
  });
  // Başkasının faturası yok sayılır (IDOR).
  if (
    !order ||
    (order.userId !== user.id && !(await isStaff(user, Role.SHOP_MANAGER)))
  ) {
    return notFound();
  }
  const invoice = await readInvoice(order.id);
  if (!invoice) return notFound();
  return new Response(Buffer.from(invoice.data), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="zindan-fatura-${invoice.number}.pdf"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
