# Güvenlik kontrol listesi

ARCHITECTURE.md bölüm 8'in madde madde karşılığı. Son denetim: 20.12.2026 (Faz 4 Blok F).
Durum: ✅ tamam, ⏳ sonraki fazda, 📝 bilinçli karar.

| Madde | Durum | Nerede |
| --- | --- | --- |
| SQL enjeksiyonu | ✅ | Uygulama kodunda yalnızca Prisma; ham SQL yok. Yedek betiklerindeki sayım sorgusu kullanıcı girdisi almaz. |
| XSS | ✅ | Bölüm metni izin listeli belge şemasıyla doğrulanır (`src/lib/chapter-document.ts`, `src/lib/validators/chapter.ts`), React ile çizilir, kodda `dangerouslySetInnerHTML` yok. CSP ve güvenlik başlıkları `src/lib/security/headers.ts` (frame-ancestors none, HSTS, X-Frame-Options DENY). |
| CSRF | ✅ | SameSite=Lax çerez; Better Auth köken denetimi; Server Actions köken denetimi; JSON uçlarında `origin === ORIGIN` (`src/server/api.ts`). |
| Rate limit | ✅ | `src/lib/security/rate-limit.ts` (Redis). Giriş 20/dk, kayıt 20/sa, şifre sıfırlama, 2FA 10/dk; yorum (dakika ve gün, yeni hesapta daha sıkı), beğeni, şikâyet, itiraz, takip, kütüphane, puan, görüntülenme, ilerleme, görsel, bölüm, eser, içe aktarma, dışa aktarma, hesap kapatma, telif (IP ve e-posta), metin araması 60/dk (bu blokta eklendi). Testler: `tests/integration/rate-limit.test.ts`, `tests/e2e/security.spec.ts`. |
| Yetki (IDOR) | ✅ | Her yazma işleminde sahiplik denetimi (sunucu katmanı `src/server/*`), ekip için `requireStaff` (`src/server/guards.ts`): rol, iki aşamalı giriş zorunlu, `STAFF_ALLOWED_IPS`. |
| Dosya yükleme | ✅ 📝 | Görseller boyut sınırıyla (5 MB, 50 MP) alınır ve sharp ile yeniden kodlanır; asıl dosya hiç saklanmaz (`src/lib/images.ts`). .docx yalnızca bellekte, zip bombası korumasıyla ayrıştırılır, saklanmaz. **Karar:** bu yüzden virüs taraması şimdilik gerekmez; kullanıcı dosyası olduğu gibi saklanıp başkalarına sunulmaya başlarsa (Faz 5-6, ör. 3D model dosyaları) ClamAV eklenecek. |
| Bot koruması | ✅ 📝 | Turnstile kayıtta (`src/lib/auth.ts`). **Karar:** yorumda yok. Yorum için doğrulanmış e-postalı hesap gerekir (kayıt zaten Turnstile'dan geçer), yeni hesaplarda daha sıkı sınır, bağlantı yasağı ve yasaklı ifade filtresi var. Kötüye kullanım görülürse yorum formuna da eklenir. |
| Şifre ve oturum | ✅ | argon2 (`src/lib/security/password.ts`); güvenli, httpOnly çerez; cihaz listesi ve oturum kapatma `/hesap/guvenlik`. |
| Ödeme | ⏳ | Faz 5 (mağaza). Barındırılan ödeme formu, webhook imzası, sunucuda tutar, idempotency anahtarı, stokta transaction o fazın kabul ölçütlerinde. |
| Sırlar | ✅ | Yalnızca `.env`; `.env` ve yedekler (`backups/`) git dışında. |
| Bağımlılık taraması | ✅ | Dependabot (`.github/dependabot.yml`: npm haftalık, Actions ve compose aylık). CI'da `pnpm audit --audit-level high`. Bulunan açık (effect, GHSA-7589-6fvf-x4pw) `pnpm-workspace.yaml` overrides ile kapatıldı. |
| Yedek ve geri yükleme | ✅ | `pnpm db:backup`, `pnpm db:restore-check`; ayrıntı ve tatbikat sonucu `docs/OPERATIONS.md`. |
| Denetim kaydı | ✅ | `src/lib/audit.ts`, değiştirilemez AuditLog (yönetim ve moderasyon kararları). |

## Yayından önce

- Ters vekil `x-forwarded-for` başlığını gerçek istemci IP'siyle ezmeli. IP bazlı sınırlar bu başlığın ilk değerine bakar (`src/lib/security/client-ip.ts`).
- Turnstile, Google ve SMTP için gerçek anahtarlar.
