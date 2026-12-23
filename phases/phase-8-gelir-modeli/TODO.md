# Faz 8: Gelir modeli ve yazar ekonomisi (3-4 hafta)

**Hedef:** Platformun ve yazarların gelir akışı.
**Önkoşul:** Faz 7 bitti.
**Önemli:** Yazarlara ödeme yapmak (pazaryeri modeli) hukuki ve finansal olarak karmaşıktır (alt üye işyeri, vergi, fatura). Başlangıçta manuel ve küçük ölçekli tut, otomasyonu hukuki yapı kurulunca yap. Dijital içerikte (jeton) cayma hakkı istisnası için açık onay ekranı gerekir, hukukçuya teyit ettir.

## Blok A: Cüzdan ve jeton
- [x] Prisma: `Wallet`, `WalletTx` (çift yazımı önleyen, değiştirilemez hareket kaydı)
- [x] Jeton satın alma (Faz 7 ödeme altyapısıyla)
- [x] Bakiye ve hareket geçmişi sayfası

## Blok B: Kilitli ve erken erişim bölümler
- [x] Yazar bölüm fiyatı/kilit ayarı, zamanlı ücretsiz açılış
- [x] Jetonla bölüm açma, açılan bölümlerin kalıcı erişimi
- [x] Sunucu tarafı erişim kontrolü (istemci gizlemesine güvenme)

## Blok C: Bahşiş
- [x] Okurdan yazara bahşiş, mesaj, bildirim
- [x] Platform komisyonu ayarı

## Blok D: Premium üyelik (isteğe bağlı)
- [x] Reklamsız okuma, rozet, ek özellikler
- [x] Abonelik durumu ve yenileme akışı

## Blok E: Yazar kazanç paneli
- [x] Kazanç özeti (bahşiş, kilitli bölüm), dönem filtresi
- [x] Manuel ödeme (payout) talebi ve admin onay akışı
- [x] Mutabakat raporu (platform geliri, yazar payı, bekleyen)

## Blok F: Reklam (isteğe bağlı)
- [ ] Reklam alanları, +18 içerikte reklam kuralları
- [ ] Reklamsız (premium) kullanıcıya gösterme

## Kabul kriterleri
- [x] Jeton al, bölüm aç, yazar panelinde kazanç görünür
- [x] Mutabakat raporu bakiyelerle tutuyor (kayıp/çift kayıt yok)
- [x] Yetkisiz kullanıcı kilitli bölüm içeriğine API’den erişemiyor

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-8-gelir-modeli/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`.
