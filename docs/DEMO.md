# Yerel demo

Zindan'ı bu bilgisayarda, her özelliğin örneğiyle göstermek için. Eserler, görseller ve kişiler uydurmadır. Demo kendi veritabanında (`zindan_demo`) çalışır, geliştirme verisine dokunmaz.

## Hazırlık (gösterimden önce)

1. `pnpm services:up`
2. `pnpm demo:kur` (yaklaşık 20 saniye; her çalıştırmada demoyu ilk hâline döndürür)
3. `pnpm demo` (derler ve açar, 1-2 dakika; "Site:" satırını bekle)

| Adres | Ne |
| --- | --- |
| http://localhost:3200 | Site |
| http://localhost:3201 | Demo paneli: hesaplar, ekip giriş kodları, giden e-postalar |

- Bütün hesapların şifresi `.env` içindeki `SEED_PASSWORD`. Panel şifreyi göstermez.
- Ekip hesapları (yönetici, moderatör, editör, mağaza) ikinci adımda paneldeki 6 haneli kodu ister.
- Aynı anda birkaç rol için ayrı tarayıcı profili ya da gizli pencere aç. `pnpm dev` ile aynı tarayıcıda açılırsa oturumlar birbirini kapatabilir.
- Kapatmak için Ctrl+C. Veri değişmediyse sonraki açılışta `pnpm demo --derlemeden` birkaç saniyede açar.
- İnternet yalnızca yeni üye kaydı (robot denetimi) ve tarayıcı bildirimi için gerekir.

## Gösterim sırası (yaklaşık 15 dakika)

**1. Misafir okur (3 dk).** Ana sayfa rafları → Keşfet'te arama ve filtre → "Tuz Haritacısı" eser sayfası (puan, inceleme, spoiler yorum) → 1. bölüm, Görünüm ayarları → "Çatı Katı Kedileri" webtoon okuyucusu → "Kâğıt Turna Ustası" manga okuyucusu → "Bodrum Kat" 18 yaş kapısı.

**2. Üye okur (3 dk).** `okur_bir`: Devam et rafı, Kütüphane, Bildirimler, profilde okuma serisi ve rozetler, listeler, Cüzdan, Premium, Siparişler. Premium olduğu için "Tuz Haritacısı" 6. bölümü tarihini beklemeden açar.

**3. Jeton ve mağaza (3 dk).** `okur_iki`: "Tuz Haritacısı" 5. bölümü 10 jetonla aç → Cüzdan'dan jeton al → Sepet'te `HOSGELDIN10` kuponu → Ödeme → sahte ödeme sayfasında "Öde" → sipariş onayı. E-posta demo paneline düşer.

**4. Yazar (3 dk).** `deniz_yazar`: Stüdyo → "Tuz Haritacısı" (taslak, zamanlanmış, ücretli ve erken erişimli bölümler) → "Dosyadan aktar" ile `demo/dosyalar/bolum.txt` → sürüm geçmişi → Kazançlarım. Bir bölümü 1-2 dakika sonrasına zamanla; kendiliğinden yayımlanır. Çizim için `ada_cizer`: yeni bölüme `demo/dosyalar/sayfa-1.png` ve `sayfa-2.png` yükle, 15-30 saniyede işlenir.

**5. Ekip (3 dk).** `moderator`: şikâyet, ilk bölüm onayı ve telif kuyrukları. `yonetici`: özet ve işletim durumu, itiraz, kullanıcılar, ödeme talebi, mutabakat. `magazaci`: ödenmiş siparişi hazırla ve kargoya ver, bekleyen iadeyi onayla (hazır siparişlerde de çalışır).

## Hocaya söylenecekler

- Ödeme gerçek değildir: sağlayıcının kurallarını taklit eden yerel bir sayfadır. Kart bilgisi hiçbir zaman Zindan sunucusuna gelmez.
- Virüs taraması demoda kapalıdır; canlıda zorunludur.
- Yasal metinler taslaktır, hukukçu onayı ve işletme bilgileri bekler.
- Site henüz canlıda değildir; gerçek kullanıcı ve gelir yoktur, ekrandaki sayılar örnektir.

## Sorun olursa

- "Demo verisi yok" ya da veritabanı hatası: `pnpm services:up`, sonra `pnpm demo:kur`.
- "Demo açık" uyarısı: çalışan demoyu Ctrl+C ile kapat, sonra kur.
- Kod kabul edilmiyorsa: paneldeki yeni kodu bekle, bilgisayar saatinin doğru olduğuna bak.
- "Çok fazla deneme": `pnpm demo:kur` sayaçları da sıfırlar.
