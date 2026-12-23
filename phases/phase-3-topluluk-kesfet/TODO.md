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
- [x] `Follow` (yazar ve eser), `Notification`
- [x] Yeni bölüm, yorum yanıtı, yeni takipçi bildirimleri (site içi)
- [x] E-posta özeti (BullMQ ile, kullanıcı ayarıyla kapatılabilir)
- [x] Bildirim ayarları sayfası

## Blok D: Keşfet ve arama
- [x] Filtreler: tür, etiket, durum, bölüm sayısı, yaş sınıfı
- [x] Sıralama: popülerlik, yenilik, puan; cursor tabanlı sayfalama
- [x] Arama: PostgreSQL trigram (full-text yerine, bkz. PROGRESS kararları) (başlık, özet, etiket, yazar)
- [x] URL’de filtre durumu (paylaşılabilir bağlantılar)

## Blok E: Ana sayfa
- [x] Raflar: haftalık popüler, yeni, tamamlananlar, editör seçimi
- [x] Raflar kısa süreli cache’lenir (Redis yerine Next.js önbelleği, bkz. PROGRESS kararları)
- [x] “Devam et” rafı (giriş yapmış kullanıcı)

## Blok F: Küçük eklentiler (isteğe bağlı)
- [x] Rozetler ve okuma serisi
- [x] Herkese açık okuma listeleri
- [x] Profil sayfasında etkinlik özeti

## Kabul kriterleri
- [x] Yeni bölüm yayınlanınca takipçiye bildirim gidiyor
- [x] Filtre + arama + sıralama 1000 eserlik test verisinde hızlı (liste sorgusu p95 < 300 ms)
- [x] Yorum ve puanlarda kullanıcı başına kuralları ihlal etmek mümkün değil
- [x] N+1 sorgu yok (tests/integration/query-count.test.ts) (Prisma log ile kontrol)

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`.

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-3-topluluk-kesfet/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```
