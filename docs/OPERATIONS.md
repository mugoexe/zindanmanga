# İşletim: yedek, geri yükleme, yük testi, anahtar döndürme, izleme, olay müdahalesi, maliyet

## Veritabanı yedeği

`pnpm db:backup`, `DATABASE_URL`'deki veritabanının sıkıştırılmış yedeğini alır:
- Dosya: `backups/<db>-<UTC zaman>.dump` (pg_dump custom biçimi, sıkıştırma 9).
- Yanında `.counts` dosyası durur: yedek anında her tablonun satır sayısı.
- `BACKUP_KEEP_DAYS` (varsayılan 14) günden eski yedekler silinir.
- `BACKUP_DIR` ile klasör değişir.
- Makinede `pg_dump` yoksa yerel PostgreSQL kapsayıcısındaki kullanılır (`PG_CONTAINER`, varsayılan `zindan_postgres_1`).

Yedekler kişisel veri içerir: git dışında tutulur (`backups/`), başka yere şifreli kopyalanır.

### Canlıda

Her gece 03:30'da (Europe/Istanbul) yedek alınır, şifrelenir ve sunucu dışındaki ayrı bir R2 kovasına yüklenir. Sunucuda pnpm veya Node gerekmez: `pg_dump` PostgreSQL kapsayıcısında, şifreleme ve yükleme worker kapsayıcısında çalışır.

```cron
CRON_TZ=Europe/Istanbul
30 3 * * * cd /srv/zindan && bash scripts/db-backup-offsite.sh >> backups/cron.log 2>&1
0 5 1 * * cd /srv/zindan && bash scripts/db-restore-drill-offsite.sh >> backups/cron.log 2>&1
```

- **Şifreleme**: AES-256-GCM (`src/lib/backup-crypto.ts`). Kovaya yalnızca `.dump.enc` ve `.dump.counts.enc` gider; anahtar olmadan okunamaz, değiştirilmiş dosya açılmaz.
- **Anahtar** (`BACKUP_ENCRYPTION_KEY`, `openssl rand -base64 32`) sunucudan başka bir yerde de saklanır (parola yöneticisi). Sunucuyla birlikte anahtar da kaybolursa yedekler açılamaz.
- **Kova**: uygulamanın kovasından ayrı (ör. `zindan-yedek`), ayrı hesapta ya da en azından ayrı anahtarla. Anahtar yalnızca bu kovaya yetkili (`BACKUP_S3_*`).
- **Silinemezlik**: R2'de kovaya kilit kuralı (Bucket lock rules) 35 gün, yaşam döngüsü kuralı 40 günde siler. Sunucu ele geçirilse de kilit süresi dolmadan yedek silinemez ve üzerine yazılamaz. Betik hiçbir şey silmez.
- **Denetim**: worker saatte bir kovadaki en yeni yedeğin yaşına bakar (`ops.backup` günlük satırı). `BACKUP_MAX_AGE_HOURS` (varsayılan 26) saatten eskiyse, kovada yedek yoksa ya da kovaya ulaşılamıyorsa `OPS_ALERT_EMAIL`'e alarm gider. Cron sessizce durursa da yakalanır. Betik hata verdiğinde ayrıntı `backups/cron.log`'dadır.
- **Aylık tatbikat** (`scripts/db-restore-drill-offsite.sh`, her ayın 1'i 05:00): kovadaki en yeni yedeği indirir, çözer, PostgreSQL kapsayıcısında geçici veritabanına yükler, satır sayılarını yedek anındakilerle karşılaştırır, çözülmüş dosyayı siler. Sonuç `SiteSetting` tablosuna (`ops.restoreDrill`) yazılır; başarısızsa hemen, son başarılı tatbikat 35 günden eskiyse ya da hiç yapılmadıysa worker'ın günlük denetiminde alarm gider. Bunun için kova anahtarının okuma yetkisi de olmalı (R2: Object Read & Write); silmeye karşı koruma kova kilidindedir. Kurulumdan sonra bir kez elle çalıştırılır.
- Yönetilen PostgreSQL kullanılırsa sağlayıcının zamanda geri dönüşü (PITR) açılır. Bu betik ikinci, bağımsız kopya olarak kalır.

### Sunucu dışı yedekten geri dönüş

Kendi bilgisayarında, `.env`'de `BACKUP_S3_*` (okuma yetkili anahtar) ve `BACKUP_ENCRYPTION_KEY` varken:

```bash
pnpm db:offsite list                       # kovadaki yedekler
pnpm db:offsite fetch son ./geri-yukleme   # en yenisi; ya da ad ver
pnpm db:restore-check ./geri-yukleme/zindan-<zaman>.dump
```

Tatbikat geçerse aynı dosya asıl veritabanına `pg_restore --clean` ile yüklenir (aşağıda, Olay müdahalesi).

### Staging için maskeli kopya

Staging'i gerçekçi veriyle denemek için canlı yedeği kişisel verisi çıkarılarak kullanılır. Maskesiz yedek staging'e hiç yüklenmez; maskeleme kendi bilgisayarında, geçici bir veritabanında yapılır:

```bash
pnpm db:offsite fetch son ./yedek
pnpm db:sanitize ./yedek/zindan-<zaman>.dump      # → zindan-<zaman>.maskeli.dump
pg_restore --clean --if-exists --no-owner --no-acl -d <staging-adresi> ./yedek/zindan-<zaman>.maskeli.dump
rm -r ./yedek                                     # maskesiz yedek bilgisayarda kalmasın
```

- **Silinir**: oturumlar, hesap kayıtları (parola özetleri, OAuth belirteçleri), doğrulama kodları, 2FA sırları. Staging'de herkes yeniden kayıt olur ya da parola sıfırlar (e-postalar `example.invalid`'e gider, ulaşmaz).
- **Maskelenir**: kullanıcı e-postası, adı, kullanıcı adı, avatarı, profil yazısı ve bağlantıları; adresler ve siparişteki adres kopyası; sipariş ve jeton alımı iletişim e-postası, ödeme referansları, fatura dosyası; kargo takip numarası; telif başvuranı, kanıtı; iade ayrıntısı, itiraz metni, rapor ayrıntısı, bahşiş notu.
- **Korunur**: eserler, bölümler, yorumlar, puanlar, siparişlerin tutar ve durumları. Denetim günlüğü, moderasyon kararları, ödeme talepleri ve cüzdan hareketleri tetikleyiciyle değiştirilemez; iletişim bilgisi taşımazlar.
- Komut yalnızca kendi açtığı `*_maskeleme_*` veritabanında çalışır, sonunda gerçek e-posta kalmadığını doğrular, kalırsa döküm üretmez.
- Görseller (kapak, sayfa) canlı kovasında durur; staging kendi kovasını kullandığı için bu kayıtlarda görsel boş görünür. Staging'e canlı kovası anahtarı verilmez.
- Şemaya kişisel veri taşıyan yeni alan eklenince `src/ops/sanitize-db.ts` ve testi güncellenir.

## Geri yükleme tatbikatı

`pnpm db:restore-check [yedek.dump]` (dosya verilmezse en yeni yedek) şunları yapar:

1. Yedeği geçici, ayrı bir veritabanına (`<db>_geri_yukleme_<zaman>`) yükler. Asıl veritabanına yazmaz.
2. Her tablonun satır sayısını yedek anındakiyle karşılaştırır. Fark varsa hata verir.
3. Son migrasyonu yazar.
4. Geçici veritabanını her durumda siler.

Ayda bir çalıştırılır ve sonuç aşağıya eklenir. Gerçek bir geri dönüşte, yedek yeni bir veritabanına yüklenir ve uygulamanın `DATABASE_URL`'si oraya çevrilir; asıl veritabanının üzerine yazılmaz.

| Tarih | Yedek | Sonuç |
| --- | --- | --- |
| 20.12.2026 | yerel geliştirme veritabanı, 108 KB | ✅ 34 tablo, 117 satır, sayılar aynı, 1 sn; son migrasyon `20261219142731_hesap_silme`. Bozuk dosya ve tutmayan sayıyla da denendi: ikisi de hata kodu verdi, geçici veritabanı silindi. |
| 23.12.2026 | yerel geliştirme veritabanı, 196 KB | ✅ 59 tablo, 143 satır, sayılar aynı, 1 sn; son migrasyon `20261225090000_performans`. |

## Yük testi (k6)

Senaryo `tests/load/reading.js`. Her sanal okur:
- bir eser sayfası açar;
- art arda 3 bölüm okur, her bölüm için görüntülenme gönderir;
- bölümler arasında ortalama 15 sn bekler (`READ`).

Bölümü ~4 dakikada okuyan 16 gerçek okur, bir sanal okura denk gelir. Okuma ilerlemesi giriş gerektirdiği ve Redis'e yazıldığı için senaryoda yok. Görüntülenme ucu aynı yolu (Redis) kullanır.

Çalıştırma (yalnızca test veritabanına yazar):

```bash
pnpm tsx tests/load/seed.mts
PORTS=3200 pnpm tsx tests/load/serve.mts
podman run --rm --network host -v "$PWD/tests/load:/scripts:ro,Z" -e VUS=400 docker.io/grafana/k6 run /scripts/reading.js
pnpm tsx tests/load/seed.mts --clean
```

Birden çok işlem için `PORTS=3200,3201` ve k6'ya `-e BASE=http://localhost:3200,http://localhost:3201` verilir. Kurulan veri: 20 eser, 400 bölüm, bölüm başına ~3.600 kelime (HTML ~128 KB).

### Ölçülen (20.12.2026)

Ortam: dizüstü (Ryzen 7 7435HS, 16 iş parçacığı). k6, PostgreSQL ve Redis aynı makinede. Yük artışı 30 sn, artış 1 dk, bekleme 1 dk.

| Yük | İşlem | Bölüm p95 | Eser p95 | Görüntülenme p95 | Hata | İstek/sn |
| --- | --- | --- | --- | --- | --- | --- |
| 400 sanal okur (~6.400 okur) | 1 | 82 ms | 88 ms | 33 ms | %0 | 43 |
| 800 sanal okur (~12.800 okur) | 1 | 60 sn (zaman aşımı) | 60 sn | 17,9 sn | %16 | 23 |
| 800 sanal okur (~12.800 okur) | 2 | 249 ms | 206 ms | 55 ms | %0 | 85 |

Doğrudan ölçüm:
- Tek Node işlemi saniyede ~50 bölüm sayfası çizer.
- Görüntülenme API'si tek işlemde saniyede ~590 istek karşılar, p95 41 ms.

### Önbellek davranışı

- Eser ve bölüm verisi `"use cache"` ile önbellekte. Yük altında PostgreSQL işlemcisi %5-7'de kaldı.
- Sayfanın kendisi her istekte sunucuda yeniden çizilir (`Cache-Control: private, no-store`, kısmi ön çizim). Darboğaz Node işlemcisi.
- Kapasite aşılınca sistem yavaşlamaz, çöker: istekler kuyrukta birikir ve istemci gitse de çizilmeye devam eder. Yük bittikten sonra da sunucu bir süre yanıt veremedi.

### Canlı ortam tahmini

Hedef 10 bin eşzamanlı okur. Bu, saniyede ~45 bölüm sayfası ve ~45 görüntülenme isteği demek.
- Ölçüme göre en az 2 Node işlemi gerekir. Ölçek doğrusal: 2 işlem ~12.800 okuru taşıdı.
- Kapasite aşılınca çöktüğü için %100 pay bırakılmalı: 4 işlem (ör. 2 vCPU'luk 2 sunucu veya 4 çekirdekte 4 işlem), önlerinde yük dengeleyici.
- Ters vekilde (Cloudflare veya nginx) bağlantı ve kuyruk sınırı konmalı, kısa zaman aşımı verilmeli. Kuyruk büyümek yerine hızlı 503 dönsün.
- Görseller (kapak, avatar, sayfa) CDN'den sunulur, bu teste girmedi.
- Tek makinede k6 ve veritabanı da işlemciyi paylaştığından gerçek sunucuda değerler biraz daha iyi olabilir. Yine de canlıya çıkmadan staging'de aynı test tekrar edilmeli (Blok G).

## Gizli anahtar döndürme

Sırlar yalnızca sunucudaki `.env.production` dosyasında durur. Her döndürmede aynı sıra izlenir:

1. Yeni değeri sağlayıcıda üret (aşağıdaki tablo). Eskisini henüz iptal etme.
2. `.env.production` içinde değiştir.
3. Uygulamayı ve worker'ı birlikte yeniden başlat:
   `podman compose -f compose.prod.yml --env-file .env.production up -d --no-build --force-recreate app1 app2 worker`
4. Duman testi: giriş, bir bölüm açma, görsel yükleme, sandbox ödemesi (iyzico değiştiyse).
5. Çalıştığını gördükten sonra eski değeri sağlayıcıda iptal et.
6. Döndürme tarihini ve nedenini aşağıdaki kayda yaz (değeri değil).

Sızıntı şüphesinde 5. adım beklenmez: eski değer hemen iptal edilir, kısa kesinti kabul edilir.

| Anahtar | Nereden üretilir | Değişince ne olur |
| --- | --- | --- |
| `AUTH_SECRET` | `openssl rand -base64 48` | Aşağıya bakın. |
| `POSTGRES_PASSWORD` ve `DATABASE_URL` | `openssl rand -base64 48`; veritabanında `ALTER ROLE` ile parola değiştirilir, sonra iki değişken aynı anda güncellenir. | Kesinti yalnızca yeniden başlatma süresi. Yedek betikleri aynı dosyayı okur. |
| `IYZICO_API_KEY`, `IYZICO_SECRET_KEY` | iyzico üye işyeri paneli | Açık ödeme formu süresi dolana kadar eski anahtarla dönen ödemeler doğrulanamaz; worker süresi dolan siparişleri yeni anahtarla sorgular. Yoğun olmayan saatte yapın. |
| `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY` | Cloudflare R2, API token | Yüklemeler ve görsel sunumu yeniden başlatmadan sonra yeni anahtarla çalışır. |
| `EMAIL_SMTP_URL` | E-posta sağlayıcısı | Kuyruktaki e-postalar yeniden denenir. |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile | Kayıt formu yeni anahtarla doğrulanır. |
| `GOOGLE_CLIENT_SECRET` | Google Cloud Console, OAuth istemcisi | Google ile giriş yeni sırla çalışır, oturumlar etkilenmez. |
| `CLOUDFLARE_PURGE_TOKEN` | Cloudflare, API token (yalnızca Cache Purge izni) | Önbellek temizleme yeni tokenla çalışır. |

### `AUTH_SECRET`

Bu sır birden çok yerde kullanılır; değiştirmek yalnızca oturumları etkilemez:

- Tüm oturumlar düşer, herkes yeniden giriş yapar.
- İki aşamalı giriş sırları ve yedek kodlar bu sırla şifrelidir. Yalnızca `AUTH_SECRET` değiştirilirse ekip üyeleri iki aşamalı girişi yeniden kurmak zorunda kalır.
- Gönderilmiş e-postalardaki "bülteni kapat" bağlantıları çalışmaz; okur hesabından kapatabilir.
- Bölüm sayfa görsellerinin imzalı adresleri ve görüntülenme sayımının tekrar engeli yenilenir (kısa ömürlüdür, okur fark etmez).
- Worker ile site aynı sırla iç çağrı yapar: ikisi birlikte yeniden başlatılmalıdır (3. adım bunu yapar).

Better Auth sürümlü sır listesini destekler (`BETTER_AUTH_SECRETS="2:yeni,1:eski"` biçimi; eski değer yalnızca çözmek için tutulur). İki aşamalı girişi bozmadan döndürmek için bu yol kullanılabilir, ancak canlıda kullanmadan önce staging'de denenmelidir: bir ekip hesabıyla iki aşamalı giriş kurup döndürme sonrası girişin sürdüğünü doğrulayın. Uygulamanın kendi imzaları (bülten bağlantısı, iç çağrı, sayfa adresleri) `AUTH_SECRET`'ı doğrudan kullanır; bunlar yine yukarıdaki gibi yenilenir.

### Döndürme kaydı

| Tarih | Anahtar | Neden | Yapan |
| --- | --- | --- | --- |
| | | | |

## İzleme ve alarm

Worker beş dakikada bir ölçer (`src/server/ops-check.ts`, iş adı `ops-check`), eşiği aşanı bildirir:

| Ölçüm | Eşik | Kaynak |
| --- | --- | --- |
| Kuyrukta bekleyen iş | 50 | BullMQ `wait` sayısı |
| Başarısız iş, son 5 dk | 10 | worker `failed` olayı (Redis sayacı) |
| 15 dakikadır işlenmeyen sayfa | 30 | `ChapterPage` UPLOADED/PROCESSING |
| Disk doluluğu | %85 | worker kapsayıcısında `/` (sunucu diski) |
| Sunucu hatası, son 5 dk | 25 | `onRequestError` (Redis sayacı) |
| Sağlık ucu yanıt süresi | 2000 ms, yanıt yoksa hemen | `AUTH_URL/api/health`, dışarıdan dolaşarak |
| Depodaki özgün sayfa dosyaları | `STORAGE_BUDGET_GB` (varsayılan 50) | günde bir, iş adı `ops-usage` |

- Alarm `ops.alert` olarak günlüğe yazılır. `OPS_ALERT_EMAIL` doluysa e-postayla da gider.
- Aynı alarm bir saat içinde tekrar gönderilmez. Sorun sürüyorsa saatte bir hatırlatır.
- Her ölçüm `ops.metrics` satırı olarak günlüğe düşer. Eşikleri değiştirmeden önce birkaç günlük değerlere bakılır.
- `/api/health`: veritabanı ve Redis açıksa 200, değilse 503. Kimlik istemez, hata ayrıntısı vermez.

Worker durursa alarm da durur. Bu yüzden ikinci, dış bir göz gerekir:
1. Ücretsiz bir uptime hizmetinde (UptimeRobot, Better Stack vb.) `https://<alan adı>/api/health` için dakikalık denetim aç. 503 veya 10 sn yanıtsızlıkta e-posta ve telefon bildirimi.
2. Sentry'de (DSN tanımlıysa) "yeni sorun" ve "saatte 50 olay" kuralları.
3. Haftada bir `podman logs zindan-prod_worker_1 --since 168h | grep ops.metrics | tail -1` ile worker'ın ölçtüğü doğrulanır.

## Olay müdahalesi

### Önem

| Düzey | Örnek | Hedef |
| --- | --- | --- |
| 1 | Site açılmıyor, ödeme yanlış tutarla geçiyor, veri sızıntısı şüphesi | Hemen; 15 dk içinde ilk adım |
| 2 | Görsel işleme duruyor, e-postalar gitmiyor, hata oranı yüksek | 2 saat içinde |
| 3 | Tek sayfada hata, yavaş liste | Sonraki iş günü |

### İlk 15 dakika

1. Sağlık ucunu ve kapsayıcıları denetle: `curl -s https://<alan adı>/api/health`, `podman compose -f compose.prod.yml ps`.
2. Son hatalara bak: `podman logs --since 30m zindan-prod_app1_1 2>&1 | grep '"level":"error"' | tail -20` (app2 ve worker için de).
3. Son dağıtımdan sonra başladıysa önceki sürüme dön: `git checkout <önceki commit> && bash deploy/deploy.sh` (derleme birkaç dakika sürer, eski kapsayıcılar o sırada çalışır). Veritabanı migrasyonu geri alınmaz; bu yüzden migrasyonlar bir önceki sürümle de çalışacak biçimde yazılır.
4. Ödeme hatasında iyzico panelinden mağazayı geçici kapatmak yerine `IYZICO_API_KEY` boşaltılıp uygulama yeniden başlatılır: sepet çalışır, ödeme düğmesi kapanır.
5. Ne yaptığını saatiyle not al.

### Yönetim panelinde durum

`/admin` sayfasındaki **İşletim durumu** kartı alarmlarla aynı eşiklerle son ölçümleri gösterir: worker'ın son ölçümü, kuyruk, başarısız iş, işlenmeyen sayfa, disk, sunucu hatası, sağlık ucu, son sunucu dışı yedek ve son başarılı tatbikat. Değerleri worker yazar (Redis `ops:status:*`, iki gün saklanır); sayfa kovaya ya da diske gitmez. Worker'ın son ölçümü 15 dakikadan eskiyse worker durmuş demektir, diğer değerler "Bilinmiyor" görünür.

### Alarma göre

| Alarm | Bak | Yap |
| --- | --- | --- |
| Sağlık ucu yanıtsız | `ps`, postgres ve redis günlükleri | Düşen kapsayıcıyı yeniden başlat; disk doluysa önce yer aç |
| Disk %85 | `df -h`, `podman system df`, `backups/` boyutu | Eski imajları sil (`podman image prune`), yedek saklama süresini kısalt, disk büyüt |
| Kuyruk birikiyor | worker günlüğü, `job.failed` | Worker'ı yeniden başlat; tek iş takılıyorsa günlükteki iş adından nedenine in |
| Başarısız iş | `job.failed` satırlarındaki iş adı ve hata | Dış hizmet (SMTP, R2, ClamAV) kapalı mı bak |
| Takılan sayfa | `scanner` kapsayıcısı, `page.scan_unavailable` | ClamAV imza indirirken bekletir; 30 dk sürerse yeniden başlat |
| Sunucu hatası | `request.failed` satırlarındaki `route` | Tek rotaysa son değişikliğe bak; hepsiyse veritabanı bağlantısı |
| Depolama bütçesi | `ops.usage` | Aşağıdaki maliyet bölümü |
| Geri yükleme tatbikatı başarısız ya da eski | `backups/cron.log`, `ops.restore_drill` | Hata satırına göre: anahtar yanlışsa `BACKUP_ENCRYPTION_KEY`'i parola yöneticisindekiyle karşılaştır; satır sayısı farklıysa yedek bozuk, son birkaç yedeği kendi bilgisayarında `db:restore-check` ile dene; sonra betiği elle çalıştır |
| Yedek eski ya da yok | `backups/cron.log`, `ops.backup` ve `ops.backup_unreachable` | Cron çalışıyor mu (`crontab -l`), betiği elle çalıştır; kova anahtarı ve R2 durumu |

### Kişisel veri ihlali

Sızıntı şüphesi 1. düzeydir.
1. İlgili anahtarları hemen döndür (yukarıdaki "Gizli anahtar döndürme").
2. Etkilenen kayıtları ve zaman aralığını belirle; günlükleri ve yedekleri koru, silme.
3. KVKK: ihlal öğrenildikten sonra en geç 72 saat içinde Kişisel Verileri Koruma Kurulu'na bildirim ve etkilenen kişilere bilgi. Metni avukat onaylar.

### Sonrası

Her 1. ve 2. düzey olaydan sonra bir hafta içinde kısa not: ne oldu, ne zaman fark edildi, ne yapıldı, bir daha olmaması için ne değişecek. Notlar aşağıdaki tabloya bağlanır.

| Tarih | Düzey | Özet | Not |
| --- | --- | --- | --- |

## Maliyet izleme

Worker günde bir `ops.usage` yazar: sayfa sayısı ve yazarların yüklediği özgün dosyaların toplam boyutu. İşlenmiş kopyalar (WebP/AVIF parçaları) yaklaşık özgün boyut kadar daha tutar; toplam depo için özgün boyutun iki katı alınır. Kapak, avatar ve ürün görselleri bu sayıya girmez; azdırlar.

| Kalem | Nereden bakılır | Not |
| --- | --- | --- |
| R2 depolama | Cloudflare paneli, R2, kova ölçümleri | GB-ay ücretli; ilk 10 GB ücretsiz |
| R2 işlemleri | aynı yer, A ve B sınıfı işlem | Yükleme A, okuma B sınıfı; okuma çoğunlukla CDN önbelleğinden döner |
| R2 çıkış trafiği | yok | R2 dışarı trafik ücreti almaz |
| Sunucu trafiği | VPS paneli, aylık trafik | Görseller CDN'den gittiği için düşük kalmalı; artarsa önbellek başlıklarına bak |
| Cloudflare önbellek oranı | Cloudflare paneli, Caching | %80'in altına düşerse görsel adresleri önbelleği kırıyor olabilir |
| Yedek kovası | R2/S3 paneli | 35 günlük saklama; veritabanı büyüdükçe artar |

- Fiyatlar değişir: güncel birim fiyat sağlayıcının sayfasından alınır, buraya yazılmaz.
- Ayın ilk günü yukarıdaki değerler aşağıdaki tabloya eklenir. İki ay üst üste %30'dan fazla artış varsa nedenine bakılır.
- `STORAGE_BUDGET_GB` aylık bütçeye göre ayarlanır; aşılınca alarm gelir.

| Ay | Özgün sayfa (GB) | R2 toplam (GB) | Sunucu trafiği (GB) | Önbellek oranı | Tutar |
| --- | --- | --- | --- | --- | --- |
