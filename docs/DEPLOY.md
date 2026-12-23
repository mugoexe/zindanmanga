# Kurulum: staging ve canlı

Mimari: Cloudflare → VPS üzerinde nginx → 2 Next.js işlemi (`app1`, `app2`) + worker → PostgreSQL ve Redis. Görseller Cloudflare R2'de.
Dosyalar: `Dockerfile`, `compose.prod.yml`, `deploy/nginx.conf`, `deploy/deploy.sh`, `.env.production.example`.

Staging ve canlı aynı dosyalarla kurulur. Ayrı sunucuda olurlar ya da aynı sunucuda ayrı klasörde (`HTTP_PORT` ve `HTTPS_PORT` farklı). Staging'in kendi veritabanı, R2 kovası ve anahtarları olur.

Hesap açmak, ödeme yapmak ve anahtar girmek proje sahibinin işidir. Bu belge adımları anlatır.

## Sıra: önce staging, sonra canlı

Proje sahibinin yapacakları, sırayla. Her adımın ayrıntısı ilgili bölümde.

1. **Sunucu** (§1): VPS kiralanır, SSH anahtarı eklenir, Docker kurulur. Staging aynı sunucuda ayrı klasörde de durabilir.
2. **Alan adı** (§2): shvazar.com Cloudflare'e taşınır; `staging.zindan` A kaydı, SSL Full (strict), origin sertifikası, Authenticated Origin Pulls, güvenlik duvarı.
3. **Staging hizmetleri** (§3), canlıdan ayrı:
   - R2'de `zindan-staging` kovası, yalnızca ona yetkili anahtar ve CORS kuralı (aşağıda).
   - Turnstile'da `staging.zindan.shvazar.com` için site anahtarı.
   - Google OAuth istemcisine staging yönlendirme adresi.
   - E-posta servisi, gönderen alan adının SPF/DKIM/DMARC kayıtları.
   - iyzico yalnızca sandbox anahtarıyla; staging'de gerçek ödeme yapılmaz.
   - `OPS_ALERT_EMAIL`: alarmların gideceği adres.
   - Yedek kovası (`zindan-yedek`, kilit kuralı) ve `BACKUP_ENCRYPTION_KEY`; anahtarın kopyası parola yöneticisine.
4. **Kurulum** (§4): `.env.production` doldurulur, `chmod 600`, `bash deploy/deploy.sh`. `AUTH_URL` `https://staging.` ile başladığında site arama motorlarına kendiliğinden kapanır.
5. **Otomatik kontrol** (§7): kendi bilgisayarından (sunucudan değil) `pnpm staging:check https://staging.zindan.shvazar.com`. `ORIGIN_IP` ile doğrudan bağlantının kapalı olduğu da denenir.
6. **Elle kontrol** (§7): kayıt ve e-posta, Google girişi, kapak ve görsel bölüm yükleme, iki aşamalı yönetici girişi, yedek ve geri yükleme, k6 testi.
7. **Dış uptime denetimi**: `https://staging.zindan.shvazar.com/api/health` (ör. UptimeRobot, 1-5 dk), yanıtta `"ok":true` aranır.
8. Staging bir hafta sorunsuz çalışınca aynı adımlar canlı için tekrarlanır (canlı kovası, anahtarlar, `zindan` A kaydı).

## 1. Sunucu

- Başlangıç için 4 vCPU, 8 GB RAM, 80 GB SSD, Ubuntu 24.04 LTS. Türkiye'ye yakın bir veri merkezi seçilir (ör. Frankfurt veya İstanbul).
- Ölçüme göre 2 uygulama işlemi ~12.800 eşzamanlı okuru taşır (docs/OPERATIONS.md). Daha fazlası için `compose.prod.yml`'e `app3`, `app4` ve `deploy/nginx.conf`'a aynı satırlar eklenir. Bir işlem ~300 MB bellek ve bir çekirdek kullanır.
- Kurulum: Docker Engine ve compose eklentisi, `git`, `ufw`.
- SSH yalnızca anahtarla açılır, parolayla giriş kapatılır. `root` ile giriş kapatılır.

## 2. Alan adı ve Cloudflare

1. shvazar.com Cloudflare'e eklenir ve ad sunucuları alan adı firmasında Cloudflare'inkilerle değiştirilir. Bu yapılmazsa `zindan` alt alan adı Cloudflare'den geçmez.
2. DNS kayıtları (turuncu bulut açık, yani proxy'li):
   - `zindan` → A → VPS IP'si.
   - `staging.zindan` → A → staging sunucusunun IP'si.
   - Görseller için ayrı alan adı gerekmez: kapaklar (`/api/covers/...`) ve sayfa görselleri (`/api/pages/...`) uygulamanın kendi adresinden verilir, Cloudflare bunları aynı alan adında önbelleğe alır. R2 kovası herkese açık yapılmaz.
3. SSL/TLS ayarları:
   - Şifreleme modu **Full (strict)**.
   - Always Use HTTPS açık. HSTS uygulama zaten gönderiyor.
4. Origin sertifikası:
   - SSL/TLS, Origin Server, Create Certificate (15 yıl) ile oluşturulur.
   - Sunucuda `deploy/certs/origin.pem` ve `deploy/certs/origin.key` olarak kaydedilir. Bu klasör git dışındadır.
5. Authenticated Origin Pulls: SSL/TLS, Origin Server bölümünden açılır. Cloudflare'in istemci sertifikasını doğrulayan kök sertifika (Cloudflare belgelerindeki "Authenticated Origin Pulls" sayfasında, `authenticated_origin_pull_ca.pem`) sunucuda `deploy/certs/origin-pull-ca.pem` olarak kaydedilir. nginx bu sertifikayla imzalanmamış her bağlantıyı reddeder (`ssl_verify_client on`), `deploy.sh` dosya yoksa durur. Önce Cloudflare'de açılmalı, sonra nginx yeniden başlatılmalı; ters sırada site birkaç dakika 400 döner.
6. Güvenlik duvarı: sunucu 80 ve 443'ü yalnızca Cloudflare IP aralıklarına açar. Aralıklar https://www.cloudflare.com/ips/ adresindedir; `ufw` kuralları ile eklenir. 22 yalnızca yönetici IP'sine açılır.

7. Hotlink koruması: Security (Scrape Shield) bölümünden "Hotlink Protection" açılır. Uygulama başka siteden gömülen sayfa görselini zaten reddeder, ama CDN'de önbellekteki kopya kaynağa sormadan verilir; bu ayar onu da kapatır.

Neden önemli: nginx istemci IP'sini `CF-Connecting-IP` başlığından alır. Sunucuya Cloudflare'i atlayarak doğrudan bağlanılabilirse bu başlık taklit edilir ve IP bazlı sınırlar aşılır.

## 3. Hizmet anahtarları

`.env.production.example` kopyalanır: `cp .env.production.example .env.production`. Değerler yalnızca sunucuda doldurulur.

| Anahtar | Nereden |
| --- | --- |
| `POSTGRES_PASSWORD`, `AUTH_SECRET` | `openssl rand -base64 48` |
| `AUTH_URL` | `https://zindan.shvazar.com` (staging'de kendi adresi) |
| `CLAMAV_URL` | `tcp://scanner:3310` (compose içindeki ClamAV). Canlıda zorunlu; yüklenen sayfalar taranmadan yayına girmez. |
| `STORAGE_*` | Cloudflare R2: kova ve yalnızca o kovaya yetkili API anahtarı. Kovada CORS kuralı gerekir (aşağıda). |
| `TURNSTILE_*` | Cloudflare Turnstile: alan adına özel site anahtarı |
| `GOOGLE_*` | Google Cloud Console, OAuth istemcisi. Yönlendirme adresi: `<AUTH_URL>/api/auth/callback/google` |
| `EMAIL_SMTP_URL`, `EMAIL_FROM` | İşlemsel e-posta servisi (ör. Amazon SES, Postmark, Brevo) |
| `SENTRY_DSN` | Sentry projesi (isteğe bağlı) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Tarayıcı bildirimi. `pnpm push:keys` ile bir kez üret; anahtar değişirse herkesin yeniden açması gerekir. Boşsa kapalı |
| `OPS_ALERT_EMAIL`, `STORAGE_BUDGET_GB` | İzleme alarmlarının adresi ve depolama bütçesi (docs/OPERATIONS.md, İzleme ve alarm) |
| `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_PURGE_TOKEN` | Alan adının Overview sayfasındaki Zone ID ve yalnızca o alanda "Cache Purge" izni olan API anahtarı (My Profile, API Tokens). Kaldırılan eserin görselleri CDN'den hemen silinir. Boşsa en geç 1 saatte düşer. |
| `IYZICO_BASE_URL`, `IYZICO_API_KEY`, `IYZICO_SECRET_KEY` | iyzico panelindeki API ve gizli anahtar. Önce sandbox (`https://sandbox-api.iyzipay.com`, hesap: sandbox-merchant.iyzipay.com), gerçek ödemeye şirket ve vergi kurulumu bitince `https://api.iyzipay.com`. Boşsa ödeme kapalı, sepet çalışır. Panelde Ayarlar > Firma Ayarları > Bildirimler kısmına `https://<alan adı>/api/odeme/iyzico/bildirim` yazılır; bildirim imzası (X-IYZ-SIGNATURE-V3) için entegrasyon@iyzico.com'dan açılması istenir. Bildirim gelmese de dönüş ve 5 dakikalık süre aşımı işi sonucu iyzico'ya sorar. |
| `BACKUP_S3_*`, `BACKUP_ENCRYPTION_KEY` | Sunucu dışı yedek: ayrı R2 kovası (kilit kuralı 35 gün), yalnızca ona yetkili anahtar, `openssl rand -base64 32` ile şifreleme anahtarı. Anahtarın bir kopyası parola yöneticisinde durur (docs/OPERATIONS.md). |
| `STAFF_ALLOWED_IPS` | Yönetim ekranlarına girilecek sabit IP'ler (boşsa her yer) |

E-posta gönderen alan adı için SPF, DKIM ve DMARC kayıtları Cloudflare DNS'e eklenir. E-posta servisi bunları verir. Bunlar olmadan doğrulama e-postaları spam'e düşer.

## 4. İlk kurulum

```bash
git clone https://github.com/mugoexe/zindanmanga.git /srv/zindan
cd /srv/zindan
cp .env.production.example .env.production
chmod 600 .env.production   # anahtarları yalnızca sahibi okusun
bash deploy/deploy.sh
```

`deploy/deploy.sh` şu sırayla çalışır:
1. PostgreSQL ve Redis'i açar.
2. Migrasyonları uygular.
3. Uygulama (`zindan`) ve worker (`zindan-worker`) imajlarını derler. İkisi aynı derlemeden çıkar; ikinci komut önbellekten gelir.
4. `app1`, `app2`, `worker`, `scanner` (ClamAV) ve `nginx`'i başlatır. ClamAV ilk açılışta imzaları indirir; birkaç dakika hazır olmaz, o sırada yüklenen sayfalar sırada bekler.

Next.js sayfa kabuklarını derleme sırasında veritabanından önceden çizdiği için imaj, veritabanı ağına bağlanarak derlenir. Bu yüzden önce veritabanı açılır.

Sonra:
- İlk yönetici (`pnpm db:seed` canlıda çalıştırılmaz, yalnızca yerel örnek veridir; türler migrasyonla gelir):
  - Yönetici hesabı siteden normal kayıtla açılır.
  - Rolü veritabanında bir kez ADMIN yapılır: `docker compose -f compose.prod.yml --env-file .env.production exec postgres psql -U zindan -c "UPDATE \"User\" SET role='ADMIN' WHERE email='...'"`.
  - Yeni tür gerekirse yönetim panelinden eklenir.
- Yönetim panelinden: ilk bölüm onayı açılır, yasaklı ifade listesi doldurulur.

## 5. Güncelleme

```bash
cd /srv/zindan && git pull && bash deploy/deploy.sh
```

- Önce örnekte yeni anahtar var mı bakılır; çıktıda `<` ile başlayan satırlar `.env.production`'a eklenir:
  `diff <(grep -oE '^[A-Z_]+=' .env.production.example | sort -u) <(grep -oE '^[A-Z_]+=' .env.production | sort -u)`
- Paketler derlemeler arasında önbellekte tutulur; yalnızca `pnpm-lock.yaml` değişince yeni paketler indirilir.

- İmaj derlenirken eski kapsayıcılar çalışmaya devam eder. Yalnızca son adımda birkaç saniyelik kesinti olur.
- Migrasyon geri alınamaz bir değişiklik içeriyorsa önce `pnpm db:backup` alınır.

## 6. Yedek

docs/OPERATIONS.md, "Canlıda" bölümündeki cron satırı sunucuya eklenir (`scripts/db-backup-offsite.sh`: yedek, şifreleme, sunucu dışı kovaya yükleme). Önce bir kez elle çalıştırılır ve `pnpm db:offsite list` ile kovada görülür; ardından aylık tatbikat betiği (`scripts/db-restore-drill-offsite.sh`) de bir kez elle çalıştırılır, yoksa worker "tatbikat hiç yapılmadı" alarmı verir. Yalnızca yerel yedek için aynı betik kapsayıcıdaki `pg_dump` ile çalışır: `PG_CONTAINER=zindan-prod-postgres-1 DATABASE_URL=postgresql://zindan:...@localhost:5432/zindan bash scripts/db-backup.sh`. Kapsayıcı adı `docker compose -f compose.prod.yml ps` çıktısında görünür (podman'da `zindan-prod_postgres_1`).

Her güncellemeden önce, özellikle yeni migrasyon varsa, elle bir yedek alınır; migrasyon geri alınamaz, geri dönüş yedekten olur.

Yedek alındıktan sonra ayda bir `db:restore-check` çalıştırılır.

## 7. Yayına çıkmadan önce kontrol

Önce otomatik kısım kendi bilgisayarından çalıştırılır (sunucunun içinden IP denemesi her zaman bağlanır); sağlık, sayfalar, http yönlendirmesi, güvenlik başlıkları, arama motoru ayarı (staging kapalı, canlı açık), hotlink reddi ve sunucu IP'sine doğrudan bağlantı denenir. Hata varsa 1 ile çıkar:

```bash
ORIGIN_IP=<sunucu IP'si> PAGE_URL='<okuyucudan kopyalanan /api/pages/... adresi>' \
  pnpm staging:check https://staging.zindan.shvazar.com
```

Kalanlar elle:

- [ ] `https://zindan.shvazar.com` açılıyor, http https'e yönleniyor, sertifika Cloudflare'in.
- [ ] Sunucu IP'sine doğrudan bağlanınca yanıt gelmiyor (güvenlik duvarı); güvenlik duvarı kapalıyken bile `curl -k https://<sunucu IP'si>/` 400 alıyor (Authenticated Origin Pulls).
- [ ] Kayıt, doğrulama e-postası (gelen kutusuna düşüyor), giriş, Google ile giriş.
- [ ] Kapak yükleme R2'ye gidiyor; kapak `/api/covers/...` adresinden açılıyor ve ikinci istekte yanıtta `cf-cache-status: HIT` var.
- [ ] `docker compose ... ps` çıktısında `scanner` çalışıyor; worker günlüğünde ClamAV bağlantı hatası yok.
- [ ] Stüdyoda görsel bölüm sayfası yükleniyor (tarayıcı konsolunda CORS hatası yok).
- [ ] Görsel bölüm okunuyor; sayfa görseli adresi `?e=…&s=…` olmadan açılınca 403 dönüyor.
- [ ] Yönetici iki aşamalı girişi kuruldu, yedek kodlar saklandı.
- [ ] Gece yedeği çalıştı, kovada `.dump.enc` var; kendi bilgisayarından `pnpm db:offsite fetch son` ve `db:restore-check` başarılı.
- [ ] Staging'de k6 okuma testi (docs/OPERATIONS.md) tekrarlandı.
- [ ] `https://zindan.shvazar.com/api/health` 200 dönüyor; dış uptime denetimi kuruldu, `OPS_ALERT_EMAIL` dolu ve worker günlüğünde `ops.metrics` satırları görünüyor.
- [ ] Yasal metinlerdeki köşeli parantezli yerler dolduruldu, hukukçu onayı alındı.

## 8. Gerçek ödeme denemesi (mağaza açılmadan önce bir kez)

Ön koşul: şirket ve vergi kaydı, ETBİS, e-arşiv düzeni mali müşavirle bitti; yasal metinler hukukçu onaylı ve yer tutucular dolu; iyzico canlı hesabı onaylandı.

1. Sandbox'ta uçtan uca bir tur: sipariş, ödeme (iyzico'nun test kartıyla), "Hazırlanıyor", kargo, teslim; sonra ikinci siparişte iade talebi ve onayı. Gelen e-postalara bak.
2. Panelde bildirim adresi canlı alan adına yazılı, bildirim imzası açık.
3. `.env.production` içinde `IYZICO_BASE_URL=https://api.iyzipay.com` ve canlı anahtarlar. Sunucuda `bash deploy/deploy.sh`.
4. Ucuz (ör. 10 TL) bir deneme ürünü yayınla; kargo ücretini geçici olarak düşük tut ya da ücretsiz kargo eşiğini aş.
5. Kendi kartınla satın al. Kart bilgisini yalnızca iyzico'nun sayfasına gir; adres çubuğunda iyzico alan adını gör.
6. Kontrol: sipariş "Ödendi", iyzico panelinde aynı tutar ve sipariş numarası (conversationId sipariş kimliği), "Siparişin alındı" e-postası geldi, sunucu günlüğünde `payment.mismatch` ya da `payment.unverified` yok.
7. Aynı siparişi yönetimden iade et. iyzico panelinde iade görünmeli, siparişte "İade edildi", e-posta geldi. Banka iadesi kartına birkaç gün içinde düşer.
8. Faturayı (e-arşiv) kes ve siparişe ekle, sipariş sayfasından indir.
9. Ürünü kaldır ya da gerçek fiyatına çek. Sonucu docs/PROGRESS.md'ye tarihle yaz.

Sorun çıkarsa: `IYZICO_API_KEY`'i boşaltıp yeniden başlatmak ödemeyi kapatır, sepet çalışmaya devam eder.

## Yerelde deneme (20.12.2026)

Aynı yığın bu makinede podman ile kuruldu (8080/8443, kendinden imzalı sertifika):
- Migrasyonlar (16) uygulandı. Ana sayfa, `/sss`, `/baslangic` ve `/kesfet` nginx üzerinden 200 döndü, 30-150 ms.
- http isteği https'e yönlendi. Güvenlik başlıkları geldi. gzip sayfayı 93 KB'tan 16 KB'a indirdi.
- `.env` imajda yok. Uygulama `node` kullanıcısıyla çalışıyor.
- Sahte `X-Forwarded-For` ile arama sınırı atlatılamadı: sınır tam 61. istekte devreye girdi.
- İki işlem nginx arkasında saniyede ~130 isteği p95 373 ms ile karşıladı.
- Kapasite üstünde bekleme sınırlı kaldı: 150 eşzamanlı kullanıcıda p95 2 sn, hata yok.
- Saldırı benzetiminde (600 kullanıcı, beklemesiz) fazla istekler 3 ms'de 503 veya 429 aldı. Yük bitince site hemen normale döndü (26 ms).
- Önceki ayar (`max_conns=64`) ile istekler Node içinde birikip 15 sn zaman aşımına düşüyordu, bu yüzden 16'ya indirildi.

Rootless podman derleme sırasında özel ağa bağlanamadığından yerelde imaj, veritabanı portu geçici olarak açılıp `--network host` ile derlendi. Sunucudaki Docker'da `deploy.sh` olduğu gibi çalışır. Yerel denemenin verisi `zindan-prod_postgres-data` ve `zindan-prod_redis-data` birimlerinde duruyor.

## Canlıya çıkış provası (23.12.2026)

20.12'deki veriyle (16 migrasyon) duran yerel kurulum, sunucudaki güncelleme gibi yeni sürüme taşındı:
- Önce yedek alındı (100 KB, 1 sn). 16 yeni migrasyon eski verinin üstüne hatasız uygulandı, toplam 32.
- İmaj yeniden derlendi, `app1`, `app2`, `worker`, `nginx` başladı. `/api/health` `{"ok":true,"database":true,"redis":true}` döndü. Ana sayfa, `/kesfet`, `/giris`, `robots.txt`, `sitemap.xml`, manifest 200; http https'e yönlendi, güvenlik başlıkları geldi; uygulama günlüklerinde hata yok.
- Worker açıldı, saklama süreleri uygulandı, `ops.metrics` ve `ops.usage` satırları yazıldı.
- Migrasyon öncesi ve sonrası iki yedek `db:restore-check` ile geçici veritabanına yüklendi (34 ve 62 tablo, satır sayıları tuttu, 1 sn). Geçici veritabanları silindi.

Provada bulunup düzeltilenler:
- `deploy.sh` ClamAV kapsayıcısını (`scanner`) hiç başlatmıyordu; yüklenen sayfalar taranmadan sırada kalacaktı.
- `.dockerignore` yalnızca kökteki `.env`'i dışlıyordu: alt klasördeki (ör. `.claude/worktrees/*/.env`) sırlar imaja giriyordu, imaj 4,3 GB'a çıkıyordu. Artık her klasördeki `.env*`, `*.pem`, `*.key` ve `.claude` dışarıda; imaj 1,6 GB.
- Worker'ın sağlık ölçümü açılışta uygulama henüz dinlemezken tek istekte düşüp her kurulumda "site yanıt vermiyor" alarmı verebiliyordu; artık 5 sn arayla 3 kez dener.
- `.env.production.example`'da iyzico, `OPS_ALERT_EMAIL` ve `STORAGE_BUDGET_GB` eksikti; kullanılmayan `STORAGE_PUBLIC_URL` ve `SIGNED_URL_SECRET` kaldırıldı. Ayrı `cdn.` alan adı gerekmediği belgeye yazıldı.
- Kurulumda paketler her seferinde yeniden indiriliyordu; artık derlemeler arası önbellekte.

Provada denenemeyenler: ClamAV (imza indirmesi yüzlerce MB), gerçek R2, e-posta, Cloudflare önbelleği ve Turnstile. Bunlar staging'de §7 listesiyle denenir.

İmajlar (23.12.2026): web `zindan` 318 MB (Next.js standalone çıktısı; yalnızca kodun kullandığı dosyalar), worker `zindan-worker` 1,25 GB (yalnızca üretim paketleri ve kaynak kod, `tsx` ile çalışır), migrasyon `zindan-migrate` 1,4 GB (Prisma CLI için tüm paketler). Önceden web ve worker aynı 1,6 GB imajı kullanıyordu. Provada bellek: uygulama işlemi 216-267 MB, worker 279 MB. Worker'ın büyük kısmı `next` (sunucu modüllerini kullanıyor) ve Prisma'nın eş bağımlılıkları; tek dosyaya paketlenirse küçülür ama kırılgan olur, şimdilik gerek görülmedi.

## R2 CORS kuralı

Görsel bölüm sayfaları tarayıcıdan doğrudan R2'ye yüklenir, sunucudan geçmez. Kovanın Settings → CORS Policy bölümüne şu kural girilir (staging için kendi adresiyle):

```json
[
  {
    "AllowedOrigins": ["https://zindan.shvazar.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

Yüklenen sayfaları worker işler: ClamAV ile tarar, doğrular, 1800 px parçalara böler, 720/1080/1440 genişlikte WebP ve AVIF üretir. ClamAV kapsayıcısı 1-1,5 GB bellek ister ve ilk açılışta imzaları indirdiği için birkaç dakika hazır olmaz; o sırada sayfalar sırada bekler, kaybolmaz. Sunucu belleği buna göre seçilmeli (en az 4 GB).

Yükleme adresi 10 dakika geçerlidir; içerik türü ve boyut imzaya girer. Sınırlar `src/lib/page-limits.ts` içinde: dosya başına 20 MB, bölüm başına 200 sayfa ve 300 MB, yazar başına 5 GB. Yerel SeaweedFS her kaynağa izin verir, ayar gerekmez.
