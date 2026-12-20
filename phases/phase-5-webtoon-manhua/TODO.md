# Faz 5: Webtoon ve manhua (4-5 hafta)

**Hedef:** Yazar/çizer görsel bölüm yüklesin, okur dikey okuyucuda akıcı okusun.
**Önkoşul:** Faz 4 bitti (beta yayında). Mimari: ARCHITECTURE.md bölüm 7.
**Dikkat:** Depolama ve bant genişliği maliyeti bu fazda başlar. Görsel boyutlarına ve kotaya baştan sınır koy.

## Blok A: Veri modeli ve yükleme
- [x] Prisma: `ChapterPage` (sıra, anahtar, genişlik, yükseklik, blurhash)
- [x] Önceden imzalı URL ile doğrudan depoya yükleme
- [x] Limitler: dosya başına boyut, bölüm başına sayfa/boyut, yazar başına depolama kotası

## Blok B: Worker hattı
- [ ] BullMQ iş: gerçek MIME ve boyut doğrulama, EXIF temizleme
- [ ] Virüs tarama (ClamAV)
- [ ] WebP/AVIF dönüşümü, uzun şeridi 1500-2000 px parçalara bölme, 2-3 genişlik varyantı
- [ ] Blurhash üretimi, işleme durumu (bekliyor, işleniyor, hazır, hata)

## Blok C: Stüdyo yükleme arayüzü
- [ ] Toplu sürükle-bırak, sıralama, silme
- [ ] Yükleme ve işleme ilerlemesi, hata mesajları
- [ ] Yayın öncesi önizleme (okuyucuyla aynı bileşen)

## Blok D: Dikey okuyucu
- [ ] Sonsuz dikey kaydırma, lazy-load, blur önizleme
- [ ] İlk 3 görseli önceden yükle, kalanını yaklaşırken yükle
- [ ] Veri tasarruf modu (düşük çözünürlük)
- [ ] Bölüm sonu yönlendirmesi, ilerleme kaydı
- [ ] Ekran boyutuna göre doğru genişlik varyantı (`srcset`)

## Blok E: Koruma ve kilit
- [ ] Okurken kısa ömürlü imzalı URL, hotlink koruması
- [ ] Bölüm kilidi altyapısı (zamanlı açılış; jeton Faz 8’de)

## Blok F: Keşfet
- [ ] Eser türü seçimi (webtoon/manhua) ve tür-özel keşfet rafları
- [ ] Kapak oranı ve kart tasarımı görsel türlere uyarlanır

## Kabul kriterleri
- [ ] 60 görsellik bölüm mobilde akıcı açılıyor (LCP ve kayma hedefleri tutuyor)
- [ ] Yüklenen bölüm birkaç dakika içinde işlenip yayına hazır oluyor
- [ ] Virüslü veya bozuk dosya reddediliyor
- [ ] İmzasız veya süresi dolmuş görsel URL’si çalışmıyor

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-5-webtoon-manhua/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`.
