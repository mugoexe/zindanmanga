/** Sunucu işlemlerinin istemciye döndüğü sonuç. Metin değil, hata kodu taşır. */
export type ActionResult = {
  error: { status: number; code?: string } | null;
};

export const success: ActionResult = { error: null };

export function failure(status: number, code?: string): ActionResult {
  return { error: { status, code } };
}
