# Faz 2: Novel çekirdeği, yazma + okuma (4-6 hafta)

**Hedef:** Bir kullanıcı eser yazıp yayınlasın, bir başkası okuyup kaldığı yerden devam etsin.
**Önkoşul:** Faz 1 bitti.
**Referans:** reference/evren-mvp.html (akış ve ekranlar).

## Blok A: Veri modeli
- [x] Prisma: `Work`, `Genre`, `Tag`, `WorkTag`, `Chapter`, `ChapterText`, `ChapterVersion`, `ReadingProgress`, `LibraryItem`
- [x] Migrasyon ve tür/etiket seed’i

## Blok B: Eser oluşturma (stüdyo)
- [x] Depolama soyutlaması (`lib/storage.ts`): yerelde SeaweedFS, üretimde R2/S3
- [x] Eser formu: ad, tür, özet, etiketler (en fazla 10), yaş sınıfı, içerik uyarıları
- [x] Kapak yükleme (boyut ve tür kontrolü)
- [x] Özgün eser onayı kutusu (zorunlu)
- [x] Eserlerim listesi, düzenleme, silme (yumuşak)

## Blok C: Bölüm editörü
- [ ] TipTap editör: temel biçimlendirme, bölüm ayracı
- [ ] Otomatik kayıt (800 ms debounce) ve kayıt durumu göstergesi
- [ ] Sürüm geçmişi (`ChapterVersion`) ve geri yükleme
- [ ] Kelime sayısı
- [ ] .txt ve .docx içe aktarma (sunucu tarafında)
- [ ] Taslak / yayınla / zamanlı yayın (BullMQ ile zamanlı iş)
- [ ] Sunucuda HTML temizleme (izin listesi)

## Blok D: Eser sayfası
- [ ] Kapak, özet, etiketler, bölüm listesi, yazar kutusu
- [ ] ISR + yayında yeniden doğrulama (revalidate)
- [ ] Meta etiketleri (başlık, açıklama, Open Graph)

## Blok E: Novel okuyucu
- [ ] Yazı boyutu, font, satır aralığı, tema (açık/sepya/koyu)
- [ ] Önceki/sonraki bölüm, ilerleme çubuğu
- [ ] Kaldığın yerden devam (kaydırma konumu)
- [ ] Yaş kapısı (yaş sınıfı yüksek eserlerde)

## Blok F: Kütüphane ve ilerleme
- [ ] Kütüphaneye ekle/çıkar, “devam ettiklerim” listesi
- [ ] İlerleme senkronu: Redis’e yaz, DB’ye toplu aktar

## Blok G: Yazar sayfası
- [ ] `/yazar/[kullanici]`: profil, eserler
- [ ] Stüdyo özet paneli (eser sayısı, görüntülenme)

## Kabul kriterleri
- [ ] Uçtan uca senaryo: kayıt, eser oluştur, bölüm yaz, yayınla, başka hesapla oku, kaldığın yerden devam et (Playwright)
- [ ] Zamanlı yayın çalışıyor
- [ ] Editör çıktısında script/HTML enjeksiyonu denemesi etkisiz
- [x] Başkasının eserini düzenleme denemesi reddediliyor

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`.

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-2-novel-cekirdegi/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```
