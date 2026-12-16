# Claude Code ile Zindan’ı geliştirme rehberi (sıfırdan)

Bu rehber Claude Code’u hiç kullanmamış biri için yazıldı. Resmi dokümandan doğrulanan bilgiler ve benim önerilerim ayrı belirtildi. Komutlar ve limitler zamanla değişebilir, şüphede resmi dokümana bak (sondaki kaynaklar).

## 1. Neye abone oluyorsun

- Pro planı, Claude’u (web, masaüstü, mobil) ve Claude Code’u tek abonelikte verir.
- Pro’da beş saatlik bir oturum limiti ve haftalık bir limit var. Claude sohbeti ve Claude Code **aynı limiti paylaşır**.
- Limit dolarsa seçenekler: kullanım kredisini açmak, Max planına geçmek ya da limitin sıfırlanmasını beklemek.
- Bu projenin Pro’ya sığıp sığmayacağını önceden bilemeyiz. İlk hafta `/usage` ile ölç. Bu rehberin amacı aynı limitle daha çok iş çıkarmak.
- Ortamında `ANTHROPIC_API_KEY` değişkeni tanımlıysa Claude Code abonelik yerine API’den ücretlendirir. Tanımlı olmasın.

## 2. Kurulum (biri yeter)

1. **Claude Desktop (önerilen):** indir, Pro hesabınla giriş yap, “Code” sekmesini aç, proje klasörünü seç. Ayrıca kurulum gerekmez.
2. **Terminal:** resmi dokümandaki quickstart’a göre kur, sonra proje klasöründe `claude` yaz.
3. **VS Code / Cursor / JetBrains eklentisi:** aynı Claude hesabıyla giriş yap.

## 3. İlk 15 dakika

1. proje klasörünü aç, `git init` yap, ilk commit’i at (paket dosyalarıyla).
2. Claude Code’u o klasörde başlat.
3. Alttaki izin modunu kontrol et (bölüm 5). İlk günler Manual veya acceptEdits öneririm.
4. README’deki ilk promptu yapıştır.
5. Claude’un planını oku, anlamadığın yeri sor, sonra onayla.

## 4. Komut kartı

| Komut | Ne yapar | Ne zaman kullan |
|---|---|---|
| `/clear` | Yeni oturum başlatır, bağlamı temizler | Her blok bitince, ilgisiz işe geçerken |
| `/compact <talimat>` | Konuşmayı özetler, ne korunacağını söyleyebilirsin | Aynı oturumda devam etmek zorundaysan |
| `/usage` | Oturum ve plan kullanımını, hangi davranışın ne kadar yediğini gösterir | Günde bir kez, ve limit yaklaşınca |
| `/context` | Bağlamı neyin doldurduğunu gösterir | Oturum şişince |
| `/model` | Model seçimi | İş türüne göre (bölüm 7) |
| `/effort` | Düşünme seviyesi | Basit işlerde düşür |
| `/plan` veya `Shift+Tab` | Plan moduna geçer | Her bloğun başında |
| `Esc` | Çalışan işi durdurur | Yanlış yöne gidiyorsa hemen |
| `Esc Esc` veya `/rewind` | Konuşmayı ve kodu önceki noktaya döndürür | Hatalı bir değişiklikten sonra |
| `/resume` | Önceki oturuma döner | `/clear` sonrası geri dönmek istersen |
| `/mcp` | MCP sunucularını gösterir, kapatır | Kullanmadıklarını kapat |
| `/usage-credits` | Kullanım kredisini yönetir | Limit sık doluyorsa |
| `/rate-limit-options` | Limit dolunca seçenekleri açar | Limit dolduğunda |

## 5. İzin modları

Claude Code dosya düzenlemeden veya komut çalıştırmadan önce sana sorabilir. Bunu izin modu belirler. `Shift+Tab` ile modlar arasında geçersin, durum çubuğunda aktif mod yazar. Desktop’ta mod seçici istem kutusunun altındadır.

| Mod | Ne yapar |
|---|---|
| Manual (default) | Dosya düzenleme ve komutların çoğunda sorar |
| acceptEdits | Dosya düzenlemelerini ve mkdir, mv, cp gibi basit dosya komutlarını sormadan yapar, diğer komutları sorar |
| plan | Önce okur ve plan yazar, onayına kadar düzenleme yapmaz |
| auto | Sorular yerine bir sınıflandırıcı model eylemleri denetler |
| bypassPermissions | Neredeyse hiçbir şeyi sormaz |

**Önerim:**
- Her bloğun başı: **plan**.
- Plan onaylandıktan sonra: **acceptEdits** (değişiklikleri sonradan `git diff` ile görürsün).
- **auto** modu dokümanda “güvenlik garantisi vermez” diye uyarılıyor. Yeni sürümlerde terminal ve VS Code’da başlangıç modu olabiliyor, o yüzden ilk günlerde durum çubuğuna bak ve Manual ya da acceptEdits’e geç. Desktop’ta ilk mesajdan önce mod seçiciyi kontrol et.
- **bypassPermissions**’ı gerçek bilgisayarında kullanma. Yalnızca izole ortamlar (kapsayıcı, sanal makine) içindir.

## 6. Faz döngüsü (her blok için)

1. **Temiz başla:** `/clear`.
2. **Planla:** plan modunda, ilgili TODO bloğunu söyle. Örnek prompt aşağıda.
3. **Planı oku:** yanlış varsayım varsa düzelttir. `Ctrl+G` ile planı kendi editöründe de düzenleyebilirsin. Sonra onayla.
4. **Uygula:** yanlış yöne gidiyorsa `Esc` ile durdur, gerekirse `/rewind`.
5. **Doğrula:** çalıştır, tıkla, test et. Hata varsa yalnızca ilgili hata satırlarını yapıştır.
6. **Kapat:** Claude `docs/PROGRESS.md`’yi güncellesin, sen `git commit` at.
7. **Temizle:** `/clear` ve sıradaki bloğa geç.

Kural: **bir blok = bir oturum**. Bir fazın bütün bloklarını tek oturuma doldurma.

Standart prompt:
```
Plan modunda başla. CLAUDE.md ve docs/PROGRESS.md’yi oku.
phases/<faz-klasörü>/TODO.md içinde Blok <X> için 5-8 maddelik plan çıkar,
onayımı bekle. Onaydan sonra uygula, çalıştır/test et, PROGRESS.md’yi güncelle,
commit mesajı öner. Başka bloğa geçme.
```

## 7. Token ve limit kuralları

Claude Code her istekte konuşmanın tamamını gönderir. Oturum uzadıkça her mesaj pahalanır. Aşağıdakiler öncelik sırasına göredir.

1. **Her blok sonunda `/clear`.** Eski bağlam her yeni mesajda yeniden işlenir. Bu en büyük tasarruf.
2. **Uzun molada oturumu bırakma, `/clear` ile kapat.** Mola uzayınca önbellek soğur ve dönüşteki ilk mesaj bütün bağlamı yeniden işler.
3. **Plan modu kullan.** Yanlış yöne gidip işi baştan yaptırmak, planı okumaktan çok daha pahalı.
4. **Spesifik yaz.** “Girişteki doğrulamayı ekle” iyi, “siteyi geliştir” kötü (Claude her yeri tarar).
5. **Tek blok, tek prompt.** Büyük işi küçük, test edilebilir parçalara böl.
6. **Doğrulama hedefi ver.** “Bitince şu testi çalıştır ve yalnızca başarısızları göster” de.
7. **Erken müdahale et.** Yanlış gidişi gördüğün anda `Esc`.
8. **Modeli işe göre seç.** Resmi doküman, karmaşık çok adımlı işte güçlü modeli, hafif ve net işte daha ucuz Sonnet’i öneriyor. Pro’da hangi modellerin açık olduğunu `/model` ekranında göreceksin. Basit işlerde `/effort` ile düşünme seviyesini düşür (düşünme token’ları da limitten yer).
9. **CLAUDE.md kısa kalsın.** Her oturumda yüklenir, doküman 200 satırın altını öneriyor. Bu pakette yaklaşık 50 satır. Uzun talimatları faz TODO’larında tut ve gerektiğinde okut.
10. **Büyük çıktıyı sınırla.** Test ve log çıktısının tamamını değil, hata satırlarını göster.
11. **Kullanmadığın MCP sunucularını kapat** (`/mcp`).
12. **İleri seviye:** test çalıştırma veya uzun doküman okuma gibi gürültülü işleri alt ajanlara (subagent) devredebilirsin, böylece ana konuşma şişmez.
13. **Ölç.** `/usage` hangi davranışın limitinin çoğunu yediğini ve ne değiştirmen gerektiğini gösterir.

## 7.1 Bu projeye özel tasarruf

- Faz 0’ın büyük kısmı (isim, politika, wireframe) kod değil. Bunları Claude Code’da değil, normal sohbette yap.
- Yasal metin taslakları (Faz 4, 7, 8) ve içerik/pazarlama işleri sohbette de yazdırılabilir. Kod yazmayan işlerle limiti yeme.
- Görsel ve tasarım denemelerini önce `reference/evren-mvp.html` gibi küçük bir prototipte yap, gerçek projeye bitmiş kararı taşı.
- Aynı hatayı üç kez düzelttirme. Üçüncüden önce `/clear`, hatayı ve ilgili dosyayı temiz oturumda yeniden anlat.

## 8. Limit dolunca

- Mesaj hangi limite takıldığını ve ne zaman sıfırlanacağını söyler. Pro’da haftalık limit, hesabına atanmış sabit bir saatte sıfırlanır.
- Seçenekler: `/usage-credits` ile kredi, `/rate-limit-options`, bekleme, ya da Max planı.
- Bekleme süresinde kod dışı işlere geç: wireframe, yasal metin taslağı, yazar edinimi, içerik hazırlığı. Platformun asıl başarısı zaten buna bağlı.

## 9. Prompt örnekleri

**İyi:**
```
Plan modunda: phases/phase-2-novel-cekirdegi/TODO.md Blok C (TipTap editör).
Sadece stüdyodaki bölüm düzenleme sayfasını yap. Otomatik kayıt 800 ms debounce.
Sunucuda HTML temizleme. Bitince ilgili Vitest testlerini çalıştır, yalnızca
başarısız olanları göster.
```
**Kötü:** “Novel sitesini yap.” “Editörü iyileştir.”

**Hata ayıklama:**
```
Bu test başarısız: <yalnızca ilgili 15 satır>. Sebebi bul, en küçük düzeltmeyi yap,
testi tekrar çalıştır.
```

## 10. Sık hatalar

- Bütün fazı tek oturumda yapmaya çalışmak.
- CLAUDE.md’ye her şeyi yazmak.
- Commit atmadan büyük değişikliğe girmek (git, `/rewind`’dan bağımsız en sağlam geri dönüş yolu).
- `.env` dosyasını commit etmek.
- Silme, sıfırlama, force push komutlarını okumadan onaylamak.
- Claude’un yazdığı yasal metni hukukçuya göstermeden yayınlamak.
- Mağazada telifli karakter ürünü satmak.

## 11. Güvenlik alışkanlıkları

- `.gitignore` içinde `.env` olduğunu ilk gün kontrol et.
- Ödeme ve depolama için önce test/sandbox anahtarlarıyla çalış.
- Giriş (auth), ödeme ve dosya yükleme bloklarında Claude’un kodunu kendin de oku. Kontrol listesi: ARCHITECTURE.md bölüm 8.
- Yıkıcı komut onayı gelirse komutu tam oku.

## Kaynaklar

- Pro/Max planıyla Claude Code: https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan
- Maliyet ve token tasarrufu: https://code.claude.com/docs/en/costs
- İzin modları ve plan modu: https://code.claude.com/docs/en/permission-modes
