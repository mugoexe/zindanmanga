# Faz 1: Temel altyapı (2-3 hafta)

**Hedef:** Güvenli bir iskelet: kayıt/giriş, tasarım sistemi, rol/yetki, güvenlik başlıkları.
**Önkoşul:** Faz 0 bitti.
**Tasarruf notu:** Her blok ayrı oturum. Blok bitince `/clear`.

## Blok A: Proje kurulumu
- [x] Next.js (App Router) + TypeScript strict + Tailwind + shadcn/ui
- [x] ESLint, Prettier, Vitest, Playwright iskeleti
- [x] `src/` klasör yapısını ARCHITECTURE.md bölüm 3’e göre aç
- [x] CLAUDE.md’deki “Komutlar” bölümünü gerçek komutlarla doldur

## Blok B: Tasarım sistemi
- [x] Renk ve tipografi tokenları (açık/koyu tema, referans: reference/evren-mvp.html)
- [x] Button, Input, Textarea, Select, Card, Modal, Toast, Chip, Skeleton
- [x] Layout: header, gezinme, footer, mobil menü
- [x] messages/tr.json ile metinleri tek yerde topla

## Blok C: Veritabanı
- [x] Prisma kurulumu, `User`, `Profile`, rol enum’u, Auth.js tabloları
- [x] İlk migrasyon ve `seed.ts` (admin + birkaç örnek kullanıcı)
- [x] `lib/db.ts` tekil istemci

## Blok D: Kimlik doğrulama
- [x] Kayıt, giriş, çıkış (e-posta + şifre, argon2)
- [x] E-posta doğrulama ve şifre sıfırlama (geliştirmede e-posta konsola yazılabilir)
- [x] Google ile giriş
- [x] Redis tabanlı rate limit (giriş ve kayıt)
- [x] Turnstile (bot koruması) kayıt formunda

## Blok E: Profil ve yetki
- [x] Profil sayfası ve hesap ayarları (ad, bio, avatar)
- [x] `requireUser`, `requireRole`, `requireOwner` yardımcıları
- [x] Ana sayfa ve gezinme iskeleti (içerik sonra)

## Blok F: Güvenlik iskeleti
- [x] Güvenlik header’ları ve CSP, SameSite çerez
- [x] Zod doğrulama kalıbı (API ve form için tek örnek, sonra çoğaltılır)
- [x] Sentry, 404/500 sayfaları, yapılandırılmış log
- [x] Hesap silme için uç nokta iskeleti (tam akış Faz 4’te)

## Kabul kriterleri
- [x] Kayıt, giriş, çıkış, profil akışı uçtan uca çalışıyor (1 Playwright testi)
- [x] Yetkisiz kullanıcı admin ve başkasının profil ayarına erişemiyor
- [x] ARCHITECTURE.md bölüm 8’deki ilk beş madde karşılandı (23.12.2026 doğrulandı: admin 2FA ve IP kısıtı `src/server/guards.ts` ve `tests/e2e/two-factor.spec.ts`, editör belgesi izin listesi `src/lib/chapter-document.ts`; ayrıntı docs/SECURITY.md)
- [x] Boş sayfalarda Lighthouse >= 90

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`.

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-1-temel/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```
