# İlerleme (Claude her blok sonunda günceller, kısa tut)

Aktif faz: 1. Sıradaki blok: B (tasarım sistemi)

## Biten bloklar
- Faz 0 Blok B: yerel repo, .gitignore, .env.example, ilk commit.
- Faz 0 Blok C: pnpm, docker-compose (PostgreSQL, Redis, SeaweedFS) çalışıyor, CI dosyası ve README hazır. CI GitHub’da yeşil.
- Faz 1 Blok A: Next.js 16, Tailwind 4, shadcn/ui, ESLint, Prettier, Vitest, Playwright, CI’da gerçek kontroller.

## Alınan kararlar
- Teknoloji: Next.js + TypeScript + PostgreSQL (Prisma) + Redis, VPS + Cloudflare.
- İçerik politikası: yalnızca özgün veya izinli eserler.
- Mağaza: ilk etapta kendi üretim, özgün ürünler. Lisanslı ürünler sonra.
- Yazar ödemesi başlangıçta manuel.
- Beta kapsamı: novel + yazarlık + topluluk + moderasyon (Faz 0-4).
- Proje adı: Zindan (alan adı ve marka sorgusu bekliyor).
- GitHub reposu mugoexe/zindanmanga herkese açık kalacak (kullanıcı kararı). Sır ve kişisel veri commit edilmez.
- Yerelde Podman + podman-compose. Depolama SeaweedFS, çünkü MinIO imajları artık çekilemiyor.
- pnpm 10 serisi: pnpm 12, Node 22.14 ile gelen Corepack’te açılmıyor.
- shadcn/ui, varsayılan Base UI temeliyle kuruldu (stil: base-nova).
- Next.js `cacheComponents` açık (şablon varsayılanı): isteğe özel veri okuyan kısımlar Suspense içinde olmalı.
- shvazar.com: şirket sitesi. zindan.shvazar.com: şimdilik “yakında” sayfası. İkisi de statik, cPanel paylaşımlı hosting’de yayında, kaynak sites/shvazar. Dosyalar elle yüklenir (public_html).
- Zindan uygulaması o hosting’e kurulmayacak, betaya yakın VPS alınıp zindan alt alan adı oraya yönlendirilecek.

## Açık sorunlar
- shvazar.com’da iletişim bilgisi yok, http’den https’e otomatik yönlendirme kapalı.
- Faz 0 Blok A (alan adı, marka sorgusu, politikalar) ve Blok D (wireframe) bekliyor.
