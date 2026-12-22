# Faz 7: Mağaza (4-6 hafta)

**Hedef:** Özgün eser ürünlerinin (figür, çıkartma, anahtarlık, poster vb.) satışı.
**Önkoşul:** Faz 6 bitti. İşletme/şahıs şirketi, vergi ve fatura konularını mali müşavirle netleştir.
**Kırmızı çizgi:** Telifli anime/manga/webtoon karakterlerinin izinsiz ürünü satılmaz. Ürün yalnızca platformdaki özgün eserler (yazarın yazılı onayıyla) veya kendi özgün tasarımların içindir.
**Önerilen başlangıç:** Kendi üretimin (3D baskı gibi) birkaç özgün ürünle küçük pilot, siparişleri başta elle yönetmek.

## Blok A: Veri modeli
- [x] Prisma: `Product`, `ProductVariant`, `ProductImage`, `Cart`, `CartItem`, `Order`, `OrderItem`, `Shipment`, `Coupon`, `Address`, `ProductReview`, `Wishlist`
- [x] Sipariş durumları: Beklemede, Ödendi, Hazırlanıyor, Kargolandı, Teslim edildi, İptal, İade

## Blok B: Katalog
- [x] Kategori listesi, ürün sayfası (galeri, varyant, stok, fiyat)
- [x] Eser sayfasında “bu eserin ürünleri”, ürün sayfasında eser bağlantısı
- [x] Admin: ürün ekle/düzenle, görsel yükleme, stok girişi

## Blok C: Sepet ve adres
- [x] Sepet (misafir için tarayıcı, girişli kullanıcı için DB), stok kontrolü
- [x] Adres defteri, kupon kodu
- [x] Kargo ücreti hesabı (basit kural)

## Blok D: Ödeme
- [x] Sağlayıcı seçimi (iyzico veya PayTR), önce sandbox/test anahtarlarıyla
- [x] Barındırılan ödeme formu, 3D Secure
- [x] Tutarı sunucuda yeniden hesapla (istemciye güvenme)
- [x] Webhook imza doğrulama ve tekrarlı istek (idempotency) koruması
- [x] Stok düşümü veritabanı transaction’ı ile (yarış durumu yok)

## Blok E: Sipariş yönetimi
- [x] Siparişlerim sayfası, durum takibi, kargo takip numarası
- [x] E-posta bildirimleri (sipariş alındı, kargolandı)
- [x] Admin: sipariş listesi, durum değiştirme, kargo bilgisi girme

## Blok F: İade, fatura, hukuk
- [x] İade/iptal talebi akışı
- [x] Fatura/e-arşiv akışı (başta manuel olabilir, entegratör kararı)
- [x] Mesafeli satış sözleşmesi ve ön bilgilendirme formu taslağı (**hukukçu onaylar**)
- [ ] İşletme ve vergi kaydı, ETBİS gibi yükümlülükleri mali müşavirle doğrula

## Blok G: Testler
- [x] Çifte ödeme, webhook tekrarı, stok yarışı, eksik/yanlış tutar testleri
- [ ] Gerçek ödeme küçük tutarla bir kez denenir (proje sahibi, docs/DEPLOY.md bölüm 8)

## Kabul kriterleri
- [ ] Test ortamında uçtan uca sipariş (sepet, ödeme, durum, e-posta) (sahte iyzico ile e2e geçti; iyzico sandbox turu proje sahibinde)
- [x] Yarış ve tekrar testleri geçti
- [x] Kart verisi hiçbir yerde sunucuya/loga düşmüyor
- [ ] Hukuki metinler onaylı

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-7-magaza/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`. **v1.5 hedefi.**
