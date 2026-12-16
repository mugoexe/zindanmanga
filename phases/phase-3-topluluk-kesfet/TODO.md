# Faz 3: Topluluk ve keşfet (3-4 hafta)

**Hedef:** Okurlar etkileşsin, eserleri bulabilsin, yazarlar geri bildirim alsın.
**Önkoşul:** Faz 2 bitti.

## Blok A: Yorumlar
- [x] Prisma: `Comment`, `Reaction`
- [x] Eser ve bölüm yorumları, yanıt (tek seviye), düzenleme ve silme
- [x] Spoiler etiketi, beğeni
- [x] Rate limit ve basit spam kontrolü

## Blok B: Puan ve inceleme
- [x] `Rating`: 1-5 puan, isteğe bağlı inceleme, kullanıcı başına bir puan
- [x] Ortalama puanı eser sayfasında göster (cache’li)

## Blok C: Takip ve bildirimler
- [ ] `Follow` (yazar ve eser), `Notification`
- [ ] Yeni bölüm, yorum yanıtı, yeni takipçi bildirimleri (site içi)
- [ ] E-posta özeti (BullMQ ile, kullanıcı ayarıyla kapatılabilir)
- [ ] Bildirim ayarları sayfası

## Blok D: Keşfet ve arama
- [ ] Filtreler: tür, etiket, durum, bölüm sayısı, yaş sınıfı
- [ ] Sıralama: popülerlik, yenilik, puan; cursor tabanlı sayfalama
- [ ] Arama: PostgreSQL full-text + trigram (başlık, özet, etiket, yazar)
- [ ] URL’de filtre durumu (paylaşılabilir bağlantılar)

## Blok E: Ana sayfa
- [ ] Raflar: haftalık popüler, yeni, tamamlananlar, editör seçimi
- [ ] Raflar Redis’te kısa süreli cache’lenir
- [ ] “Devam et” rafı (giriş yapmış kullanıcı)

## Blok F: Küçük eklentiler (isteğe bağlı)
- [ ] Rozetler ve okuma serisi
- [ ] Herkese açık okuma listeleri
- [ ] Profil sayfasında etkinlik özeti

## Kabul kriterleri
- [ ] Yeni bölüm yayınlanınca takipçiye bildirim gidiyor
- [ ] Filtre + arama + sıralama 1000 eserlik test verisinde hızlı (liste sorgusu p95 < 300 ms)
- [x] Yorum ve puanlarda kullanıcı başına kuralları ihlal etmek mümkün değil
- [ ] N+1 sorgu yok (Prisma log ile kontrol)

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`.

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-3-topluluk-kesfet/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```
