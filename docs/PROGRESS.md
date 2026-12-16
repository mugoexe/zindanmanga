# İlerleme (Claude her blok sonunda günceller, kısa tut)

Aktif faz: 3. Sıradaki blok: A (yorumlar). Faz 2 bitti.

## Biten bloklar
- Faz 0 Blok B: yerel repo, .gitignore, .env.example, ilk commit.
- Faz 0 Blok C: pnpm, docker-compose (PostgreSQL, Redis, SeaweedFS) çalışıyor, CI dosyası ve README hazır. CI GitHub’da yeşil.
- Faz 1 Blok A: Next.js 16, Tailwind 4, shadcn/ui, ESLint, Prettier, Vitest, Playwright, CI’da gerçek kontroller.
- Faz 1 Blok B: renk ve yazı tipi tokenları (açık/koyu), temel bileşenler, header, footer, mobil menü, “yakında” sayfaları, /bilesenler örnek sayfası (yalnızca geliştirmede).
- Faz 1 Blok C: Prisma 7, kullanıcı/profil/rol ve Auth.js tabloları, ilk migrasyon, örnek kullanıcılar, `src/lib/db.ts`, argon2 yardımcıları, veritabanı testleri (CI’da PostgreSQL ile).
- Faz 1 Blok D: Better Auth ile kayıt, giriş, çıkış, e-posta doğrulama, şifre sıfırlama, Google (anahtar girilince görünür), Redis deneme sınırı, kayıtta Turnstile.
- Faz 1 Blok E: herkese açık profil (/yazar/<ad>), hesap ayarları, profil görseli, şifre değiştirme, açık cihazlar, yetki yardımcıları, /admin iskeleti, girişten sonra gelinen sayfaya dönüş.
- Faz 1 Blok F: güvenlik başlıkları ve CSP, JSON kayıt, Türkçe 404 ve hata sayfaları, Sentry (DSN girilince açılır), API kalıbı, hesap kapatma ucu. Lighthouse: ana sayfa, keşfet, giriş ve kayıtta 96-100.
- Faz 2 Blok A: eser, tür, etiket, bölüm, metin, sürüm, kütüphane ve okuma ilerlemesi tabloları, 14 tür, iki özgün örnek eser.
- Faz 2 Blok B: stüdyo (/studyo), eser açma, düzenleme, kapak, yumuşak silme. Yayımlama Blok C’de.
- Faz 2 Blok C: bölüm editörü, otomatik kayıt, sürüm geçmişi, .txt/.docx aktarma, yayımlama ve zamanlama, worker süreci.
- Faz 2 Blok D: eser sayfası (/eser/[slug]), bölüm listesi, yazar kutusu, paylaşım bilgileri, etiketli önbellek. /oku/[slug]/[bolum] şimdilik “yakında” sayfası.
- Faz 2 Blok E: novel okuyucu (/oku), görünüm ayarları, ilerleme çubuğu, kaldığın yerden devam, yaş kapısı.
- Faz 2 Blok F: kütüphane (/kutuphane), ekle/çıkar, bekleyen bölüm sayısı, misafir yerinin hesaba taşınması, ilerlemenin Redis üzerinden toplu aktarılması.
- Faz 2 Blok G: yazar sayfasında eserler, görüntülenme sayımı, stüdyo özeti, uçtan uca kabul senaryosu.

## Alınan kararlar
- Görüntülenme: aynı okur bölüm başına günde bir kez, yazarın kendisi sayılmaz. Okur izi yalnızca Redis’te, günlük özetle en fazla bir gün durur. Veritabanında yalnızca toplam var, sayıları yalnızca yazar görür.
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
- Auth.js yerine Better Auth (kullanıcı onayı): Auth.js bakım modunda ve şifreli girişte veritabanı oturumunu desteklemiyor. Yapılandırma src/lib/auth.ts, sunucuda kullanıcı `getCurrentUser()` (src/lib/session.ts).
- Görünen ad ve görsel User’da (`name`, `image`). `/update-user` ucu kapalı, değişiklik src/server/profile.ts üzerinden yapılır.
- Oturum yalnızca ACTIVE ve silinmemiş kullanıcıya açılır. Durum her istekte okunur, askıya alınan hesap hemen dışarıda kalır.
- E-postalar geliştirmede `pnpm dev` konsoluna yazılır. `NODE_ENV=production` iken (pnpm build dahil) EMAIL_SMTP_URL ve EMAIL_FROM zorunlu.
- Yetki: her korunan sayfanın ve sunucu işleminin ilk satırı `requireUser` / `requireRole` / `requireOwner` (src/server/guards.ts). Yalnızca layout’ta çağırmak yetmez. Kullanıcı kimliği istemciden alınmaz.
- Sunucu işlemi kalıbı: `actions.ts` yetki ve Zod denetimi yapar, iş src/server içindeki işlevde. Sonuç `ActionResult`, form tarafı `useForm` (src/components/forms).
- Kullanıcı adı bir kez seçilir. Bağlantılar yalnızca https, en fazla 5. Google’ın profil görseli alınmaz.
- Profil görselleri depoda kapalı durur, `/api/avatars/<uuid>.webp` üzerinden sunulur.
- `cacheComponents` yüzünden istek anındaki `notFound()` 200 durum koduyla, noindex etiketiyle döner.
- CSP (src/lib/security/headers.ts) `script-src 'unsafe-inline'` içerir: nonce, `cacheComponents` ile çalışmıyor. Bu yüzden ham HTML basmama kuralı esnetilemez. Yeni dış kaynak (CDN, ödeme formu) eklenince CSP de güncellenir.
- Sunucuda `console` yerine `log` (src/lib/log.ts). E-posta, sır ve sorgu değerlerini siler. Canlıda `console.warn/error` da buradan geçer.
- JSON API uçları `userRoute` (src/server/api.ts) ile yazılır, örnek: /api/account/delete. Formlar sunucu işlemi kullanır.
- Hesap kapatma yalnızca `deletedAt` yazar ve oturumları siler. Ekranı, bekleme süresi ve kalıcı silme Faz 4’te.
- `SENTRY_DSN` derleme sırasında da tanımlı olmalı (tarayıcı kodu ve CSP’ye yazılır).
- Eserin tek türü (`Genre`, migrasyonla gelir) ve sıralı en fazla 10 etiketi var (`WorkTag.position` 0-9). Etiket tekilliği slug ile, adres parçası `slugify` (src/lib/slug.ts) ile üretilir.
- Yayın kuralları veritabanında da denetlenir: özgünlük onayı olmadan eser, tarihi olmadan zamanlı bölüm olmaz. Bölüm numarası silinmemişler arasında tekildir (Prisma `partialIndexes` önizleme özelliği).
- Bölüm metni TipTap JSON olarak `ChapterText` içinde, listelerde okunmaz. `revision`, iki sekmeden yazmada çakışmayı yakalamak için.
- Okuma konumu bölümün binde kaçı olduğudur (0-1000). Eseri olan kullanıcı satırı silinemez, hesap silmede ne olacağı Faz 4’te.
- Kullanıcı adı olan herkes eser açabilir, ilk eserde okur rolü yazara yükselir. Eser işlemleri src/server/works.ts içinde, her sorguda sahiplik koşulu var.
- Taslağın adresi adıyla birlikte değişir, yayımlanınca sabitlenir. Cinsel içerik uyarısı olan eser 18 yaş ve üstü olmak zorunda.
- Görsel yükleme ortak: src/server/images.ts ve `ImageForm`. Kapak 800x1200 WebP, kapağı olmayana `WorkCover` adından kapak çizer.
- Tarayıcıya giden şemalar `z`’yi `@/lib/zod`’dan alır (CSP için `jitless`).
- Next.js önceki sayfayı gizli tutar: form alanı kimlikleri `useId` ile üretilir, başarılı “yeni kayıt” formu sıfırlanır.
- Bölüm metni TipTap JSON’dur, HTML hiç saklanmaz. İzin listesi src/lib/chapter-document.ts içinde, editördeki türlerle aynı tutulmalı. Gösterim `ChapterContent` ile.
- Otomatik kayıt PUT /api/chapters ile, `revision` uyuşmazsa 409 döner ve yazar hangi hâlin kalacağını seçer. Önceki metin en çok 10 dakikada bir sürüm olur, son 50’si kalır.
- Yayındaki bölümde kayıt okura hemen yansır. Yayında bölümü olan eser yayındadır, kalmayınca taslağa döner.
- Zamanlı yayının kaynağı veritabanı: worker 30 saniyede bir zamanı gelenleri yayımlar. Canlıda `pnpm worker` ayrı süreç olarak çalışmalı.
- Yayın saatleri her yerde Türkiye saatidir. Silinen bölümden sonrakilerin numarası kayar, bu yüzden kalıcı bağlantıda bölüm kimliği kullanılmalı.
- Okurun gördüğü eser verisi yalnızca src/server/public-works.ts üzerinden okunur (gizlilik koşulları orada) ve `use cache` ile önbellektedir. Eseri, bölümü veya yazarı değiştiren her yeni işlem src/server/work-cache.ts ile tazelemeli.
- Worker, yayından sonra POST /api/internal/works ile siteyi tazeletir (AUTH_SECRET’tan türetilen anahtar). Ulaşamazsa sayfa en geç 5 dakikada yenilenir. Önbellek süreç belleğinde: birden çok site süreci olursa ortak önbellek gerekir.
- Yaş kapısı: eser ve okuma sayfaları veriyi src/server/reading.ts içindeki openWork ile açar. Doğum tarihi saklanmaz, yalnızca sonuç (adultConfirmedAt veya adultRejectedAt) yazılır ve kullanıcı değiştiremez. Beyandır, kimlik doğrulaması değildir.
- Kalınan yer bölümün binde oranıdır. Üyede ReadingProgress (eser başına tek kayıt), misafirde localStorage, girişten sonra hesaba taşınır (yeni olan kalır). Görünüm ayarı /oku yoluna bağlı çerezdedir.
- İlerleme önce Redis'e yazılır (src/server/progress-buffer.ts), worker 30 saniyede bir aktarır. ReadingProgress okuyan her yeni kod önce flushProgress çağırmalı. Redis çökerse son saniyelerin ilerlemesi kaybolabilir, canlıda Redis kalıcılığı (AOF) açık olmalı.
- Kütüphane yalnızca sahibine görünür. Yayından kalkan eserin listede yalnızca adı kalır.
- Formlarda gönder düğmesi useForm’un `disabled` değerini kullanır: sayfanın kodu yüklenmeden gönderilen formu tarayıcı kendisi gönderip alanları (şifre dahil) adrese yazıyordu.
- revalidatePath("/", "layout") kullanılmaz, bütün eserlerin önbelleğini siler. Yalnızca kullanıcının ekranı için refresh().
- Bölüm adresi /oku/[eser adresi]/[bölüm kimliği].

## Açık sorunlar
- Kayıt formunda bot koruması kutusu (Cloudflare) yüklenemezse düğme açıklamasız bekliyor.
- Admin için 2FA ve IP kısıtı yok (Faz 4 Blok B). O zamana kadar /admin’e gerçek araç eklenmemeli.
- Sentry gerçek hesapla denenmedi, kaynak haritası yüklenmiyor (canlı hatalarda kod adları kısaltılmış görünür).
- Yayına çıkarken: ters vekil `x-forwarded-for` başlığını gerçek istemci IP’siyle ezmeli, yoksa IP bazlı deneme sınırı aşılabilir. Turnstile, Google ve SMTP için gerçek anahtarlar gerekir (şu an Cloudflare test anahtarları).
- Kayıt formunda kullanım koşulları ve KVKK aydınlatma bağlantısı yok, metinler hazır olunca eklenecek (yayından önce zorunlu).
- shvazar.com’da iletişim bilgisi yok, http’den https’e otomatik yönlendirme kapalı.
- Faz 0 Blok A (alan adı, marka sorgusu, politikalar) ve Blok D (wireframe) bekliyor.
