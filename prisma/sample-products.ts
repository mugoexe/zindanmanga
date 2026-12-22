import type { Prisma } from "@/generated/prisma/client";

// Örnek mağaza ürünleri: platformun kendi tasarımları ve örnek eserin yazar
// onaylı posteri. Telifli karakter ürünü yok; esere bağlı ürün yazarın
// onayıyla yayımlanır (veritabanı kısıtı Product_licensed).

type SampleProduct = {
  slug: string;
  name: string;
  description: string;
  category: Prisma.ProductCreateInput["category"];
  // Esere bağlıysa örnek eserin adı; onay eserin yazarından gelir.
  workTitle?: string;
  published: boolean;
  variants: { sku: string; name: string; priceKurus: number; stock: number }[];
};

export const sampleProducts: SampleProduct[] = [
  {
    slug: "zindan-cikartma-seti",
    name: "Zindan Çıkartma Seti",
    description: "Platformun kendi tasarımı beş çıkartma. Mat, suya dayanıklı.",
    category: "STICKER",
    published: true,
    variants: [
      { sku: "ZN-CK-5", name: "5'li set", priceKurus: 4990, stock: 120 },
    ],
  },
  {
    slug: "zindan-bez-canta",
    name: "Zindan Bez Çanta",
    description: "Ham pamuk, tek renk baskı. Platformun kendi tasarımı.",
    category: "APPAREL",
    published: true,
    variants: [
      { sku: "ZN-BC-NAT", name: "Naturel", priceKurus: 14990, stock: 40 },
      { sku: "ZN-BC-SYH", name: "Siyah", priceKurus: 14990, stock: 0 },
    ],
  },
  {
    slug: "tuz-haritacisi-posteri",
    name: "Tuz Haritacısı Posteri",
    description: "Eserin kapak çizimi, yazarın onayıyla. Kalın kuşe kâğıt.",
    category: "POSTER",
    workTitle: "Tuz Haritacısı",
    published: true,
    variants: [
      { sku: "TH-PS-A3", name: "A3", priceKurus: 9990, stock: 25 },
      { sku: "TH-PS-A2", name: "A2", priceKurus: 16990, stock: 10 },
    ],
  },
  {
    // Onay beklenirken taslak: kural yayımlanmasına izin vermez.
    slug: "tuz-haritacisi-anahtarlik",
    name: "Tuz Haritacısı Anahtarlığı",
    description: "Pusula biçimli metal anahtarlık. Yazar onayı bekleniyor.",
    category: "KEYCHAIN",
    workTitle: "Tuz Haritacısı",
    published: false,
    variants: [{ sku: "TH-AN-1", name: "Tek", priceKurus: 7990, stock: 0 }],
  },
];
