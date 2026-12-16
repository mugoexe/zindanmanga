# İlerleme (Claude her blok sonunda günceller, kısa tut)

Aktif faz: 0 (kod blokları B ve C bitti). Sıradaki kod bloğu: Faz 1 Blok A

## Biten bloklar
- Faz 0 Blok B: yerel repo, .gitignore, .env.example, ilk commit.
- Faz 0 Blok C: pnpm, docker-compose (PostgreSQL, Redis, SeaweedFS) çalışıyor, CI dosyası ve README hazır. CI GitHub’da yeşil.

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

## Açık sorunlar
- Faz 0 Blok A (alan adı, marka sorgusu, politikalar) ve Blok D (wireframe) bekliyor.
