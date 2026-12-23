# Faz 0: Hazırlık (yaklaşık 1 hafta)

**Hedef:** Kararlar netleşmiş, repo, CI ve yerel ortam hazır, ekranlar çizilmiş.
**Önkoşul:** Yok.
**Not:** Blok A ve D kod değildir. Bunları Claude Code’da değil, normal sohbette yap. Claude Code’u yalnızca B ve C için kullan, limit boşa gitmesin.

## Blok A: Kararlar (sohbette)
- [x] Alan adı (domain) kararı (proje adı: Zindan): `zindan.shvazar.com`, staging `staging.zindan.shvazar.com` (docs/DEPLOY.md)
- [ ] TÜRKPATENT marka sorgusu (proje sahibinde; docs/BETA.md bölüm 7)
- [x] Renk paleti ve tipografi (başlangıç referansı: reference/evren-mvp.html): renk değişkenleri `src/app/globals.css`, yazı tipleri Bricolage Grotesque ve okuma için Literata (`src/app/layout.tsx`)
- [x] İçerik politikası taslağı (yalnızca özgün/izinli eser, +18 kuralları, yasak içerikler): `/kurallar` (taslak notuyla; hukukçu incelemesi docs/LEGAL.md)
- [ ] Yaş politikası kararı (kayıt için minimum yaş, +18 kilidi) ve hukukçuya soru listesi (+18 kilidi ve soru listesi hazır: yaş kapısı, docs/LEGAL.md soru 11; kayıt için alt yaş sınırı henüz yok, karar proje sahibinde)

## Blok B: Repo
- [x] GitHub’da repo oluştur (herkese açık), `main` + `feature/*` dal kuralı
- [x] `.gitignore` (node_modules, .env, .next, dist) ve boş `.env.example`
- [x] Bu paketin dosyalarını repoya koy, ilk commit
- [x] `docs/PROGRESS.md` ilk güncelleme

## Blok C: Yerel ortam ve CI
- [x] Node LTS ve pnpm kurulumu doğrula
- [x] `docker-compose.yml`: PostgreSQL + Redis (ve yerel depolama için SeaweedFS)
- [x] GitHub Actions: lint, tip kontrolü, test (gerçek kontroller Faz 1 Blok A ile dolacak)
- [x] README’ye “nasıl çalıştırılır” bölümü

## Blok D: Wireframe (sohbette veya kağıtta)
- [x] Ekran listesi: ana sayfa, keşfet, eser sayfası, novel okuyucu, stüdyo (eser listesi, editör), kütüphane, hesap, admin (hepsi uygulamada: `src/app`)
- [x] Mobil ve masaüstü için kaba düzen (Figma, kağıt ya da prototip): wireframe yerine doğrudan uygulamada; 375 px mobil görünüm e2e ile sınanıyor (`tests/e2e/layout.spec.ts` ve diğerleri), Lighthouse mobil ölçümü docs/PERFORMANCE.md
- [ ] Prototipte beğenmediğin yerlerin listesi (proje sahibinde; staging açılınca)

## Kabul kriterleri
- [x] Repo çalışır, CI yeşil
- [x] Docker ile PostgreSQL ve Redis ayağa kalkıyor
- [ ] Wireframe ve politika taslağı onaylı (onay proje sahibinde)

## Bitiriş
PROGRESS.md güncelle, commit at, `/clear`.

## Başlangıç promptu
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/phase-0-hazirlik/TODO.md Blok B ve C için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, PROGRESS.md’yi güncelle, commit mesajı öner.
```
