# Faz 0: Hazırlık (yaklaşık 1 hafta)

**Hedef:** Kararlar netleşmiş, repo, CI ve yerel ortam hazır, ekranlar çizilmiş.
**Önkoşul:** Yok.
**Not:** Blok A ve D kod değildir. Bunları Claude Code’da değil, normal sohbette yap. Claude Code’u yalnızca B ve C için kullan, limit boşa gitmesin.

## Blok A: Kararlar (sohbette)
- [ ] Alan adı (domain) kararı (proje adı: Zindan)
- [ ] TÜRKPATENT marka sorgusu
- [ ] Renk paleti ve tipografi (başlangıç referansı: reference/evren-mvp.html)
- [ ] İçerik politikası taslağı (yalnızca özgün/izinli eser, +18 kuralları, yasak içerikler)
- [ ] Yaş politikası kararı (kayıt için minimum yaş, +18 kilidi) ve hukukçuya soru listesi

## Blok B: Repo
- [ ] GitHub’da repo oluştur (herkese açık), `main` + `feature/*` dal kuralı
- [x] `.gitignore` (node_modules, .env, .next, dist) ve boş `.env.example`
- [x] Bu paketin dosyalarını repoya koy, ilk commit
- [x] `docs/PROGRESS.md` ilk güncelleme

## Blok C: Yerel ortam ve CI
- [x] Node LTS ve pnpm kurulumu doğrula
- [x] `docker-compose.yml`: PostgreSQL + Redis (ve yerel depolama için SeaweedFS)
- [ ] GitHub Actions: lint, tip kontrolü, test (dosya hazır, push sonrası yeşil olduğu görülecek)
- [x] README’ye “nasıl çalıştırılır” bölümü

## Blok D: Wireframe (sohbette veya kağıtta)
- [ ] Ekran listesi: ana sayfa, keşfet, eser sayfası, novel okuyucu, stüdyo (eser listesi, editör), kütüphane, hesap, admin
- [ ] Mobil ve masaüstü için kaba düzen (Figma, kağıt ya da prototip)
- [ ] Prototipte beğenmediğin yerlerin listesi

## Kabul kriterleri
- [ ] Repo çalışır, CI yeşil
- [x] Docker ile PostgreSQL ve Redis ayağa kalkıyor
- [ ] Wireframe ve politika taslağı onaylı

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`.

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-0-hazirlik/TODO.md Blok B ve C için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, PROGRESS.md’yi güncelle, commit mesajı öner.
```
