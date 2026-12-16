# Zindan

Novel, webtoon, manhua ve manga okuma platformu, yazarlık stüdyosu ve özgün ürün mağazası. Türkçe öncelikli.
Geliştirme faz faz ilerler: durum için `docs/PROGRESS.md`, işler için `phases/*/TODO.md`.

## Nasıl çalıştırılır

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

## Dal kuralı

`main` her zaman çalışır durumdadır. Her iş `feature/<kisa-ad>` dalında yapılır ve pull request ile birleştirilir.

## Claude Code ile çalışma

Kullanım rehberi: `docs/CLAUDE-CODE-REHBERI.md`.

## Paket haritası

```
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

## Altın kural

CLAUDE.md her oturumda otomatik yüklenir, o yüzden kısa. Diğer dosyaları (mimari, faz TODO’ları) yalnızca ihtiyaç olduğunda Claude’a okut. Her okunan dosya, o oturumdaki her sonraki istekte de bağlamın parçası olur ve limitten yer.
