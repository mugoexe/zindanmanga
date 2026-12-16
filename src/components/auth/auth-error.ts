import tr from "@/messages/tr.json";

const t = tr.auth.errors;

const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: t.credentials,
  EMAIL_NOT_VERIFIED: t.unverified,
  USERNAME_IS_ALREADY_TAKEN: t.usernameTaken,
  ACCOUNT_UNAVAILABLE: t.unavailable,
  VERIFICATION_FAILED: t.captcha,
  MISSING_RESPONSE: t.captcha,
  INVALID_TOKEN: tr.auth.resetPage.invalidText,
};

/** Sunucudan gelen İngilizce metin gösterilmez, yalnızca kodu çevrilir. */
export function authErrorMessage(error: {
  status: number;
  code?: string;
}): string {
  if (error.status === 429) return t.tooMany;
  return (error.code && messages[error.code]) || t.generic;
}
