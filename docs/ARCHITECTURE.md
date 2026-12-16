# Mimari

## 1. Sistem şeması

```
Kullanıcı (web / PWA)
        │
        ▼
┌───────────────────────────────┐
│ Cloudflare: CDN, WAF, DDoS    │
└───────────────┬───────────────┘
                ▼
┌───────────────────────────────┐
│ Next.js (SSR/ISR) + API       │
│ Okuma · Stüdyo · Topluluk     │
│ Mağaza · Admin                │
└───┬──────────┬──────────┬─────┘
    ▼          ▼          ▼
PostgreSQL   Redis    Nesne depolama (R2/S3)
(Prisma)   (cache,    kapak, bölüm görselleri,
           oturum,    ürün fotoğrafları
           rate-limit,
           kuyruk)
               ▲
               │
   Worker (BullMQ): görsel işleme, virüs tarama,
   e-posta, bildirim, arama indeksi, sipariş işleri

Dış servisler: ödeme (iyzico/PayTR) · e-posta · kargo · Sentry · arama (Meilisearch)
```

## 2. Teknoloji

| Katman | Seçim |
|---|---|
| Ön yüz | Next.js (App Router), TypeScript strict, Tailwind, shadcn/ui, TanStack Query |
| Editör | TipTap |
| Arka yüz | Next.js route handler ve sunucu servisleri, ayrı worker süreci |
| Veritabanı | PostgreSQL + Prisma |
| Cache ve kuyruk | Redis + BullMQ |
| Depolama | Cloudflare R2 veya S3 uyumlu (yerelde SeaweedFS) |
| Kimlik | Better Auth + argon2 |
| Doğrulama | Zod |
| Ödeme | iyzico veya PayTR |
| Arama | PostgreSQL full-text + trigram, sonra gerekirse Meilisearch |
| İzleme | Sentry, uptime izleme |
| Test | Vitest (birim), Playwright (uçtan uca), k6 (yük) |
| Dağıtım | VPS + Docker Compose + Cloudflare, ayrı staging |
| CI/CD | GitHub Actions: lint, tip kontrolü, test, build, deploy |

## 3. Repo yapısı

```
zindanmanga/
├── src/
│   ├── app/
│   │   ├── (public)/        kesfet, eser/[slug], oku/[eser]/[bolum], yazar/[kullanici], magaza/...
│   │   ├── (auth)/          giris, kayit, sifre-sifirla
│   │   ├── studyo/          eserlerim, yeni-eser, eser/[id]/duzenle, bolum/...
│   │   ├── hesap/           profil, guvenlik, bildirimler, adresler, cuzdan
│   │   ├── admin/
│   │   └── api/
│   ├── components/          ui/, reader/, editor/, shop/
│   ├── lib/                 db.ts, auth.ts, redis.ts, storage.ts, validators/, security/
│   ├── server/              servis katmanı: works, chapters, comments, orders, ...
│   ├── workers/             image, email, notification, search, scheduler
│   └── messages/tr.json
├── prisma/                  schema.prisma, seed.ts
├── tests/                   unit/, e2e/
├── docs/  phases/  reference/
├── docker-compose.yml       postgres, redis, storage (seaweedfs)
└── .env.example
```

## 4. Site haritası

```
/ (ana sayfa: devam et, popüler, yeni, editör seçimi)
├─ /kesfet (tür, etiket, durum, yaş, sıralama)
│   ├─ /novel  /webtoon  /manhua  /manga
│   └─ /ara
├─ /eser/[slug]
│   └─ /oku/[eser]/[bolum]
├─ /yazar/[kullanici]
├─ /kutuphane
├─ /studyo
│   ├─ /eserlerim  /yeni-eser  /eser/[id]/duzenle
│   ├─ /bolum/yeni  /bolum/[id]/duzenle
│   └─ /istatistik  /gelir  /yorumlar  /ayarlar
├─ /magaza
│   ├─ /kategori/[slug]  /urun/[slug]
│   └─ /sepet  /odeme  /siparislerim  /istek-listesi
├─ /hesap
├─ /topluluk
├─ /yardim (SSS, kurallar, aydınlatma, gizlilik, çerez, kullanım şartları, telif bildirimi)
└─ /admin
```

## 5. Roller

| Rol | Yetki |
|---|---|
| Misafir | Gezme, yaş kapısı olmayan içeriği okuma |
| Okuyucu | Kütüphane, yorum, puan, takip, satın alma |
| Yazar/Çizer | Okuyucu + eser ve bölüm yönetimi, istatistik, yazar mağazası |
| Moderatör | Rapor kuyruğu, içerik gizleme, uyarı, susturma |
| Editör | Öne çıkarma, raf düzenleme, etiket ve tür yönetimi |
| Mağaza yöneticisi | Ürün, stok, sipariş, kupon |
| Admin | Her şey, rol atama, ayarlar, denetim logu, finans |

## 6. Veri modeli (özet)

```
User(id, email, username, name, image, role, adultConfirmedAt, status, createdAt, deletedAt)
Account(userId, providerId, accountId, password)   Session(userId, token, expiresAt, ipAddress, userAgent)
Profile(userId, bio, links)
Work(id, authorId, type[NOVEL|WEBTOON|MANHUA|MANGA], title, slug, synopsis, genreSlug,
     coverKey, ageRating, warnings[], status[DRAFT|PUBLISHED], language,
     originalConfirmedAt, publishedAt, deletedAt)
WorkCoAuthor(workId, userId, role)                           -- sonra
Genre(slug, name, order)   Tag(id, slug, name)   WorkTag(workId, tagId, position)
Chapter(id, workId, number, title, status[DRAFT|SCHEDULED|PUBLISHED],
        publishAt, publishedAt, wordCount, authorNote, deletedAt)  -- isLocked, price: Faz 8
ChapterText(chapterId, content, revision)                    -- novel
ChapterVersion(id, chapterId, content, wordCount, createdAt)
ChapterPage(id, chapterId, order, imageKey, width, height, blurhash)  -- görsel türler
Follow(userId, targetType, targetId)
LibraryItem(userId, workId, createdAt)
ReadingProgress(userId, workId, chapterId, position, updatedAt)
Comment(id, userId, targetType[WORK|CHAPTER|PRODUCT], targetId, parentId, body, isSpoiler, status)
Reaction(userId, targetType, targetId, kind)   Rating(userId, workId, score, review)
Report(id, reporterId, targetType, targetId, reason, status, handledBy)
ModerationAction(id, moderatorId, targetType, targetId, action, note)
CopyrightClaim(id, claimantInfo, targetRef, evidence, status)
Notification(id, userId, type, payload, readAt)
Wallet(userId, balance)   WalletTx(id, userId, type, amount, ref)
Tip(id, fromUserId, toAuthorId, amount, status)
Product(id, workId?, authorId?, name, slug, description, category, status)
ProductVariant(id, productId, sku, name, price, stock)
ProductImage / ProductReview / Wishlist
Cart(userId)   CartItem(cartId, variantId, qty)
Order(id, userId, status, subtotal, shipping, discount, total, paymentRef, addressSnapshot)
OrderItem(orderId, variantId, qty, unitPrice)   Shipment(orderId, carrier, trackingNo, status)
Coupon(code, type, value, limits)   Address(userId, ...)
AuditLog(id, actorId, action, entity, entityId, meta, ip, createdAt)
```

İndeks ve kurallar: (workId, number) tekil; (userId, workId) ilerleme için tekil; slug tekil; eser başlığı ve özeti üzerinde GIN full-text; listelerde cursor sayfalama; silme işlemleri yumuşak silme (deletedAt). Bu şema fazlara yayılır, her faz yalnızca kendi tablolarını ekler.

## 7. Görsel işleme hattı (Faz 5-6)

1. Yazar, önceden imzalı URL ile görseli doğrudan depoya yükler.
2. Worker: gerçek MIME ve boyut doğrulama, virüs tarama, EXIF temizleme.
3. WebP/AVIF dönüşümü, uzun şeritleri 1500-2000 px parçalara bölme, 2-3 genişlik varyantı, blur önizleme (blurhash).
4. Hash’li dosya adıyla CDN’de uzun süreli cache.
5. Okurken kısa ömürlü imzalı URL (hotlink ve toplu indirmeyi zorlaştırır). İlk 3 görsel önceden yüklenir, kalanı lazy.

ZIP içe aktarmada: dosya sayısı ve açılmış boyut limiti (zip bomb), yol geçişi (path traversal) kontrolü zorunlu.

## 8. Güvenlik kontrol listesi

- SQL enjeksiyonu: yalnızca Prisma ve parametrik sorgu.
- XSS: editör çıktısı sunucuda izin listesiyle temizlenir, ham HTML basılmaz. CSP ve güvenlik header’ları.
- CSRF: SameSite çerez + token.
- Rate limit: giriş, kayıt, yorum, yükleme, arama uçlarında IP ve hesap bazlı.
- Yetki: her işlemde sahiplik kontrolü (IDOR), admin için 2FA ve IP kısıtı.
- Dosya yükleme: gerçek MIME, boyut limiti, virüs tarama.
- Bot koruması: Cloudflare Turnstile (kayıt, yorum).
- Şifre: argon2. Oturum: güvenli çerez, cihaz listesi.
- Ödeme: kart verisi sunucuya gelmez, webhook imza doğrulama, tutar sunucuda hesaplanır, tekrarlı istek (idempotency) koruması, stokta yarış için veritabanı transaction’ı.
- Sırlar yalnızca ortam değişkenlerinde, bağımlılık taraması (Dependabot).
- Günlük DB yedeği ve düzenli geri yükleme testi.
- Denetim logu (AuditLog) hassas işlemler için.

## 9. Performans hedefleri ve cache

- LCP < 2,5 sn (mobil 4G), CLS < 0,1, Lighthouse >= 90.
- Cache’li sayfalarda TTFB < 200 ms, API p95 < 300 ms.
- Popüler listelerde cache isabeti > %85. Yük testi (k6) hedefi 10 bin eşzamanlı okuyucu.
- Eser sayfaları ISR (yayında yenile), popüler listeler Redis’te 5 dk, okuma ilerlemesi Redis’e yazılıp DB’ye toplu aktarılır, görseller CDN’de.

## 10. Ortam değişkenleri (.env.example anahtarları)

```
DATABASE_URL=
REDIS_URL=
AUTH_SECRET=
AUTH_URL=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
STORAGE_ENDPOINT=
STORAGE_BUCKET=
STORAGE_ACCESS_KEY=
STORAGE_SECRET_KEY=
STORAGE_PUBLIC_URL=
SIGNED_URL_SECRET=
EMAIL_SMTP_URL=
EMAIL_FROM=
SENTRY_DSN=
TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
PAYMENT_PROVIDER=
PAYMENT_API_KEY=
PAYMENT_SECRET_KEY=
PAYMENT_BASE_URL=
```
Gerçek değerler asla commit edilmez.

## 11. Yasal notlar (özet)

KVKK (aydınlatma, gizlilik, çerez, saklama/imha, silme hakkı, VERBİS eşiği kontrolü), telif ve yer sağlayıcı sorumluluğu (bildirim üzerine hızlı kaldırma), e-ticaret (mesafeli satış, cayma/iade, fatura, işletme kaydı), yaş politikası ve +18 kilidi. Yayına almadan önce hukukçu ve mali müşavir onayı gerekir.
