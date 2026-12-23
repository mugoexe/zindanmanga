# Güvenlik kontrol listesi

ARCHITECTURE.md bölüm 8'in madde madde karşılığı. Son denetim: 23.12.2026 (Faz 4 kabul kriteri, işletim eklerinden sonra). Önceki: 23.12.2026 (Faz 9 Blok E), 20.12.2026 (Faz 4 Blok F).
Durum: ✅ tamam, ⏳ sonraki fazda, 📝 bilinçli karar.

| Madde | Durum | Nerede |
| --- | --- | --- |
| SQL enjeksiyonu | ✅ | Uygulama kodunda yalnızca Prisma; ham SQL yok. Yedek betiklerindeki sayım sorgusu kullanıcı girdisi almaz. |
| XSS | ✅ | Bölüm metni izin listeli belge şemasıyla doğrulanır (`src/lib/chapter-document.ts`, `src/lib/validators/chapter.ts`), React ile çizilir, kodda `dangerouslySetInnerHTML` yok. CSP ve güvenlik başlıkları `src/lib/security/headers.ts` (frame-ancestors none, HSTS, X-Frame-Options DENY). |
| CSRF | ✅ | SameSite=Lax çerez; Better Auth köken denetimi; Server Actions köken denetimi; JSON uçlarında `origin === ORIGIN` (`src/server/api.ts`). |
| Rate limit | ✅ | `src/lib/security/rate-limit.ts` (Redis). Giriş 20/dk, kayıt 20/sa, şifre sıfırlama, 2FA 10/dk; yorum (dakika ve gün, yeni hesapta daha sıkı), beğeni, şikâyet, itiraz, takip, kütüphane, puan, görüntülenme, ilerleme, görsel, bölüm, eser, içe aktarma, dışa aktarma, hesap kapatma, telif (IP ve e-posta), metin araması 60/dk (bu blokta eklendi). Testler: `tests/integration/rate-limit.test.ts`, `tests/e2e/security.spec.ts`. |
| Yetki (IDOR) | ✅ | Her yazma işleminde sahiplik denetimi (sunucu katmanı `src/server/*`), ekip için `requireStaff` (`src/server/guards.ts`): rol, iki aşamalı giriş zorunlu, `STAFF_ALLOWED_IPS`. Yetki haritası testi (`tests/unit/authorization-map.test.ts`): her sunucu işlemi bir yetki denetimiyle başlar, yönetim ve moderasyon işlemleri `requireStaff` ister, her API ucu `userRoute`/`publicRoute` ile sarılıdır ya da korumasıyla birlikte listededir. Yeni işlem denetimsiz eklenirse test kırılır. |
| Dosya yükleme | ✅ 📝 | Görseller boyut sınırıyla (5 MB, 50 MP) alınır ve sharp ile yeniden kodlanır; asıl dosya hiç saklanmaz (`src/lib/images.ts`). .docx yalnızca bellekte, zip bombası korumasıyla ayrıştırılır, saklanmaz. **Karar:** bu yüzden virüs taraması şimdilik gerekmez; kullanıcı dosyası olduğu gibi saklanıp başkalarına sunulmaya başlarsa (Faz 5-6, ör. 3D model dosyaları) ClamAV eklenecek. |
| Bot koruması | ✅ 📝 | Turnstile kayıtta (`src/lib/auth.ts`). **Karar:** yorumda yok. Yorum için doğrulanmış e-postalı hesap gerekir (kayıt zaten Turnstile'dan geçer), yeni hesaplarda daha sıkı sınır, bağlantı yasağı ve yasaklı ifade filtresi var. Kötüye kullanım görülürse yorum formuna da eklenir. |
| Şifre ve oturum | ✅ | argon2 (`src/lib/security/password.ts`); güvenli, httpOnly çerez; cihaz listesi ve oturum kapatma `/hesap/guvenlik`. |
| Ödeme | ✅ | Kart verisi sunucuya gelmez (iyzico barındırılan form). Dönüş ucu hız sınırlı; sonuç iyzico'dan sunucuda sorgulanır, yanıt imzası doğrulanır (`src/lib/payments/iyzico.ts`). Sipariş yalnızca sepet kimliği, konuşma kimliği ve ödenen kuruş siparişle tutarsa ödenmiş sayılır; tutmazsa iz bırakılır, iade elle yapılır (`src/server/orders.ts`). Bildirim ucu imzalı. Kurcalanmış yanıt testleri: `tests/integration/payment-races.test.ts`, `tests/integration/wallet.test.ts`. |
| Sırlar | ✅ | Yalnızca `.env`; `.env` ve yedekler (`backups/`) git dışında. Döndürme prosedürü `docs/OPERATIONS.md` ("Gizli anahtar döndürme"). Kullanılmayan `SIGNED_URL_SECRET` ve `PAYMENT_*` değişkenleri `.env.example`'dan çıkarıldı. |
| Bağımlılık taraması | ✅ | Dependabot (`.github/dependabot.yml`: npm haftalık, Actions ve compose aylık). CI'da `pnpm audit --audit-level high`. Bulunan açık (effect, GHSA-7589-6fvf-x4pw) `pnpm-workspace.yaml` overrides ile kapatıldı. |
| Yedek ve geri yükleme | ✅ | `pnpm db:backup`, `pnpm db:restore-check`; sunucu dışı kopya AES-256-GCM ile şifreli (`src/lib/backup-crypto.ts`, anahtar yalnızca `.env.production` ve parola yöneticisinde), yedek dosyaları 600 izinli. Yedek tazeliği saatlik, sunucu dışı yedekten geri yükleme tatbikatı aylık denetlenir, sorun alarm e-postası olur. Staging'e yalnızca kişisel verisi maskelenmiş kopya gider (`pnpm db:sanitize`; asıl veritabanında çalışmayı reddeder). Ayrıntı `docs/OPERATIONS.md`. |
| Denetim kaydı | ✅ | `src/lib/audit.ts`, değiştirilemez AuditLog (yönetim kararları); moderasyon kararları `ModerationAction`. Yönetim işlemlerinin çağırdığı her yazma fonksiyonunun kayıt bıraktığı testte denetlenir. Bu turda eksik iki kayıt eklendi: editör seçimi ekleme/çıkarma ve ürün görseli ekleme. |

## Sızma testi kontrol listesi

OWASP ASVS 4 ana başlıklarına göre. Her madde bir teste ya da koda bağlıdır; dış sızma testi yapılırsa bu liste başlangıç noktasıdır.

| Alan | Denetim | Durum | Kanıt |
| --- | --- | --- | --- |
| Kimlik doğrulama | Kaba kuvvet: giriş, kayıt, şifre sıfırlama, 2FA hız sınırı | ✅ | `tests/integration/rate-limit.test.ts`, `tests/e2e/security.spec.ts` |
| Kimlik doğrulama | Şifre argon2, en az uzunluk, sızmış şifre kontrolü yok | ✅ 📝 | `src/lib/security/password.ts`. Sızmış şifre listesi (HIBP) dış istek gerektirir; şimdilik yok. |
| Kimlik doğrulama | Ekip için iki aşamalı giriş zorunlu, IP izin listesi | ✅ | `src/server/guards.ts`, `tests/e2e/two-factor.spec.ts` |
| Oturum | httpOnly, Secure, SameSite=Lax çerez; cihaz listesi ve uzaktan kapatma | ✅ | `/hesap/guvenlik`, `tests/e2e/auth.spec.ts` |
| Oturum | Çıkışta çevrimdışı kayıtların silinmesi | ✅ | `src/components/layout/user-menu.tsx` |
| Erişim denetimi | Her işlem ve uçta yetki (yetki haritası) | ✅ | `tests/unit/authorization-map.test.ts` |
| Erişim denetimi | IDOR: başkasının eseri, bölümü, siparişi, faturası, puanı | ✅ | `tests/integration/*` sahiplik testleri, `api/fatura` sahip ya da ekip |
| Erişim denetimi | +18 içerik: yaş kapısı, site haritasında ve yapılandırılmış veride yok | ✅ | `tests/integration/sitemap.test.ts`, `tests/e2e/reader.spec.ts` |
| Girdi doğrulama | Her işlem ve uç Zod ile; gövde boyutu sınırı | ✅ | `src/server/api.ts` (`maxBytes`), `src/lib/validators/*` |
| XSS | Ham HTML yok; editör belgesi izin listesiyle doğrulanır; CSP | ✅ | `src/lib/chapter-document.ts`, `src/lib/security/headers.ts` |
| XSS | JSON-LD betiğinde `<` ve satır ayırıcı kaçışı | ✅ | `tests/unit/structured-data.test.ts` |
| CSRF | Köken denetimi (JSON uçları, Server Actions, Better Auth) | ✅ | `src/server/api.ts`, `tests/e2e/security.spec.ts` |
| SQL enjeksiyonu | Yalnızca Prisma | ✅ | Kodda `$queryRawUnsafe`/`$executeRawUnsafe` yok |
| SSRF | Sunucu kullanıcı adresine istek atmaz | ✅ | Dış istekler yalnızca sabit iyzico ve Cloudflare adreslerine |
| Dosya yükleme | Boyut ve piksel sınırı, yeniden kodlama, ClamAV (canlıda zorunlu) | ✅ | `src/lib/images.ts`, `src/server/page-processing.ts` |
| Dosya sunumu | Dosya adı kalıbı; depodaki başka dosyaya yol yok; `nosniff` | ✅ | `src/server/images.ts` |
| Ödeme | Barındırılan form, imza, tutar ve sepet eşleşmesi, yarış testleri | ✅ | `tests/integration/payment-races.test.ts` |
| İş mantığı | Jeton, premium, ödeme talebi: bakiye ve çifte harcama | ✅ | `tests/integration/wallet.test.ts`, `premium.test.ts`, `payouts.test.ts` |
| Hata ve günlük | Günlüğe sır ve e-posta yazılmaz; Sentry olayından kişisel veri çıkarılır; hata ayrıntısı üretimde gösterilmez (Next.js) | ✅ | `tests/unit/log-and-headers.test.ts` |
| Yapılandırma | Güvenlik başlıkları, HSTS, frame-ancestors none | ✅ | `src/lib/security/headers.ts` |
| Yapılandırma | Kaynak sunucuya yalnızca Cloudflare bağlanır: nginx istemci sertifikası ister (Authenticated Origin Pulls), gerçek IP `CF-Connecting-IP`'den alınır ve `X-Forwarded-For` ezilir | ✅ | `deploy/nginx.conf`; yerelde deneme sertifikasıyla sınandı (sertifikasız 400, sahte sertifika 400); canlıda `pnpm staging:check` (`ORIGIN_IP`) |
| Bağımlılıklar | Dependabot, CI'da `pnpm audit --audit-level high` | ✅ | `.github/dependabot.yml` |
| Sırlar | Depoda sır yok, döndürme prosedürü | ✅ | `docs/OPERATIONS.md` |

## Yayından önce

- Cloudflare'de Authenticated Origin Pulls açık ve `deploy/certs/origin-pull-ca.pem` sunucuda (`deploy.sh` yoksa durur). nginx `X-Forwarded-For`'u zaten ezer; IP bazlı sınırlar ve ekip IP izin listesi bu başlığa güvenir (`src/lib/security/client-ip.ts`), bu yüzden kaynak sunucuya Cloudflare dışından ulaşılamamalı.
- Güvenlik duvarı 80 ve 443'ü yalnızca Cloudflare IP aralıklarına açıyor.
- Turnstile, Google ve SMTP için gerçek anahtarlar.
