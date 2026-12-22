// iyzico'ya giden sepet kalemleri. Kalemlerin toplamı ödenecek tutara eşit
// olmalı ve her kalem sıfırdan büyük olmalı. İndirim ürün kalemlerine tutarları
// oranında dağıtılır (en büyük kalan yöntemi, kuruş kaybolmaz), kargo ayrı
// kalem olur.

export type BasketLine = {
  id: string;
  name: string;
  category: string;
  priceKurus: number;
};

export function basketLines(
  items: { id: string; name: string; category: string; totalKurus: number }[],
  shipping: { id: string; name: string; category: string; kurus: number },
  discountKurus: number,
): BasketLine[] {
  const subtotal = items.reduce((sum, item) => sum + item.totalKurus, 0);
  const discount = Math.min(Math.max(discountKurus, 0), subtotal);
  const shares = items.map((item, index) => {
    const exact = subtotal === 0 ? 0 : (discount * item.totalKurus) / subtotal;
    return { index, floor: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let left = discount - shares.reduce((sum, share) => sum + share.floor, 0);
  for (const share of [...shares].sort((a, b) => b.rest - a.rest)) {
    if (left <= 0) break;
    share.floor += 1;
    left -= 1;
  }
  const lines: BasketLine[] = items.map((item, index) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    priceKurus: item.totalKurus - shares[index]!.floor,
  }));
  if (shipping.kurus > 0) {
    lines.push({
      id: shipping.id,
      name: shipping.name,
      category: shipping.category,
      priceKurus: shipping.kurus,
    });
  }
  return lines.filter((line) => line.priceKurus > 0);
}
