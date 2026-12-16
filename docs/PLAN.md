# Ürün planı (özet)

## Vizyon
Okurların novel, webtoon, manhua ve manga okuyabildiği, yazar ve çizerlerin kendi eserlerini yayınlayabildiği, topluluğun sevdiği eserlerin ürünlerini (figür, çıkartma, hediyelik) satın alabildiği tek platform.

Dört sütun: Okuma, Yazarlık Stüdyosu, Topluluk, Mağaza.

## İçerik türleri
| Tür | Okuma modu | Yükleme |
|---|---|---|
| Novel | Metin okuyucu (font, boyut, tema) | Editörde yazma, .docx/.txt içe aktarma |
| Webtoon | Dikey sonsuz kaydırma | Dikey görsel şeritler |
| Manhua | Dikey kaydırma, isteğe bağlı sayfa modu | Şeritler veya sayfalar |
| Manga | Sayfa çevirme, sağdan sola (RTL) | Sayfa görselleri veya ZIP |

## İçerik politikası
Yalnızca yazarın özgün eseri veya yayın izni olan içerik. Korsan scanlation yok. Yükleme sırasında özgünlük beyanı alınır, telif bildirimi ve hızlı kaldırma akışı bulunur.

## Roller
Misafir, Okuyucu, Yazar/Çizer, Moderatör, Editör, Mağaza yöneticisi, Admin. Ayrıntı: ARCHITECTURE.md.

## Fazlar
| Faz | Konu | Tahmini süre* | Çıktı |
|---|---|---|---|
| 0 | Hazırlık | 1 hf | Kararlar, repo, CI, wireframe |
| 1 | Temel altyapı | 2-3 hf | Auth, tasarım sistemi, güvenlik iskeleti |
| 2 | Novel çekirdeği | 4-6 hf | Yaz, yayınla, oku |
| 3 | Topluluk ve keşfet | 3-4 hf | Yorum, takip, bildirim, arama |
| 4 | Moderasyon ve yasal | 2-3 hf | **Beta lansmanı** |
| 5 | Webtoon ve manhua | 4-5 hf | Görsel hattı, dikey okuyucu |
| 6 | Manga | 2-3 hf | Sayfa okuyucu, ZIP içe aktarma |
| 7 | Mağaza | 4-6 hf | Katalog, sepet, ödeme, sipariş |
| 8 | Gelir modeli | 3-4 hf | Jeton, bahşiş, yazar kazancı |
| 9 | Performans, SEO, PWA | 2-3 hf | Yük testi, çevrimdışı okuma, SEO |

*2-3 kişilik, yarı zamanlı ekip için kaba tahmin. Tek kişi ve limitli bir Claude Code planıyla daha uzun sürebilir. İlk iki fazdan sonra gerçek hızını ölçüp güncelle.

Sürüm çizgisi: v0.5 beta = Faz 4 sonu, v1.0 = Faz 6, v1.5 = Faz 7, v2 = Faz 8-9.

## Varsayımlar (itiraz yoksa böyle ilerlenir)
- Web öncelikli (PWA), Türkçe öncelikli, çoklu dile hazır mimari.
- Mağaza ilk etapta kendi üretim özgün ürünlerle, lisanslı ürünler sonra.
- Yazara ödeme başlangıçta manuel, otomasyon hukuki yapı kurulunca.
- Yasal metinleri Claude taslak olarak yazar, yayına almadan önce hukukçu ve mali müşavir onaylar.
