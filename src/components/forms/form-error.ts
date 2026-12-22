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
  INVALID_PASSWORD: t.currentPassword,
  PASSWORD_NOT_SET: t.passwordNotSet,
  USERNAME_ALREADY_SET: t.usernameSet,
  INVALID_IMAGE: t.image,
  IMAGE_TOO_LARGE: t.imageSize,
  USERNAME_REQUIRED: t.usernameRequired,
  NOT_FOUND: t.notFound,
  CHAPTER_EMPTY: t.chapterEmpty,
  NO_PAGES: t.noPages,
  PAGES_NOT_READY: t.pagesNotReady,
  PAGES_CHANGED: t.pagesChanged,
  TOO_MANY_PAGES: t.tooManyPages,
  CHAPTER_TOO_LARGE: t.chapterTooLarge,
  QUOTA_EXCEEDED: t.quotaExceeded,
  ALREADY_PUBLISHED: t.alreadyPublished,
  NOT_SAVED: t.notSaved,
  INVALID_FILE: t.file,
  FILE_TOO_LARGE: t.fileSize,
  REVIEW_REPEATED: tr.rating.repeated,
  NOT_READ: tr.rating.notRead,
  MUTED: t.muted,
  CLAIM_NOT_FOUND: tr.copyright.notFound,
  BLOCKED_TERMS: t.blockedTerms,
  NEW_ACCOUNT_LINKS: t.newAccountLinks,
  LAST_ADMIN: t.lastAdmin,
  ALREADY_EXISTS: t.alreadyExists,
  TAG_SLUG_CHANGED: t.tagSlugChanged,
  INVALID_CODE: t.invalidCode,
  INVALID_BACKUP_CODE: t.invalidCode,
  OTP_HAS_EXPIRED: t.invalidCode,
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: t.tooManyCodes,
  FORBIDDEN: t.forbidden,
  SAME_MODERATOR: t.sameModerator,
  ALREADY_APPEALED: t.alreadyAppealed,
  COMMENT_REPEATED: tr.comments.repeated,
  WORK_NOT_ELIGIBLE: t.workNotEligible,
  LICENSE_REQUIRED: t.licenseRequired,
  NO_VARIANTS: t.noVariants,
  UNPUBLISH_FIRST: t.unpublishFirst,
  LAST_VARIANT: t.lastVariant,
  TOO_MANY_IMAGES: t.tooManyImages,
  SKU_TAKEN: t.skuTaken,
  OUT_OF_STOCK: t.outOfStock,
  CART_FULL: t.cartFull,
  ADDRESS_LIMIT: t.addressLimit,
  CART_CHANGED: t.cartChanged,
  COUPON_INVALID: t.couponInvalid,
  PRICE_CHANGED: t.priceChanged,
  PAYMENT_UNAVAILABLE: t.paymentUnavailable,
  STATUS_CHANGED: t.statusChanged,
  TRACKING_TAKEN: t.trackingTaken,
};

/** Sunucudan gelen İngilizce metin gösterilmez, yalnızca kodu çevrilir. */
export function formErrorMessage(error: {
  status: number;
  code?: string;
}): string {
  if (error.status === 429) return t.tooMany;
  return (error.code && messages[error.code]) || t.generic;
}
