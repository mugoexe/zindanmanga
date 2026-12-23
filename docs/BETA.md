# Beta: yazar görüşmeleri ve başlangıç eserleri

Amaç: v0.5 betada okurun ilk açılışta boş bir site görmemesi ve ilk yazarların gerçek ihtiyaçlarının öğrenilmesi.

Kişi bulmak, mesaj göndermek ve görüşmeleri yapmak proje sahibinin işidir. Kişilerin iletişim bilgileri ve görüşme notları bu depoya yazılmaz (depo herkese açık). Takip tablosu özel bir belgede (ör. Google E-Tablolar) tutulur.

## 1. Kimlerle görüşülür (20-30 kişi)

| Grup | Sayı | Nerede bulunur |
| --- | --- | --- |
| Başka platformda düzenli yayımlayan novel yazarı | 8-10 | Wattpad TR, kişisel bloglar, yazarlık toplulukları |
| Yeni başlayan, henüz yayımlamamış yazar | 5-8 | Üniversite edebiyat kulüpleri, yazarlık atölyeleri |
| Çizer veya webtoon denemesi yapan | 4-6 | Instagram ve X çizim hesapları, illüstrasyon toplulukları |
| Yoğun okur (haftada birkaç saat novel veya webtoon) | 4-6 | Okuma toplulukları, Discord sunucuları |

Seçim ölçütleri:
- 18 yaşından büyük olmak.
- Kendi özgün eseri olmak (çeviri veya fan eseri değil).
- Türkçe yazıyor olmak.
- Gruplar arasında tür çeşitliliği gözetilir: fantastik, romantik, bilim kurgu, gerilim.

## 2. Davet metni (kısa mesaj)

> Merhaba, ben [ad], Zindan adında Türkçe novel ve webtoon platformu kuruyoruz. Yazarların eserlerini bölüm bölüm yayımlayabildiği, okurların takip edebildiği bir yer. Betaya geçmeden önce yazarlarla 30 dakikalık görüntülü sohbetler yapıyoruz: nasıl yazdığını, nerede yayımladığını, neyin seni zorladığını dinlemek istiyoruz. Satış ya da üyelik isteği yok. Uygun olursan [tarih aralığı] arasında bir saat seçebilir misin?

## 3. Görüşme akışı (30 dakika)

Kayıt yalnızca açık izinle yapılır. Kayıt alınmıyorsa not tutulur.

1. **Isınma (3 dk):** Ne zamandır yazıyorsun? Ne tür yazıyorsun?
2. **Bugünkü düzen (10 dk):**
   - Son eserini nasıl yazdın, nerede yayımladın? Bir bölüm yayımlarken adım adım ne yaptın?
   - Okurlarla nasıl iletişim kuruyorsun? Yorum, takip, bildirim işine yarıyor mu?
   - En çok neyle uğraşıyorsun? Biçimlendirme, düzenli yayım, okur bulmak, telif kaygısı?
3. **Zindan'ı gösterme (10 dk):**
   - Staging'de stüdyoda eser açma ve bölüm yayımlama gösterilir.
   - Sonra kişiden kendisinin denemesi istenir, yönlendirme yapılmaz, nerede takıldığı not edilir.
4. **Kapanış (7 dk):**
   - Böyle bir yerde yayımlar mıydın? Seni ne vazgeçirir?
   - Betada ilk yazarlardan biri olmak ister misin?
   - Eserini başlangıç eserlerinden biri olarak öne çıkarmamızı ister misin?

Kaçınılacaklar: yönlendiren sorular ("Bu özellik harika değil mi?"), gelecekte ne yapacağını sormak ("Para öder miydin?"). Bunun yerine geçmişte ne yaptığı sorulur.

## 4. Takip tablosu sütunları

Kod (Y01, Y02...) · grup · tür · davet tarihi · görüşme tarihi · en büyük üç sorun · Zindan'da takıldığı yer · betaya katılır mı · başlangıç eseri adayı mı · sonraki adım.

Kişi adı ve iletişim bilgisi yalnızca özel tabloda durur. Notlar depoya geçerken yalnızca kodla anılır.

Görüşmeler bitince ortak bulgular (kod ve sayılarla, kişi bilgisi olmadan) `docs/PROGRESS.md`'ye ve gerekirse yeni TODO maddelerine işlenir.

## 5. Başlangıç eserleri (3-5)

Her eser için kontrol listesi:

- [ ] Yazar betaya katıldı, kendi hesabıyla yayımlıyor (eser ekip hesabına yüklenmez).
- [ ] Özgünlük onayı verildi; çeviri, fan eseri veya başka yerde münhasır sözleşmeli değil.
- [ ] Yaş sınırı doğru seçildi; +18 ise kapak ve özet genel kitleye uygun.
- [ ] Kapak yüklendi (özgün veya kullanım hakkı alınmış görsel).
- [ ] Özet ve en az 3 etiket var.
- [ ] En az 3 bölüm yayımlandı, sonraki bölümler zamanlandı (haftalık düzen).
- [ ] İçerik kurallarına uyuyor (moderatör bir kez okudu).
- [ ] Editör seçimine alınıp alınmayacağına karar verildi.

Tür dağılımı: en az 3 farklı tür. Mümkünse bir webtoon veya resimli eser.

## 6. Beta duyurusu öncesi

- [ ] docs/DEPLOY.md'deki yayın öncesi kontrol listesi tamam.
- [ ] En az 3 başlangıç eseri yayında.
- [ ] Görüşme bulguları işlendi, betayı engelleyen sorun kalmadı.
- [ ] Yasal metinler hukukçu onaylı.

## 7. Yayın öncesi: proje sahibinde kalanlar

Kod tarafında açık iş yok; aşağıdakiler hesap, sözleşme, para ya da karar gerektirir. Her maddenin ayrıntısı yanındaki belgede. Fazlardaki açık TODO maddeleri bunlardır.

**Altyapı (docs/DEPLOY.md)**

- [ ] VPS kiralanır, Docker ve `ufw` kurulur; 80 ve 443 yalnızca Cloudflare IP aralıklarına, 22 yalnızca yönetici IP'sine açılır.
- [ ] Alan adı Cloudflare'de: DNS kayıtları, SSL Full (strict), origin sertifikası (`deploy/certs/origin.pem`, `origin.key`).
- [ ] Authenticated Origin Pulls açılır, kök sertifika `deploy/certs/origin-pull-ca.pem` olarak konur.
- [ ] R2: görsel kovası ve ayrı yedek kovası (`zindan-yedek`, kilit kuralı 35 gün, yaşam döngüsü 40 gün), yalnızca o kovaya yetkili anahtarlar.
- [ ] `BACKUP_ENCRYPTION_KEY` üretilir, kopyası parola yöneticisine konur.
- [ ] Gerçek anahtarlar `.env.production`'a: Turnstile, Google girişi, SMTP, iyzico, `OPS_ALERT_EMAIL`, `STAFF_ALLOWED_IPS`.
- [ ] `bash deploy/deploy.sh`, sonra dışarıdan `ORIGIN_IP=… pnpm staging:check <adres>` ve DEPLOY.md'deki elle kontrol listesi.
- [ ] Sunucu dışı yedek ve aylık tatbikat cron'u (docs/OPERATIONS.md), tatbikat bir kez elle çalıştırılır.
- [ ] Dış çalışma süresi izleyicisi (uptime) kurulur.
- [ ] Staging'de k6 yük testi (k6 kurulumu onay bekliyor; betik `tests/load/yuk.js`, hedef docs/PERFORMANCE.md).

**Hukuk ve mali (docs/LEGAL.md)**

- [ ] Yasal metinlerdeki boşluklar doldurulur: unvan, adres, telefon, e-posta, MERSİS ve vergi no, başvuru adresi, kargoya veriliş süresi, iade kargo ücreti, VPS ve e-posta sağlayıcısı.
- [ ] Hukukçuya paket gider (`docs/LEGAL.md` + `pnpm legal:export`), 13 soru yanıtlanır, düzeltmeler işlenir, "taslak" notu kaldırılır.
- [ ] Kayıt için alt yaş sınırı kararı (LEGAL.md soru 11).
- [ ] Mali müşavirle işletme ve vergi kaydı, ETBİS, e-fatura (Faz 7).
- [ ] TÜRKPATENT marka sorgusu (Faz 0).
- [ ] Gerçek kartla küçük tutarlı bir ödeme ve iadesi (DEPLOY.md bölüm 8); iyzico sandbox turu (Faz 7).

**Ürün**

- [ ] 20-30 yazarla görüşme ve 3-5 başlangıç eseri (bu belgenin 1-5. bölümleri).
- [ ] Staging'de gezip beğenilmeyen yerlerin listesi; ekranlar ve politika taslağı onayı (Faz 0).

**Onay bekleyen paketler** (indirme ya da büyük sürüm, onaylanınca ben yaparım)

- web-push (yeni bölüm bildirimi, Faz 9), @axe-core/playwright (erişilebilirlik testi), Playwright 1.66.1, k6.
- Büyük sürümler: nodemailer 11, TypeScript 7, Prisma 8 (rc), @types/node 26.

