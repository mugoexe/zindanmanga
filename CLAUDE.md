# Zindan: proje kuralları

## Proje
Novel, webtoon, manhua ve manga okuma + yazarlık stüdyosu + mağaza platformu. Türkçe öncelikli.
Mimari: docs/ARCHITECTURE.md (yalnızca gerekirse oku). Fazlar: phases/*/TODO.md. İlerleme: docs/PROGRESS.md.

## Çalışma kuralları (token dostu)
- Oturum başında yalnızca bu dosyayı ve docs/PROGRESS.md’yi oku. Başka dosyayı gerekmedikçe okuma.
- Bir seferde TODO.md içindeki tek bir bloğu yap, sonra dur ve 3-5 satır özet ver.
- Kod yazmadan önce 5-8 maddelik plan sun ve onay bekle.
- Dosyayı baştan yazma, hedefli ve küçük değişiklik yap.
- Test ve log çıktısında yalnızca hata satırlarını göster.
- Her blok sonunda: çalıştır veya test et, docs/PROGRESS.md’yi güncelle, commit mesajı öner.
- En fazla bir soru sor. Yoksa makul varsayım yap ve varsayımı açıkça yaz.
- Yıkıcı komutlardan önce (rm -rf, veritabanı sıfırlama, force push) bana sor.

## Teknoloji (değiştirmeden önce sor)
Next.js (App Router) + TypeScript (strict), Tailwind + shadcn/ui, PostgreSQL + Prisma, Redis + BullMQ,
Better Auth + argon2, Zod, Vitest + Playwright, R2/S3 uyumlu depolama, iyzico veya PayTR (ödeme).

## Kod kuralları
- TypeScript strict, `any` yok. Her girdi (API ve form) Zod ile doğrulanır.
- Ham SQL yok, Prisma kullan. Her yazma işleminde sahiplik ve yetki kontrolü yap (IDOR).
- Kullanıcı içeriği asla ham HTML basılmaz. Editör çıktısı sunucuda temizlenir.
- Sırlar yalnızca .env içinde. .env commit edilmez, .env.example güncel tutulur.
- Dosya adı kebab-case, bileşen PascalCase. Klasör yapısı docs/ARCHITECTURE.md’de.
- Arayüz metinleri messages/tr.json içinde, kodda sabit metin yok (ileride çoklu dil için).
- Erişilebilirlik: form etiketleri, klavye ile kullanım, yeterli kontrast.
- Performans: liste sorgularında cursor sayfalama, N+1 yok, görseller WebP/AVIF ve lazy-load.

## Kırmızı çizgiler
- Kart verisi sunucuya gelmez (barındırılan ödeme formu).
- Yalnızca özgün veya izinli içerik. Korsan ya da telifli içerik özelliği yazma.
- Reşit olmayanlara +18 içerik gösterme. Rapor ve kaldırma akışı zorunlu.
- Telifli karakter ürünü satan özellik yazma. Mağaza özgün eser ürünleri içindir.

## Komutlar
- `pnpm services:up` / `services:down`: PostgreSQL, Redis, depolama
- `pnpm dev`: geliştirme sunucusu (localhost:3000). `pnpm build`, `pnpm start`: üretim
- `pnpm worker:dev`: zamanlı yayın ve ilerleme aktarma süreci (canlıda `pnpm worker`)
- `pnpm lint`, `pnpm typecheck`, `pnpm format` (denetim: `format:check`)
- `pnpm test`: birim (tests/unit). `pnpm test:e2e`: Playwright (tests/e2e, derlemeyi de yapar)
- `pnpm demo:kur` (örnekleri baştan kurar), `pnpm demo` (localhost:3200, panel 3201): her özelliğin örneğiyle yerel gösterim, kendi veritabanında (docs/DEMO.md)
- Bileşen ekleme: `npx shadcn@latest add <ad>`
- `pnpm db:migrate` (şema değişince, `--name <ad>` ile), `db:seed` (örnek kullanıcılar), `db:studio`, canlıda `db:deploy`. Yeni migrasyonun klasör adı `prisma/migrations` içindeki en son addan sonra sıralanmalı (bazıları ileri tarihli); değilse `--create-only` ile oluşturup yeniden adlandır.
- `pnpm db:backup`, `db:restore-check`: yedek ve geri yükleme tatbikatı; `db:offsite`: sunucu dışı yedek; `db:sanitize`: staging için maskeli kopya (docs/OPERATIONS.md). `pnpm mail:preview`: e-posta önizlemesi. `pnpm legal:export`: hukukçu için yasal metinler (docs/LEGAL.md). `pnpm push:keys`: tarayıcı bildirimi için VAPID anahtarları. Canlı kurulum: `bash deploy/deploy.sh` (docs/DEPLOY.md), sonra dışarıdan `pnpm staging:check <adres>`
- `pnpm test:db`: veritabanı testleri (tests/integration, `TEST_DATABASE_URL` ve `TEST_REDIS_URL`, servisler açık olmalı)
- Next.js 16 API’leri eski sürümlerden farklı, emin değilsen node_modules/next/dist/docs içine bak.

## Compact talimatı
/compact yaparken şunları koru: aktif faz ve blok, biten ve kalan TODO maddeleri, açık hatalar, alınan kararlar.
