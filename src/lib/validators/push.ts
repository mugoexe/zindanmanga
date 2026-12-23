import { z } from "@/lib/zod";

// Sunucu bu adrese istek atar: yalnızca bilinen tarayıcı bildirim servisleri
// kabul edilir, yoksa iç ağdaki bir adres verilerek sunucuya istek attırılabilir.
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;

const base64url = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^[A-Za-z0-9_-]+={0,2}$/);

export const pushEndpointSchema = z
  .url({ protocol: /^https$/ })
  .max(1000)
  .refine((value) => PUSH_HOSTS.test(new URL(value).hostname));

export const pushSubscriptionSchema = z.object({
  endpoint: pushEndpointSchema,
  keys: z.object({ p256dh: base64url(200), auth: base64url(100) }),
});

export type PushSubscriptionInput = z.output<typeof pushSubscriptionSchema>;
