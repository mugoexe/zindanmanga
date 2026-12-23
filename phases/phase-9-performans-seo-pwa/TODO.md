# Faz 9: Performans, SEO, PWA, sertleştirme (2-3 hafta)

**Hedef:** Büyümeye hazır, hızlı, bulunabilir ve dayanıklı platform.
**Önkoşul:** Faz 8 bitti (ya da Faz 6 sonrası, ihtiyaca göre öne çekilebilir).

## Blok A: Performans
- [ ] k6 yük testi: okuma, keşfet, arama, ödeme akışı (betik hazır: tests/load/yuk.js; k6 kurulup çalıştırılacak)
- [x] Yavaş sorgular için `EXPLAIN`, eksik indeksler
- [x] Cache stratejisi gözden geçirme (ISR süreleri, Redis raflar, CDN kuralları)
- [x] Gerekirse Meilisearch’e arama geçişi (şimdilik gerekmiyor, ölçütler docs/PERFORMANCE.md)

## Blok B: PWA ve çevrimdışı
- [x] Web uygulaması manifestosu ve kurulabilirlik
- [x] İndirilen novel bölümlerini çevrimdışı okuma
- [x] Web push bildirimleri (yeni bölüm): `web-push` 4, `PushSubscription` tablosu, `/hesap/bildirimler` tarayıcı bölümü, duyuruda gönderim (`src/server/push.ts`); anahtarlar `pnpm push:keys`

## Blok C: SEO
- [x] Sitemap, robots, kanonik bağlantılar
- [x] JSON-LD (kitap/eser şeması), Open Graph ve Twitter kartları
- [x] Sayfa başlıkları ve açıklamaları, 404/yönlendirme temizliği

## Blok D: Erişilebilirlik
- [x] WCAG AA denetimi (kontrast, odak, ekran okuyucu etiketleri)
- [x] Klavye ile tam kullanım, hareket azaltma tercihi

## Blok E: Güvenlik turu 2
- [x] Sızma testi kontrol listesi, bağımlılık güncellemeleri (büyük sürümler karar bekliyor: nodemailer 11, TypeScript 7, Prisma 8, @types/node 26)
- [x] Gizli anahtar döndürme prosedürü
- [x] Yönetici ve ödeme uçlarında ek denetim

## Blok F: Operasyon
- [x] İzleme alarmları (hata oranı, gecikme, disk, kuyruk uzunluğu)
- [x] Yedek tatbikatı tekrarı, olay müdahale notu
- [x] Maliyet izleme (depolama, bant genişliği)

## Kabul kriterleri
- [x] Yük testi hedefi karşılandı (ARCHITECTURE.md bölüm 9) (20.12.2026, yerelde: 2 işlem ~12.800 okur, p95 249 ms; staging'de tekrar edilecek)
- [x] Lighthouse >= 90 (mobil), WCAG AA denetimi temiz (23.12.2026: dört sayfada performans 98-100, erişilebilirlik 100; docs/PERFORMANCE.md)
- [x] Alarmlar çalışıyor, yedekten geri dönüş tekrar denendi (yerelde: alarm testleri ve 23.12.2026 tatbikatı geçti; canlıda dış uptime denetimi ve `OPS_ALERT_EMAIL` proje sahibinde)

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-9-performans-seo-pwa/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`. **v2 hedefi.**
