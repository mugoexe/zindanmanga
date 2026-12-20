# İşletim: yedek, geri yükleme, yük testi

## Veritabanı yedeği

`pnpm db:backup`, `DATABASE_URL`'deki veritabanının sıkıştırılmış yedeğini alır:
- Dosya: `backups/<db>-<UTC zaman>.dump` (pg_dump custom biçimi, sıkıştırma 9).
- Yanında `.counts` dosyası durur: yedek anında her tablonun satır sayısı.
- `BACKUP_KEEP_DAYS` (varsayılan 14) günden eski yedekler silinir.
- `BACKUP_DIR` ile klasör değişir.
- Makinede `pg_dump` yoksa yerel PostgreSQL kapsayıcısındaki kullanılır (`PG_CONTAINER`, varsayılan `zindan_postgres_1`).

Yedekler kişisel veri içerir: git dışında tutulur (`backups/`), başka yere şifreli kopyalanır.

### Canlıda

Her gece 03:30'da (Europe/Istanbul) yedek alınır ve başka yere kopyalanır. Kopya, sunucu dışında, nesne kilitli (object lock) ve sürümlü bir R2/S3 kovasına gider:

```cron
30 3 * * * cd /srv/zindan && pnpm db:backup && rclone copy backups r2-yedek:zindan-yedek --max-age 25h
```

- Kopyalama anahtarı yalnızca yazabilmeli, silememeli. Sunucu ele geçirilirse yedekler silinemez.
- Kovada saklama kuralı 35 gün olmalı.
- Yönetilen PostgreSQL kullanılırsa sağlayıcının zamanda geri dönüşü (PITR) açılır. Bu betik ikinci, bağımsız kopya olarak kalır.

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
