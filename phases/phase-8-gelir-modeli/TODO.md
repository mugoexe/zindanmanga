# Faz 8: Gelir modeli ve yazar ekonomisi (3-4 hafta)

**Hedef:** Platformun ve yazarların gelir akışı.
**Önkoşul:** Faz 7 bitti.
**Önemli:** Yazarlara ödeme yapmak (pazaryeri modeli) hukuki ve finansal olarak karmaşıktır (alt üye işyeri, vergi, fatura). Başlangıçta manuel ve küçük ölçekli tut, otomasyonu hukuki yapı kurulunca yap. Dijital içerikte (jeton) cayma hakkı istisnası için açık onay ekranı gerekir, hukukçuya teyit ettir.

## Blok A: Cüzdan ve jeton
- [ ] Prisma: `Wallet`, `WalletTx` (çift yazımı önleyen, değiştirilemez hareket kaydı)
- [ ] Jeton satın alma (Faz 7 ödeme altyapısıyla)
- [ ] Bakiye ve hareket geçmişi sayfası

## Blok B: Kilitli ve erken erişim bölümler
- [ ] Yazar bölüm fiyatı/kilit ayarı, zamanlı ücretsiz açılış
- [ ] Jetonla bölüm açma, açılan bölümlerin kalıcı erişimi
- [ ] Sunucu tarafı erişim kontrolü (istemci gizlemesine güvenme)

## Blok C: Bahşiş
- [ ] Okurdan yazara bahşiş, mesaj, bildirim
- [ ] Platform komisyonu ayarı

## Blok D: Premium üyelik (isteğe bağlı)
- [ ] Reklamsız okuma, rozet, ek özellikler
- [ ] Abonelik durumu ve yenileme akışı

## Blok E: Yazar kazanç paneli
- [ ] Kazanç özeti (bahşiş, kilitli bölüm), dönem filtresi
- [ ] Manuel ödeme (payout) talebi ve admin onay akışı
- [ ] Mutabakat raporu (platform geliri, yazar payı, bekleyen)

## Blok F: Reklam (isteğe bağlı)
- [ ] Reklam alanları, +18 içerikte reklam kuralları
- [ ] Reklamsız (premium) kullanıcıya gösterme

## Kabul kriterleri
- [ ] Jeton al, bölüm aç, yazar panelinde kazanç görünür
- [ ] Mutabakat raporu bakiyelerle tutuyor (kayıp/çift kayıt yok)
- [ ] Yetkisiz kullanıcı kilitli bölüm içeriğine API’den erişemiyor

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-8-gelir-modeli/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`.
