// Görsel bölüm sayfalarının sınırları. Depolama ve bant genişliği maliyeti
// buradan yönetilir; değiştirince docs/DEPLOY.md'deki kota notunu da güncelle.

export const PAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PageType = (typeof PAGE_TYPES)[number];

const MB = 1024 * 1024;

export const PAGE_MAX_BYTES = 20 * MB;
export const CHAPTER_MAX_PAGES = 200;
export const CHAPTER_MAX_BYTES = 300 * MB;
export const AUTHOR_QUOTA_BYTES = 5 * 1024 * MB;
// Tek istekte istenebilecek yükleme adresi sayısı.
export const UPLOAD_BATCH_MAX = 50;
// Yükleme adresinin ömrü, saniye.
export const UPLOAD_URL_TTL = 10 * 60;
// Dosyası gelmeyen sayfa bu kadar sonra silinir, saniye. Adres ömründen uzun olmalı.
export const PENDING_PAGE_TTL = 60 * 60;
