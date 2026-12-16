/** Bu oranın üstü "bitti" sayılır: kimse son satırın altına kadar kaydırmaz. */
export const FINISHED = 980;

export interface TextBox {
  /** Metnin başı ekranın üstüne geldiğindeki kaydırma. */
  start: number;
  /** Metnin sonu ekranın altına geldiğindeki kaydırma. */
  end: number;
}

/** Kaydırmayı binde orana çevirir. Yazı boyutu değişse de oran geçerli kalır. */
export function toPosition(scroll: number, { start, end }: TextBox): number {
  // Ekrana sığan metin, sonu göründüğünde okunmuş sayılır.
  if (end <= start) return scroll >= end ? 1000 : 0;
  const ratio = (scroll - start) / (end - start);
  return Math.round(Math.min(Math.max(ratio, 0), 1) * 1000);
}

export function toScroll(position: number, { start, end }: TextBox): number {
  return start + (position / 1000) * Math.max(end - start, 0);
}
