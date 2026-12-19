<div align="center">

# 📚 ZİNDAN
### Türkçe Öncelikli Webroman, Webtoon, Manhua & Manga Okuma Platformu, Yazarlık Stüdyosu ve Özgün Ürün Mağazası

[![CI](https://img.shields.io/github/actions/workflow/status/mugoexe/zindanmanga/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI%20Pipeline)](https://github.com/mugoexe/zindanmanga/actions/workflows/ci.yml)
[![Next.js](https://img.shields.io/badge/Next.js-16.5-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9_Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma_7-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Redis & BullMQ](https://img.shields.io/badge/Queue-Redis_%2B_BullMQ-DC382D?style=for-the-badge&logo=redis&logoColor=white)](https://redis.io/)
[![Storage](https://img.shields.io/badge/Storage-S3_%2F_SeaweedFS-10B981?style=for-the-badge)](./docs/ARCHITECTURE.md)

*Okuma deneyimi, TipTap tabanlı profesyonel yazarlık stüdyosu, asenkron görsel işleme hattı ve e-ticaret mağazasını tek bir modern mimaride birleştiren içerik ekosistemi.*

[**Mimari Doküman (`docs/ARCHITECTURE.md`)**](./docs/ARCHITECTURE.md) · [**Ürün Planı (`docs/PLAN.md`)**](./docs/PLAN.md) · [**İlerleme Durumu (`docs/PROGRESS.md`)**](./docs/PROGRESS.md)

</div>

---

## 🏗️ Sistem Mimarisi ve Öne Çıkan Modüller

```mermaid
flowchart LR
    U["Web / PWA İstemci"] --> N["Next.js 16 (App Router)\nOkuma • Yazar Stüdyosu\nTopluluk • Mağaza • Admin"]
    N --> PG["PostgreSQL + Prisma 7\nFull-Text GIN • Cursor Sayfalama"]
    N --> RD["Redis\nOturum • Rate-Limit • Cache"]
    N --> S3["S3 / SeaweedFS (R2)\nİmzalı URL Medya Depolama"]
    RD <--> W["BullMQ Worker Süreci\nWebP/AVIF Şerit Bölme • Blurhash\nEXIF Temizleme • E-Posta & Arama"]
```

- **Çok Formatlı Okuma & Yazar Stüdyosu:** Webroman (*TipTap zengin metin editörü + revizyon geçmişi*) ve görsel seriler (*Webtoon, Manhua, Manga*) için yüksek performanslı okuma arayüzü ve bölüm zamanlama altyapısı.
- **Asenkron Medya İşleme Hattı (`BullMQ` + `Sharp`):** Önceden imzalı yükleme, gerçek MIME doğrulaması, EXIF temizleme, WebP/AVIF dönüşümü, uzun şeritleri parçalama, `blurhash` önizleme ve kısa ömürlü imzalı okuma URL'leri.
- **7 Katmanlı Rol ve Güvenlik Mimarisi:** *Misafir, Okuyucu, Yazar/Çizer, Moderatör, Editör, Mağaza Yöneticisi, Admin* rolleri; `Better Auth` + `Argon2`, `Zod` şema doğrulama, Redis tabanlı rate-limit ve `AuditLog` denetim izi.
- **Test & Kalite Güvencesi:** `Vitest` birim ve veritabanı testleri, `Playwright` uçtan uca (E2E) testleri ve GitHub Actions otomatik CI iş akışı.

| Katman | Teknoloji Seçimi |
| :--- | :--- |
| **Ön Yüz & Editör** | Next.js 16 (React 19), TypeScript Strict, Tailwind CSS 4, shadcn/ui, TipTap 3 |
| **Veritabanı & Kuyruk** | PostgreSQL, Prisma 7, Redis (`ioredis`), BullMQ Arka Plan İşçileri |
| **Depolama & Güvenlik** | S3 Uyumlu Nesne Depolama (SeaweedFS / Cloudflare R2), Better Auth, Argon2, Sentry |
| **Test & Altyapı** | Vitest, Playwright, Podman / Docker Compose, GitHub Actions CI |

---

## 🚀 Nasıl çalıştırılır

Gerekenler: Node 22+, Corepack (pnpm için) ve Podman + podman-compose. Docker kullanıyorsan `podman-compose` yerine `docker compose` yaz.

```bash
corepack enable pnpm
pnpm install
cp .env.example .env        # sonra AUTH_SECRET satırını doldur: openssl rand -base64 48
pnpm services:up
pnpm db:deploy
pnpm db:seed
pnpm dev
```

Site: `http://localhost:3000`

| Servis | Adres |
|---|---|
| PostgreSQL | `localhost:5432` |
| Redis | `localhost:6379` |
| Dosya depolama (SeaweedFS, S3 uyumlu) | `localhost:9000` |

Yerel kullanıcı adı ve şifreler `.env` içindedir. Durum: `pnpm services:status`. Durdurma: `pnpm services:down` (veriler silinmez).

Uçtan uca testler için bir kez `pnpm exec playwright install chromium` çalıştır, sonra `pnpm test:e2e`. Tüm komutlar `CLAUDE.md` içindedir.

---

## 🌿 Dal kuralı

`main` her zaman çalışır durumdadır. Her iş `feature/<kisa-ad>` dalında yapılır ve pull request ile birleştirilir.

## 🤖 Claude Code ile çalışma

Kullanım rehberi: `docs/CLAUDE-CODE-REHBERI.md`.

## 📂 Paket haritası

```text
zindanmanga/
├── README.md                    bu dosya
├── CLAUDE.md                    Claude Code her oturum başında okur (kısa tutuldu)
├── docs/
│   ├── CLAUDE-CODE-REHBERI.md   sıfırdan kullanım, komutlar, token ve limit stratejisi
│   ├── PLAN.md                  ürün kapsamı, roller, faz tablosu, varsayımlar
│   ├── ARCHITECTURE.md          sistem şeması, teknoloji, klasör yapısı, veri modeli, güvenlik
│   └── PROGRESS.md              Claude’un her blok sonunda güncellediği kısa ilerleme notu
├── reference/
│   └── evren-mvp.html           çalışan prototip: tasarım ve akış referansı
└── phases/
    ├── phase-0-hazirlik/TODO.md
    ├── phase-1-temel/TODO.md
    ├── phase-2-novel-cekirdegi/TODO.md
    ├── phase-3-topluluk-kesfet/TODO.md
    ├── phase-4-moderasyon-yasal/TODO.md      (beta lansmanı burada)
    ├── phase-5-webtoon-manhua/TODO.md
    ├── phase-6-manga/TODO.md
    ├── phase-7-magaza/TODO.md
    ├── phase-8-gelir-modeli/TODO.md
    └── phase-9-performans-seo-pwa/TODO.md
```

## 💡 Altın kural

CLAUDE.md her oturumda otomatik yüklenir, o yüzden kısa. Diğer dosyaları (mimari, faz TODO’ları) yalnızca ihtiyaç olduğunda Claude’a okut. Her okunan dosya, o oturumdaki her sonraki istekte de bağlamın parçası olur ve limitten yer.
