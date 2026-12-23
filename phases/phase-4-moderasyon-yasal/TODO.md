# Faz 4: Moderasyon, admin, yasal (2-3 hafta) → BETA LANSMANI

**Hedef:** Platform dışarıya açılabilecek güvenlikte ve hukuki hazırlıkta olsun.
**Önkoşul:** Faz 3 bitti.
**Not:** Yasal metinleri Claude taslak olarak yazar, **yayına almadan önce hukukçu onaylamalı**. Metin taslaklarını normal sohbette yazdırmak limiti korur.

## Blok A: Rapor ve moderasyon
- [x] Prisma: `Report`, `ModerationAction`
- [x] “Rapor et” butonu (eser, bölüm, yorum, kullanıcı) ve neden listesi
- [x] Moderatör kuyruğu: karar (kaldır, uyar, reddet), not
- [x] Uyarı → susturma → ban kademeleri, itiraz formu

## Blok B: Admin paneli
- [x] Dashboard: kayıt, aktif kullanıcı, açık rapor sayısı
- [x] Kullanıcı ve rol yönetimi, eser yönetimi
- [x] Tür/etiket yönetimi, duyurular, öne çıkarma
- [x] `AuditLog` ile hassas işlemlerin kaydı
- [x] Admin için 2FA ve IP kısıtı

## Blok C: Otomatik koruma
- [x] Yasaklı kelime ve basit spam filtresi (yorum ve eser metadatası)
- [x] Yeni yazarın ilk bölümü için onay modu (ayarlanabilir)
- [x] Reşit olmayan kişi içeren cinsel içeriğe karşı kurallar ve anında kaldırma akışı

## Blok D: Telif akışı
- [x] Telif bildirim formu (`CopyrightClaim`), kanıt alanı
- [x] Hızlı kaldırma ve yazara bildirim akışı
- [x] Tekrarlayan ihlalde hesap kapatma politikası

## Blok E: Yasal sayfalar ve KVKK
- [x] Aydınlatma metni, gizlilik politikası, çerez bildirimi ve bandı
- [x] Kullanım şartları ve içerik kuralları
- [x] Hesap silme tam akışı ve veri dışa aktarma
- [x] Saklama ve imha politikası
- [x] VERBİS eşiğini KVKK sitesinden kontrol et (karar: kayıt gerekli mi)

## Blok F: Güvenlik ve dayanıklılık
- [x] ARCHITECTURE.md bölüm 8 kontrol listesinin tamamı
- [x] Bağımlılık taraması, rate limit testi
- [x] Günlük DB yedeği ve **geri yükleme tatbikatı**
- [x] k6 ile novel okuma yük testi

## Blok G: Beta hazırlığı
- [x] Onboarding sayfası, SSS, e-posta şablonları
- [ ] Staging ve production ortamı, alan adı, SSL, Cloudflare (dosyalar ve docs/DEPLOY.md hazır, yerelde denendi; sunucu, DNS ve anahtarlar proje sahibinde)
- [ ] 20-30 yazarla birebir görüşme listesi, 3-5 özgün başlangıç eseri hazır (şablon ve kontrol listesi docs/BETA.md; görüşmeler proje sahibinde)

## Kabul kriterleri
- [x] Rapor → karar → kaldırma akışı uçtan uca çalışıyor (tests/e2e/moderation.spec.ts: yorum ve eser; ret, kaldırma, bildirim, itiraz, geri getirme)
- [ ] Yasal sayfalar yayında ve hukukçu onaylı (hukukçu paketi hazır: docs/LEGAL.md ve `pnpm legal:export`; boşluklar ve hukukçu onayı proje sahibinde)
- [x] Yedekten geri dönüş denendi ve belgelendi
- [ ] Güvenlik kontrol listesi tamam, yük testi hedefi karşılandı (kontrol listesi 23.12.2026'da yeniden denetlendi, docs/SECURITY.md; kalan: canlıda Authenticated Origin Pulls ve güvenlik duvarı, staging'de k6 hedefi)

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`. **v0.5 beta duyurusu.**

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-4-moderasyon-yasal/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```
