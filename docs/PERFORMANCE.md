# Performans

Hedefler docs/ARCHITECTURE.md bölüm 9'da: önbellekli sayfada TTFB < 200 ms, API p95 < 300 ms, 10 bin eşzamanlı okur.

## Yük testi (k6)

Betik: `tests/load/yuk.js`. Senaryolar ve sanal kullanıcı payları:

| Senaryo | Pay | İstekler |
|---|---|---|
| okuma | %70 | eser sayfası, bölüm sayfası, görüntülenme ucu |
| kesfet | %15 | keşfet, süzgeçli keşfet |
| arama | %10 | keşfet araması |
| odeme | %5 | sepet ve cüzdan (oturumlu) |

- Hedef sayfaları betik sitenin kendisinden bulur: keşfet sayfasındaki eser bağlantılarından, eser sayfalarındaki bölüm bağlantılarından. Veritabanına erişmez.
- Ödeme senaryosu yalnızca `SESSION_COOKIE` verilirse çalışır. Gerçek ödeme sağlayıcısına istek göndermez. Ödemenin eşzamanlılık güvenliği `tests/integration/payment-races.test.ts` içinde sahte sağlayıcıyla denetlenir.
- Eşikler: hata oranı < %1, önbellekli sayfalarda bekleme süresi p95 < 200 ms, her senaryoda süre p95 < 300 ms. Bir eşik aşılırsa k6 sıfırdan farklı bir kodla çıkar.

Çalıştırma (k6 kurulu olmalı):

```bash
pnpm build && pnpm start
```

```bash
VUS=50 DURATION=1m pnpm perf:load
```

- Geliştirme makinesindeki sonuç yalnızca bir duman testidir.
- 10 bin eşzamanlı okur hedefi canlıya benzer bir ortamda denenir. Yükü ayrı bir makine üretir (`BASE_URL=https://staging...`, `VUS=10000`). Canlı siteye yük testi yapılmaz.

## Lighthouse (mobil)

Ölçüm: Lighthouse 13.9.1, varsayılan mobil ayarlar (yavaş 4G ve işlemci yavaşlatma), üretim derlemesi, yük testi verisi (`tests/load/seed.mts`). Lighthouse projeye eklenmedi, `pnpm dlx` ile çalıştırılır:

```bash
pnpm tsx tests/load/seed.mts
PORTS=3200 pnpm tsx tests/load/serve.mts
CHROME_PATH=~/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome \
  pnpm dlx lighthouse@13.9.1 http://localhost:3200/kesfet --chrome-flags="--headless=new"
pnpm tsx tests/load/seed.mts --clean
```

### Ölçülen (23.12.2026)

| Sayfa | Performans | Erişilebilirlik | İyi uygulamalar | SEO | LCP | TBT | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | 100 | 100 | 100 | 100 | 0,9 sn | 0 ms | 0 |
| `/kesfet` | 100 | 100 | 100 | 100 | 0,9 sn | 10 ms | 0 |
| `/eser/[slug]` | 100 | 100 | 100 | 100 | 0,9 sn | 20 ms | 0 |
| `/oku/[slug]/[bölüm]` | 98 | 100 | 100 | 100 | 0,9 sn | 10 ms | 0,1 |

- Düzeltmeden önce keşfet ve eser sayfası 81-82'deydi (LCP 4,4 sn, her sayfada CLS 0,118). Neden çerez bildirimiydi: sunucuda gizli çizilip tarayıcıda sonradan beliriyor, sayfanın en büyük öğesi oluyor ve içeriği aşağı itiyordu. Artık sunucuda çiziliyor; kapatan kişide sayfa boyanmadan önce çalışan küçük bir betik onu gizliyor (`src/lib/cookie-notice.ts`).
- Okuma sayfasındaki 0,1 CLS, okuma yazı tipi (Literata) geç yüklenince metnin yeniden dizilmesinden. Yazı tipi her sayfada önceden yüklenmesin diye `preload: false`. Düzeltmek için yazı tipi yalnızca okuma ve stüdyo sayfalarında önceden yüklenmeli; eşik içinde olduğu için bırakıldı.
- Görsel bölüm (webtoon/manga) sayfası ölçülmedi: test verisinde görsel yok. Görseller CDN'den ve tembel yüklendiği için staging'de gerçek görsellerle ölçülmeli.

## Sorgu planları

`tests/integration/query-plans.test.ts` dosyası `pnpm test:db` içinde çalışır.

Testin yaptığı:
1. Her büyük tabloya 3000 ile 9000 satır yazar.
2. Sık kullanılan okuma yollarını gerçek sunucu fonksiyonlarıyla çağırır: keşfet, arama, eser, bölüm, yorumlar, puanlar, kütüphane, okumaya devam, bildirimler, yazar sayfası ve stüdyo listeleri.
3. Bu fonksiyonların gönderdiği SQL'i yakalar ve `EXPLAIN ANALYZE` ile ölçer.

Test şu durumlarda düşer:
- Sıralı tarama kapalıyken bile büyük bir tablo sıralı taranıyorsa (yani kullanılabilecek dizin yoksa).
- Bir düğüm tek sayfa için 2500'den fazla satır okuyorsa.

Ayrıca her yabancı anahtarın başında bir dizin olduğunu denetler.

Faz 9 Blok A bulguları ve düzeltmeleri:
- Prisma'nın ilişki `_count` alanı bütün `Chapter` tablosunu gruplayıp sayıyordu. Etkilenen yollar: eser sayfası, yazar sayfası, stüdyo eser listesi. Sayım artık yalnızca sayfadaki eserler için, `workId` dizini üzerinden yapılıyor (`src/server/chapter-counts.ts`). Yeni bir listede `_count` yerine bu yardımcı kullanılmalı. Yorumlarda bu sorun daha önce aynı yöntemle çözülmüştü.
- `Payout.reviewedById` alanında dizin yoktu. Eklendi.
- Trigram araması dizini kullanıyor. Testte toplu yazmadan sonra GIN dizininin bekleme listesi dolu kalıyordu ve planlayıcı dizini pahalı görüyordu; testte `VACUUM ANALYZE` bunu boşaltıyor. Canlıda bu işi autovacuum yapar. Yoğun içe aktarmadan sonra `VACUUM ANALYZE "WorkListing"` çalıştırmak yeterli.

## Önbellek stratejisi

| Katman | Ne | Süre |
|---|---|---|
| Next `use cache` | eser, bölüm listesi, bölüm metni, yazar sayfası, mağaza, ana sayfa rafları, duyuru, tanıtım | 60 sn bayat, 300 sn yenileme, 1 sa üst sınır. Yazınca etiketle hemen düşer. |
| `WorkListing` tablosu | keşfet ve arama için önceden hesaplanmış satırlar (popülerlik, puan, bölüm sayısı, arama metni) | worker yeniler |
| Redis | okuma ilerlemesi tamponu (toplu aktarılır), görüntülenme tekilliği, hız sınırı, içerik süzgeci | anahtara göre |
| CDN / nginx | kapaklar, sayfa görselleri, avatarlar, `_next/static` | 1 yıl, `immutable` (adres içerikten türetilir) |

Kararlar:
- **HTML CDN'de önbelleğe alınmaz.** Sayfalarda oturuma bağlı parçalar var (üst menü, kilit durumu, tanıtım kartı). Bu parçalar sunucuda Suspense ile ayrıldığı için önbellekli gövde yine hızlı gelir.
- **ARCHITECTURE.md'deki "popüler listeler Redis'te 5 dk" maddesi** `use cache` (300 sn) ve `WorkListing` tablosuyla karşılandı. Ayrı bir Redis rafına gerek yok.
- **Önbellek şu an süreç belleğinde, Next'in varsayılan önbellek işleyicisiyle tutuluyor.** Tek sunucuda yeterli. Birden fazla uygulama sunucusuna geçilirse her sunucu kendi önbelleğini tutar; isabet oranı düşer, etiketle düşürme de yalnızca yazılan sunucuda olur. O noktada ortak bir önbellek işleyicisi gerekir (örneğin Redis). Bu bir teknoloji kararı olduğu için ölçüm sonucuna göre sorulacak.

## Arama: Meilisearch gerekli mi?

Şimdilik hayır.
- Arama PostgreSQL `pg_trgm` ile çalışıyor: `WorkListing` üzerinde başlık, yazar ve metin için üç GIN dizini.
- Sonuç bulunamazsa yazım hatasına izin veren ikinci bir arama yapılıyor.
- Plan testi aramanın dizinden okuduğunu gösteriyor.

Geçiş ancak şu durumlardan birinde düşünülmeli:
- k6'da arama p95 değeri 300 ms'yi aşarsa;
- eser sayısı yüz bini geçerse;
- eş anlamlı sözcük, alana ağırlık verme ya da yüzeyli süzgeç (facet) ihtiyacı doğarsa.

Meilisearch yeni bir servis demek, bu yüzden teknoloji kararıdır ve geçişten önce sorulur.
