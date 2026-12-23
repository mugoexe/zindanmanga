// web-push 4 tip tanımı taşımıyor; @types/web-push 3. sürüm içindir. Burada
// yalnızca kullandığımız kısım var.
declare module "web-push" {
  export interface PushSubscription {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }
  export interface RequestOptions {
    vapidDetails: { subject: string; publicKey: string; privateKey: string };
    TTL?: number;
    timeout?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
  }
  export function sendNotification(
    subscription: PushSubscription,
    payload: string,
    options: RequestOptions,
  ): Promise<{ statusCode: number }>;
  export function generateVAPIDKeys(): {
    publicKey: string;
    privateKey: string;
  };
  export class WebPushError extends Error {
    statusCode: number;
    endpoint: string;
  }
}
