# İlerleme (Claude her blok sonunda günceller, kısa tut)

Aktif faz: 1. Sıradaki blok: D (kimlik doğrulama)

## Biten bloklar
- Faz 0 Blok B: yerel repo, .gitignore, .env.example, ilk commit.
- Faz 0 Blok C: pnpm, docker-compose (PostgreSQL, Redis, SeaweedFS) çalışıyor, CI dosyası ve README hazır. CI GitHub’da yeşil.
- Faz 1 Blok A: Next.js 16, Tailwind 4, shadcn/ui, ESLint, Prettier, Vitest, Playwright, CI’da gerçek kontroller.
- Faz 1 Blok B: renk ve yazı tipi tokenları (açık/koyu), temel bileşenler, header, footer, mobil menü, “yakında” sayfaları, /bilesenler örnek sayfası (yalnızca geliştirmede).
- Faz 1 Blok C: Prisma 7, kullanıcı/profil/rol ve Auth.js tabloları, ilk migrasyon, örnek kullanıcılar, `src/lib/db.ts`, argon2 yardımcıları, veritabanı testleri (CI’da PostgreSQL ile).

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
- Tasarım: shvazar.com ile ortak dil (gece laciverti, mor-mavi vurgu, katmanlı kule). Arayüz yazı tipi Bricolage Grotesque, okuma yazı tipi Literata (`font-reading`). Tema ilk açılışta cihaz ayarını izler.
- Renk değişince tests/unit/theme-contrast.test.ts kontrastı denetler. Düğme görünümlü bağlantı için `ButtonLink` kullanılır.
- Prisma 7.10.1’e sabit: npm’de `prisma` paketinin “latest” etiketi 8’in aday sürümünü gösteriyor. İstemci src/generated/prisma içine üretilir, commit edilmez.
- Her kullanıcının tek rolü var. E-posta ve kullanıcı adı citext (harf büyüklüğü ayrılmaz). Kullanıcı adı 3-20 karakter, yalnızca İngilizce harf, rakam ve alt çizgi.
- Doğum tarihi tutulmaz, yalnızca 18 yaş onayının zamanı (`adultConfirmedAt`).
- Ad ve görsel Profile’da durur. Blok D’de Auth.js bağdaştırıcısının createUser’ı, Google’dan gelen ad ve görseli Profile’a yazacak şekilde uyarlanmalı.

## Açık sorunlar
- shvazar.com’da iletişim bilgisi yok, http’den https’e otomatik yönlendirme kapalı.
- Faz 0 Blok A (alan adı, marka sorgusu, politikalar) ve Blok D (wireframe) bekliyor.
