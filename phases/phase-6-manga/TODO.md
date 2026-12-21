# Faz 6: Manga (2-3 hafta)

**Hedef:** Sağdan sola sayfa okuma deneyimi ve ZIP ile toplu bölüm yükleme.
**Önkoşul:** Faz 5 bitti (görsel hattı hazır).

## Blok A: Sayfa okuyucu
- [x] Tek sayfa ve çift sayfa modu
- [x] Sağdan sola (RTL) ve soldan sağa (LTR) yön seçimi, tercih hatırlanır
- [x] Yakınlaştırma, sürükleme, klavye (ok tuşları) ve dokunmatik (kaydırma) kontrol
- [x] Sonraki 2-3 sayfayı önceden yükleme
- [x] Sayfa numarası ve ilerleme kaydı

## Blok B: ZIP içe aktarma
- [ ] Stüdyoda ZIP yükleme, dosya adına göre doğal sıralama
- [ ] Güvenlik: dosya sayısı ve açılmış toplam boyut limiti (zip bomb), yol geçişi (path traversal) engeli, yalnızca görsel uzantıları
- [ ] Mevcut Faz 5 worker hattından geçirme

## Blok C: Tür entegrasyonu
- [ ] Manga/manhua/webtoon için okuyucu modunun eser tipine göre otomatik seçimi
- [ ] Okuyucuda kullanıcı tercihi (sayfa/dikey) geçişi
- [ ] Keşfet filtresinde dört tür

## Kabul kriterleri
- [ ] Telefon ve masaüstünde sayfa çevirme akıcı, yön tercihi hatırlanıyor
- [ ] Zararlı ZIP (zip bomb, `../` yolu) reddediliyor
- [ ] 100 sayfalık ZIP işlenip okunabiliyor

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-6-manga/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`. **v1.0 hedefi.**
