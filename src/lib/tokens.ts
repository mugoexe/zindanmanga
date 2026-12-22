// Jeton paketleri. Fiyat ve miktar iş kararıdır; değiştirmek için yalnızca
// burası düzenlenir. Eski satın almalar kendi miktar ve fiyatını saklar.

export type TokenPack = {
  id: string;
  tokens: number;
  priceKurus: number;
};

export const TOKEN_PACKS: readonly TokenPack[] = [
  { id: "jeton-100", tokens: 100, priceKurus: 2990 },
  { id: "jeton-350", tokens: 350, priceKurus: 9490 },
  { id: "jeton-1200", tokens: 1200, priceKurus: 29990 },
];

export const findPack = (id: string): TokenPack | undefined =>
  TOKEN_PACKS.find((pack) => pack.id === id);

/** Dijital içerik ve cayma istisnası metninin sürümü (onayla birlikte saklanır). */
export const WALLET_TERMS_VERSION = "2026-12-23";

/** Ödenmemiş satın almanın ödeme sayfası bu kadar dakika açık kalır. */
export const PURCHASE_PENDING_MINUTES = 40;
