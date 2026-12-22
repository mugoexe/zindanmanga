import { z } from "zod";
import { env } from "@/lib/env";
import { clientIp } from "@/lib/security/client-ip";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { confirmPayment } from "@/server/payments";

// iyzico ödeme sayfasından dönüş: tarayıcı buraya `token` gönderir (POST).
// Başka siteden gelen istek olduğu için oturum çerezi gelmez; sipariş yalnızca
// tahmin edilemeyen token ile bulunur, sonuç iyzico'ya sorulur.

const tokenSchema = z.string().min(1).max(100);

function redirectTo(path: string): Response {
  return Response.redirect(new URL(path, env.AUTH_URL), 303);
}

export async function POST(request: Request): Promise<Response> {
  const limit = await consumeRateLimit(`payment-return:${await clientIp()}`, {
    window: 60,
    max: 30,
  });
  if (!limit.allowed) return new Response(null, { status: 429 });

  const form = await request.formData().catch(() => null);
  const token = tokenSchema.safeParse(form?.get("token"));
  if (!token.success) return redirectTo("/sepet");
  const result = await confirmPayment(token.data);
  return redirectTo(
    result ? `/odeme/sonuc?siparis=${result.orderId}` : "/sepet",
  );
}
