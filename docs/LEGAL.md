# Hukukçu paketi

Faz 4 kabul kriteri "Yasal sayfalar yayında ve hukukçu onaylı" için. Hukukçuya iki dosya gider:

1. Bu belge (metinlerin nerede gösterildiği, hangi onayın nasıl kaydedildiği, sorular).
2. Metinlerin tamamı: `pnpm legal:export > hukukcu-metinler.md`. Metinler `src/messages/tr.json` içinde durur, komut sitede görünen hâlini üretir. Metin değişince yeniden üret.

Hukukçunun düzeltmeleri `tr.json`'a işlenir. Onaydan sonra:

- Bütün yasal sayfaların altında aynı liste görünür, bu yüzden her metne diğerlerinden ulaşılır.

Her sayfadaki "taslaktır" notu (`legal.draft`) kaldırılır.
- Tarih (`legal.updated`) güncellenir.
- Kullanım şartları ya da içerik kuralları değiştiyse `SIGNUP_TERMS_VERSION` (`src/lib/legal-text.ts`), sözleşme metni değiştiyse `TERMS_VERSION` (`src/lib/orders.ts`) ve `WALLET_TERMS_VERSION` (`src/lib/tokens.ts`) yeni tarihe çekilir. Böylece hangi siparişin hangi metinle kabul edildiği ayırt edilir.

## Hizmet, kısaca

- Okurlar novel, webtoon, manhua ve manga okur, yorum ve puan bırakır. Okuma ücretsizdir; bazı bölümler jetonla açılan premium bölümdür.
- Yazarlar eser yayımlar. Okurdan bahşiş ve premium bölüm geliri alır, ödeme talebiyle çeker.
- Mağazada yalnızca özgün eserlere ait fiziksel ürünler satılır. Kargo, iyzico ile kartla ödeme.
- +18 eserler yalnızca giriş yapmış ve yaşını onaylamış okura açılır.
- Şikâyet, moderasyon kararı, itiraz ve telif bildirimi akışları vardır. Kararlar değiştirilemez kayıtla tutulur.

## Metinler ve gösterildikleri yer

| Metin | Adres | Gösterildiği yer |
| --- | --- | --- |
| Aydınlatma metni | `/yasal/aydinlatma` | Kayıt formu (bağlantı), site altbilgisi |
| Gizlilik politikası | `/yasal/gizlilik` | Site altbilgisi |
| Kullanım şartları | `/yasal/kullanim-sartlari` | Kayıt formu (bağlantı), site altbilgisi |
| İçerik kuralları | `/kurallar` | Kayıt formu (bağlantı), yorum ve şikâyet akışları |
| Çerez politikası | `/yasal/cerezler` | İlk ziyarette çerez bildirimi, altbilgi |
| Saklama ve imha politikası | `/yasal/saklama` | Yalnızca yasal sayfaların altındaki listede (altbilgide yok) |
| Ön bilgilendirme formu | `/yasal/on-bilgilendirme` | Ödeme sayfası, zorunlu onay kutusu |
| Mesafeli satış sözleşmesi | `/yasal/mesafeli-satis` | Ödeme sayfası, zorunlu onay kutusu |
| Cayma ve iade koşulları | `/yasal/iade-ve-cayma` | Ödeme sayfası, jeton satın alma, altbilgi |
| Telif bildirimi | `/telif` | Her eser sayfasında bağlantı (bölüm sayfasında yok) |

## Onaylar ve kayıtları

| Nerede | Biçim | Kaydedilen |
| --- | --- | --- |
| Kayıt (e-posta ya da Google) | Onay kutusu yok. Kayıt formunda gönder düğmesinin altında, giriş sayfasında Google düğmesinin altında "… kabul etmiş, … okumuş olursun" cümlesi | `termsAcceptedAt`, `termsVersion` (hesapta, `SIGNUP_TERMS_VERSION`). İstemci bu alanları yazamaz. |
| Sipariş | Zorunlu onay kutusu: ön bilgilendirme ve mesafeli satış | `termsAcceptedAt`, `termsVersion` (siparişte). Sipariş özeti, adres ve tutar siparişle saklanır. |
| Jeton satın alma | Zorunlu onay kutusu: anında teslim, cayma hakkı yok | `waiverAcceptedAt`, `termsVersion` (satın almada) |
| +18 eser | Doğum tarihi sorulur, bir kez | Yalnızca `adultConfirmedAt` (doğum tarihi saklanmaz). 18'den küçükse onay kaydedilmez, eser açılmaz. |
| Çerez | Bilgilendirme, onay istenmez (yalnızca zorunlu çerez) | Kapatıldığı bilgisi tarayıcıda |

Kişi verilerinin kopyasını Verilerim sayfasından indirir; buna onay kayıtları da dahildir (`src/server/data-export.ts`).

## Veri aktarımları (teknik gerçeklik)

| Alıcı | Ne gider | Nerede |
| --- | --- | --- |
| VPS sağlayıcısı | Bütün veritabanı ve sunucu yedekleri | Sağlayıcıya göre (proje sahibi netleştirecek) |
| Cloudflare | Bütün trafik (CDN, güvenlik duvarı), görseller (R2), şifreli sunucu dışı yedek (R2), Turnstile (kayıt) | Yurt dışı |
| iyzico | Ödeme: ad, e-posta, adres, tutar. Kart verisi yalnızca iyzico'da | Türkiye |
| E-posta gönderim sağlayıcısı | E-posta adresi ve e-posta içeriği | Sağlayıcıya göre |
| Sentry (açıksa) | Hata kayıtları; e-posta ve sırlar ayıklanır | Yurt dışı |
| Google (Google ile giriş) | Google'dan ad ve e-posta alınır | Yurt dışı |
| Tarayıcının bildirim servisi (Google FCM, Mozilla, Apple, Microsoft) | Yalnızca kişi açtıysa: şifreli bildirim (eser adı, bölüm numarası, bağlantı; +18 eserde eser adı yok) | Yurt dışı |
| Kargo firması | Ad, adres, telefon | Türkiye |
| Mali müşavir / e-fatura | Fatura bilgileri | Türkiye |

Staging ortamına yalnızca kişisel verisi maskelenmiş veritabanı kopyası gider (`docs/OPERATIONS.md`).

## Proje sahibinin dolduracağı yerler

- Veri sorumlusu ve satıcı: işletme unvanı, adres, telefon, e-posta, MERSİS ve vergi numarası (aydınlatma, ön bilgilendirme, mesafeli satış).
- Başvuru e-posta adresi (`legal.contact` ve ön bilgilendirme).
- Siparişin kargoya veriliş süresi, `[gün]` (ön bilgilendirme).
- Cayma halinde iade kargo ücretini kimin ödediği (iade ve cayma).
- VPS ve e-posta sağlayıcısının adı ve ülkesi (aktarım bölümü).

## Hukukçuya sorular

1. **Kayıt onayı:** kayıtta onay kutusu yok, yalnızca "hesap oluşturarak kabul etmiş olursun" cümlesi var. Bu yeterli mi? Aydınlatma metni ayrıca "okudum" kutusuyla mı alınmalı? Kabul edilen sürüm ve zaman hesapta saklanıyor; şartlar değişince mevcut kullanıcılardan yeniden onay alınmalı mı?
2. **Yurt dışına aktarım (KVKK m.9):** Cloudflare, Sentry ve Google yurt dışında. Standart sözleşme gerekiyor mu? Gerekiyorsa Kurul'a bildirimi yapılacak mı, yoksa başka bir dayanak mı uygun? Aydınlatma metnindeki ifade yeterli mi?
3. **VERBİS:** işletmenin kaydı gerekiyor mu?
4. **5651 sayılı Kanun:** Zindan yer sağlayıcı sayılır mı? Öyleyse trafik bilgisinin saklanma süresi ne olmalı? Saklama politikası şu an "sunucu ve hata kayıtları en fazla 90 gün" diyor. Uyar-kaldır akışı (şikâyet ve telif) bu yükümlülükleri karşılıyor mu?
5. **Yazar ilişkisi:** bahşiş ve premium bölüm geliri, ödeme talebiyle yazara ödeniyor. Ayrı bir yazar sözleşmesi gerekiyor mu? Kullanım şartlarında bu konuda madde yok. Vergi tarafında yazardan hangi bilgi istenmeli: gelir vergisi, stopaj, banka bilgisi? Şu an ödeme sistem dışında yapılıyor ve hesap bilgisi tutulmuyor.
6. **Jetonlar:** jetonlar paraya çevrilemez ve devredilemez. Hesap kapatılınca kalan jetonların geri ödenmemesi geçerli mi? Metinde "[hukukçu teyit edecek]" diye bekliyor. Jetonlar elektronik para veya ödeme hizmeti (6493) kapsamına girer mi?
7. **Premium bölüm:** jetonla açılan bölüm, anında teslim edilen dijital içerik olarak cayma istisnasına giriyor mu? Bu istisna jeton satın alırken bir kez alınan onayla mı yetinmeli, yoksa her bölüm açılışında ayrıca onay mı alınmalı?
8. **Mesafeli satış sözleşmesinin kalıcı veri saklayıcısıyla iletilmesi:** "Siparişin alındı" e-postası; sipariş özetini (ara toplam, kargo, indirim, toplam), teslimat adresini, onaylanan metin sürümünü ve onay zamanını, ardından ön bilgilendirme, mesafeli satış ve cayma koşullarının tam metnini düz yazı olarak taşır (`src/server/order-mail.ts`). Bu yeterli mi, yoksa PDF eki mi gerekir? E-posta ödeme alındıktan sonra gider; ödeme başarısız olursa gitmez.
9. **Ticari elektronik ileti (6563):** haftalık özet e-postası (takip edilen eserlerde yeni bölümler) bilgilendirme sayılır mı, yoksa ileti onayı mı gerekir? Varsayılan kapalı; kişi ayarlardan kendisi açıyor.
10. **Çerezler:** yalnızca zorunlu çerez kullanıldığı için onay istenmiyor, yalnızca bilgilendirme yapılıyor. Turnstile ve Sentry de bu kapsamda sayılır mı?
11. **Yaş doğrulaması ve alt yaş sınırı:** +18 için doğum tarihi beyanı alınıyor ve yalnızca sonuç saklanıyor. Bu yeterli mi? Kayıt için alt yaş sınırı şu an yok; 18 yaşından küçükler (veli onayı gerekir mi?) ve örneğin 13 yaşından küçükler için ne yapılmalı?
12. **İçerik lisansı:** kullanım şartlarındaki "yayımlamak, göstermek ve tanıtmak için ücretsiz kullanım izni" kapsamı yeterli mi? Örneğin sosyal medyada alıntıyla tanıtım bu izne giriyor mu? Eser silinince iznin sona ermesi yeterli mi?
13. **Moderasyon kayıtları:** kararlar, kişi bilgisi olmadan 10 yıl saklanıyor (TBK genel zamanaşımı). Bu süre ve gerekçe uygun mu?

## Sonraki adımlar

- [ ] Proje sahibi boşlukları doldurur.
- [ ] Paket hukukçuya gider (bu belge + `pnpm legal:export` çıktısı).
- [ ] Düzeltmeler `tr.json`'a işlenir; gerekiyorsa sürüm sabitleri güncellenir.
- [ ] "Taslak" notu kaldırılır; Faz 4'teki kriter işaretlenir.
