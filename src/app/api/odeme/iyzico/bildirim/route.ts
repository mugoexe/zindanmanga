import { z } from "zod";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { verifyHex, webhookSignature } from "@/lib/payments/iyzico";
import { confirmPayment } from "@/server/payments";
import { confirmTokenPurchase } from "@/server/token-purchases";

// iyzico bildirimi (webhook). İmza (X-IYZ-SIGNATURE-V3) doğrulanır, ama gövde
// yine de sonuç sayılmaz: token ile sonuç iyzico'ya sorulur. Aynı bildirim
// birkaç kez gelebilir; sipariş durumu bir kez değişir.

const bodySchema = z.object({
  iyziEventType: z.string().max(50),
  iyziPaymentId: z.union([z.string().max(40), z.number()]),
  token: z.string().min(1).max(100),
  paymentConversationId: z.string().max(100),
  status: z.string().max(40),
});

export async function POST(request: Request): Promise<Response> {
  const secretKey = env.IYZICO_SECRET_KEY;
  if (!secretKey) return new Response(null, { status: 404 });

  const text = await request.text();
  if (text.length > 10_000) return new Response(null, { status: 413 });
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Aşağıda geçersiz sayılır.
  }
  const body = bodySchema.safeParse(json);
  if (!body.success) return new Response(null, { status: 400 });
  if (
    !verifyHex(
      webhookSignature(secretKey, body.data),
      request.headers.get("x-iyz-signature-v3"),
    )
  ) {
    log.warn("payment.webhook_bad_signature");
    return new Response(null, { status: 401 });
  }
  if (body.data.iyziEventType === "CHECKOUT_FORM_AUTH") {
    // Tek bildirim adresi: token siparişe ait değilse jeton satın almasıdır.
    if (!(await confirmPayment(body.data.token))) {
      await confirmTokenPurchase(body.data.token);
    }
  }
  return new Response(null, { status: 200 });
}
