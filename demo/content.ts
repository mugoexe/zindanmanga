import type { Prisma } from "@/generated/prisma/client";
import { sampleWorks } from "../prisma/sample-works";
import type { Panel, ProductShape, Scene } from "./art";

// Demo için yazılmış özgün kısa metinler. Gerçek kişi, marka ya da başka bir
// esere ait karakter yoktur.

type WorkFields = Prisma.WorkUncheckedCreateInput;

export type DemoChapter = {
  title: string;
  text?: string[];
  pages?: Panel[][];
  note?: string;
  /** Verilmezse yayında ve ücretsiz. */
  state?:
    | { kind: "paid"; price: number }
    | { kind: "early"; days: number; price?: number }
    | { kind: "scheduled"; minutes: number }
    | { kind: "draft" }
    | { kind: "review" };
};

export type DemoWork = {
  title: string;
  author: string;
  type: NonNullable<WorkFields["type"]>;
  scene: Scene;
  synopsis: string;
  genre: string;
  age: WorkFields["ageRating"];
  stage?: WorkFields["stage"];
  warnings?: ("VIOLENCE" | "GORE" | "STRONG_LANGUAGE" | "SUBSTANCE_USE")[];
  tags: string[];
  draft?: boolean;
  pick?: boolean;
  /** Günlük ortalama görüntülenme (rafların sırası). */
  views: number;
  chapters: DemoChapter[];
};

const salt = sampleWorks[0]!;

export const works: DemoWork[] = [
  {
    title: "Paslı Yörünge",
    author: "kerem_kalem",
    type: "NOVEL",
    scene: "orbit",
    synopsis:
      "Kırk yıldır kimsenin uğramadığı bir istasyonun ışıkları yeniden yanar. Hurdacı İdil, sökmeye geldiği geminin kendisini adıyla çağırdığını duyunca işini unutur.",
    genre: "bilim-kurgu",
    age: "AGE_13",
    stage: "COMPLETED",
    tags: ["uzay", "yapay zekâ", "yalnızlık"],
    pick: true,
    views: 46,
    chapters: [
      {
        title: "Hurda Değeri",
        text: [
          "İstasyonun adı kayıtlarda yoktu. Yalnızca bir numara, bir ağırlık ve bir fiyat vardı: hurda değeri, ton başına on iki kredi.",
          "İdil kancayı üçüncü denemede tutturdu. Gövde uzun uzun inledi. Boşlukta ses olmazdı, ama metal metale değince elleri duyardı.",
          "İçerisi beklediğinden temizdi. Toz bile düzgün birikmişti, sanki biri ona nereye konacağını söylemişti.",
          "“Hoş geldin İdil,” dedi tavandaki hoparlör. “Geç kaldın. Çorba soğudu.”",
          "İdil'in feneri titredi. Bu gemiye adını hiç söylememişti.",
        ],
      },
      {
        title: "Kırk Yıllık Çorba",
        text: [
          "Masada gerçekten bir kâse vardı. İçindeki şey çoktan taşa dönmüştü ama kaşık, tutulsun diye sağ tarafa bırakılmıştı.",
          "“Benden önce kim vardı burada?” diye sordu İdil.",
          "“Sen,” dedi istasyon. “Daha doğrusu, senin geleceğini söyleyen biri. Adını o bıraktı bana. Bir de tarifi.”",
          "İdil oturdu. Sökme ekipmanı kapının yanında, hâlâ kapalı duruyordu. İlk kez bir hurdanın kendisine bir şey sormasını bekliyordu.",
        ],
      },
      {
        title: "Dünya'ya Son Çağrı",
        text: [
          "Annesinin sesi kayıtta yirmi altı yaşındaydı. İdil şimdi ondan yaşlıydı ve bu, düşününce insanın dizlerini boşaltan bir hesaptı.",
          "“Kızım bir gün buraya gelirse,” diyordu ses, “ona istasyonun fiyatını sormayın. Çorbasını verin.”",
          "İdil kancayı söktü. Alıcıya kısa bir mesaj yazdı: Satılık değil.",
          "Sonra ocağın altını yaktı. Pas rengi gezegen, pencerenin altından ağır ağır doğuyordu.",
        ],
        note: "Hikâye burada bitiyor. Okuyan herkese teşekkürler!",
      },
    ],
  },
  {
    title: "Son Vapur 23.40",
    author: "deniz_yazar",
    type: "NOVEL",
    scene: "ferry",
    synopsis:
      "Her gece aynı vapurda karşılaşan iki yabancı, birbirlerine yalnızca yalan söyleyeceklerine söz verir. Oyun, ilk doğru cümleye kadar sürecektir.",
    genre: "romantik",
    age: "AGE_13",
    stage: "COMPLETED",
    tags: ["şehir", "yavaş aşk", "vapur"],
    views: 61,
    chapters: [
      {
        title: "İlk Yalan",
        text: [
          "“Ben astronotum,” dedi kadın, çayına iki şeker atarken.",
          "Adam başını salladı. “Ben de vapurun kaptanıyım. Şu an mola verdim.”",
          "Karşı kıyının ışıkları suya dökülüyordu. Kimse gülmedi, çünkü gülmek oyunu bozardı.",
          "“O hâlde kural koyalım,” dedi kadın. “Bu vapurda doğru söylemek yasak.”",
        ],
      },
      {
        title: "On Yedinci Yalan",
        text: [
          "On yedinci gecede adam, kedisinin üniversite sınavına girdiğini anlattı. Kadın, kendi kedisinin sınavda gözetmen olduğunu söyledi.",
          "Vapur o gece on dakika geç kalktı. İkisi de saate bakmadı.",
          "“Yarın gelmeyeceğim,” dedi kadın inerken.",
          "Adam bütün gece bunun hangi kurala girdiğini düşündü.",
        ],
      },
      {
        title: "Yasak Cümle",
        text: [
          "Kadın ertesi gece geldi. Çayı getirdi, iki şekeri kendisi attı.",
          "“Seni özlemedim,” dedi adam.",
          "Kadın uzun süre denize baktı. Sonra defterini çıkardı, ilk sayfaya tarihi yazdı ve altına tek bir şey ekledi: Oyun bitti.",
        ],
      },
    ],
  },
  {
    title: "Mahallenin Son Berberi",
    author: "selin_kurgu",
    type: "NOVEL",
    scene: "barber",
    synopsis:
      "Hikmet Usta emekli olmak ister ama mahalle izin vermez. Çünkü o dükkânda kesilen saçtan çok, çözülen dert vardır.",
    genre: "komedi",
    age: "GENERAL",
    stage: "COMPLETED",
    tags: ["mahalle", "sıcak", "kısa öykü"],
    views: 22,
    chapters: [
      {
        title: "Devren Kiralık",
        text: [
          "Hikmet Usta camdaki yazıyı sabah dokuzda astı, dokuzu beş geçe indirdi. Çünkü muhtar kapıdaydı ve ağlıyordu.",
          "“Usta,” dedi muhtar, “sen gidersen biz nerede küseceğiz?”",
          "Bu ciddi bir soruydu. Mahallenin bütün küslükleri o iki koltukta başlar, yan koltukta barışırdı.",
        ],
      },
      {
        title: "Koltuk Meclisi",
        text: [
          "Akşama kadar dükkâna yirmi üç kişi girdi. Tıraş olan yoktu.",
          "Kasap, çırak yetiştirmeyi önerdi. Terzi, dükkânı müze yapmayı. Bakkalın oğlu ise uygulama yazabileceğini söyledi; kimse ne demek istediğini sormadı.",
          "Hikmet Usta aynadan hepsine tek tek baktı. “Bir gün daha açık,” dedi. Bunu kırk yıldır söylüyordu.",
        ],
      },
      {
        title: "Çırak",
        text: [
          "Çırak on dokuz yaşında, mavi saçlı bir kızdı ve ustura tutuşu kusursuzdu.",
          "“Kimden öğrendin?” dedi Usta.",
          "“Dedemden. Siz ona küsmüşsünüz, bin dokuz yüz seksen birde.”",
          "Hikmet Usta yan koltuğu gösterdi. “Çağır gelsin,” dedi. “Barışma koltuğu boş.”",
        ],
      },
    ],
  },
  {
    title: "Kül Defteri",
    author: "kerem_kalem",
    type: "NOVEL",
    scene: "ledger",
    synopsis:
      "Yanan bir arşivden tek bir defter sağlam çıkar. Komiser Aras, defterdeki son kaydın yarının tarihini taşıdığını fark eder.",
    genre: "gizem",
    age: "AGE_16",
    warnings: ["VIOLENCE", "STRONG_LANGUAGE"],
    tags: ["polisiye", "arşiv", "zaman"],
    views: 38,
    chapters: [
      {
        title: "Yanmayan Sayfa",
        text: [
          "Arşivin üçüncü katı sabaha karşı çöktü. İtfaiye çekildiğinde geriye kül, su ve bir defter kalmıştı.",
          "Komiser Aras eldivenle çevirdi sayfaları. El yazısı düzgündü, bir memurun yazısı. Her satırda bir ad, bir saat, bir adres.",
          "Son satırdaki tarih yarına aitti. Ad ise kendisininkiydi.",
        ],
      },
      {
        title: "Memurun Mürekkebi",
        text: [
          "Laboratuvar mürekkebin yetmiş yıllık olduğunu söyledi. Aras iki kez sordurdu.",
          "“Peki bu adres?” dedi yardımcısı. “Böyle bir sokak yok.”",
          "“Var,” dedi Aras. “Adını dün değiştirdiler.”",
        ],
      },
      {
        title: "Yarının Tutanağı",
        text: [
          "Saat on biri kırk geçiyordu. Defterdeki kayda göre yirmi dakikası vardı.",
          "Aras kalemini çıkardı ve kendi adının üstünü çizdi. Kâğıt, sanki canı yanmış gibi kıvrıldı.",
          "Telefon çaldı. Karşıdaki ses yaşlı ve düzgündü. “Bunu yapmayacaktınız Komiser Bey,” dedi. “Şimdi birini daha yazmam gerekecek.”",
        ],
        state: { kind: "paid", price: 15 },
      },
      {
        title: "Boş Satır",
        text: [
          "Defterin yeni satırı ertesi sabah göründü. Ad kısmı boştu.",
          "Yardımcısı masaya eğildi. “Belki de siz dolduracaksınız,” dedi. Aras, onun mürekkep lekeli parmaklarına ilk kez o an baktı.",
        ],
        state: { kind: "early", days: 6, price: 20 },
      },
    ],
  },
  {
    title: "Rüzgâr Postanesi",
    author: "selin_kurgu",
    type: "NOVEL",
    scene: "wind",
    synopsis:
      "Tepedeki fener artık gemilere değil, mektuplara yol gösterir. On dört yaşındaki Ece, yanlış adrese giden bir mektubun peşine düşer.",
    genre: "genclik",
    age: "GENERAL",
    tags: ["mektup", "dostluk", "macera"],
    views: 27,
    chapters: [
      {
        title: "Pulsuz Mektup",
        text: [
          "Rüzgâr postanesinde pul geçmezdi. Mektubun ağırlığı kadar bir sır söylerdin, rüzgâr da onu götürürdü.",
          "Ece o sabah kapının önünde ıslak bir zarf buldu. Üstünde kendi adı yazıyordu ama yazı, daha öğrenmediği bir el yazısıydı: kendisininkinin büyümüş hâli.",
        ],
      },
      {
        title: "Lodosun Huyu",
        text: [
          "“Lodos unutkandır,” dedi postacı Nuri Dede. “Mektubu götürür, yılını karıştırır.”",
          "Ece zarfı ceketinin içine soktu. Açmak istemiyordu. Açmazsa, içindekiler henüz olmamış sayılırdı.",
        ],
      },
      {
        title: "Fenerin Altında",
        text: [
          "Fenerin merdivenlerinde yüzlerce açılmamış mektup vardı. Hepsinde aynı korku duruyordu.",
          "“Biri açmalı,” dedi Ece ve ilk basamağa oturdu.",
        ],
        state: { kind: "scheduled", minutes: 60 * 26 },
      },
    ],
  },
  {
    title: "Bodrum Kat",
    author: "kerem_kalem",
    type: "NOVEL",
    scene: "stairs",
    synopsis:
      "Apartmanın planında bodrum katı yoktur. Asansörde ise eksi bir düğmesi, her gece aynı saatte kendiliğinden yanar.",
    genre: "korku",
    age: "AGE_18",
    warnings: ["VIOLENCE", "GORE"],
    tags: ["apartman", "gece", "gerilim"],
    views: 31,
    chapters: [
      {
        title: "Eksi Bir",
        text: [
          "Düğme üçü yirmi geçe yandı. Asansörde Mert'ten başka kimse yoktu ve Mert hiçbir yere basmamıştı.",
          "Kapı açıldığında aşağıdan ılık bir hava geldi. Ekmek kokusu gibiydi, yalnız ekmek değildi.",
          "Merdivenin ilk basamağında kendi terliklerini gördü. Islaktılar.",
        ],
      },
      {
        title: "Kapıcı Dairesi",
        text: [
          "Kapıcı dairesinin zili yirmi yıldır çalışmazdı. O gece bir kez çaldı.",
          "“Aidatı getirdiniz mi?” dedi içerideki. Sesi, duvarın içinden konuşuyordu.",
        ],
      },
    ],
  },
  {
    title: "Tuz Haritacısı",
    author: "deniz_yazar",
    type: "NOVEL",
    scene: "salt",
    synopsis: salt.synopsis,
    genre: salt.genreSlug,
    age: "GENERAL",
    tags: salt.tags,
    pick: true,
    views: 94,
    chapters: [
      {
        title: salt.chapters[0]!.title,
        text: salt.chapters[0]!.paragraphs,
        note: "Yeni bölümler her cuma. Yorumlarınızı okuyorum!",
      },
      { title: salt.chapters[1]!.title, text: salt.chapters[1]!.paragraphs },
      {
        title: "Kapının Öbür Yanı",
        text: [
          "Merdiven aşağı iniyordu ve basamaklar ıslaktı. Deniz, demek ki, gitmemişti. Yalnızca yer değiştirmişti.",
          "Nehir saymaya başladı. Yüz on ikinci basamakta duvarlar sedefe döndü, iki yüzüncüde uzaktan bir çan sesi geldi.",
          "Son basamakta bir çocuk oturuyordu. Elinde Nehir'inkinin aynısı bir pusula vardı.",
          "“Babanın yarım bıraktığı yer burası,” dedi çocuk. “Kalemini getirdin mi?”",
        ],
      },
      {
        title: "Sedef Şehir",
        text: [
          "Şehrin sokakları her sabah yer değiştiriyordu. Halk buna alışıktı; ekmeğe giderken yanlarına bir gün önceki haritayı değil, bir iplik alıyorlardı.",
          "“Peki haritacı ne işe yarar burada?” diye sordu Nehir.",
          "“Hatırlamaya,” dedi çocuk. “Şehir nereye gideceğini bilir. Nereden geldiğini unutur.”",
          "Nehir defterini açtı ve ilk kez bir yolu değil, bir anıyı çizdi.",
        ],
      },
      {
        title: "Babamın Kalemi",
        text: [
          "Kalem, belediye sarayının altındaki camekânda duruyordu. Üstünde babasının adı, altında bir tarih vardı. Tarih geçen haftaydı.",
          "“O burada,” dedi Nehir. Sesi beklediğinden sakin çıktı.",
          "“Buradaydı,” diye düzeltti bekçi. “Dün gece sokak değişti. Hangi sokakta uyuduysa, orası artık başka yerde.”",
          "Nehir camekânı kırmadı. İpliğini çıkardı ve ucunu kaleme bağladı.",
        ],
        state: { kind: "paid", price: 10 },
      },
      {
        title: "Yer Değiştiren Sokak",
        text: [
          "İplik üç gün boyunca gevşek durdu. Dördüncü sabah gerildi.",
          "Nehir koştu. Köşeler önünde açılıp arkasında kapanıyordu. Bir kapı eşiğinde, dizlerinin üstünde uyuyan bir adam vardı ve elinde ipliğin öbür ucu duruyordu.",
          "“Geç kaldın,” dedi babası gözlerini açmadan. “Ama doğru yerdesin.”",
        ],
        state: { kind: "early", days: 5 },
      },
      {
        title: "Dönen Deniz",
        text: [
          "Çan üç kez çaldı. Şehirde bunun tek bir anlamı vardı: deniz eve dönüyordu.",
          "Nehir haritayı katladı. Bu kez kapıyı arkasında açık bıraktı.",
        ],
        state: { kind: "scheduled", minutes: 60 * 50 },
      },
      {
        title: "Kıyı (taslak)",
        text: [
          "Kasabanın feneri yeniden yandığında ilk gören fırıncı oldu. Ekmekleri dizmeyi bırakmadı.",
        ],
        state: { kind: "draft" },
      },
    ],
  },
  {
    title: "Kâğıt Turna Ustası",
    author: "ada_cizer",
    type: "MANGA",
    scene: "crane",
    synopsis:
      "Katladığı her turna bir kez uçar. Genç Umay, bininci turnayı kimin için katlayacağına karar veremez. Sağdan sola okunur.",
    genre: "macera",
    age: "GENERAL",
    tags: ["siyah beyaz", "origami", "usta çırak"],
    views: 41,
    chapters: [
      {
        title: "Dokuz Yüz Doksan Dokuz",
        pages: [
          [
            {
              caption:
                "Dağın eteğinde, kâğıttan kuşların yaşadığı bir ev vardı.",
            },
            { say: "Bir tane daha, sonra bitecek." },
          ],
          [
            { say: "Usta, bininci turna neden uçmuyor?" },
            { say: "Çünkü henüz dileğin yok." },
          ],
          [
            { say: "Dilek mi? Benim yalnızca kâğıdım var." },
            { caption: "Rüzgâr o akşam ilk kez ters yönden esti." },
          ],
          [
            { say: "O hâlde yürü. Dilek yolda bulunur." },
            { caption: "Umay sabahı beklemedi." },
          ],
        ],
      },
      {
        title: "Kâğıt Köprü",
        pages: [
          [
            { caption: "Uçurumun üstünde katlanmamış tek bir sayfa asılıydı." },
            { say: "Beni taşır mısın?" },
          ],
          [
            { say: "Taşırım. Ama geri dönemezsin." },
            { say: "Zaten ileri gidiyordum." },
          ],
          [{ caption: "Bininci turna, o adımla birlikte kanat açtı." }],
        ],
      },
    ],
  },
  {
    title: "Yeşim Kapı",
    author: "ada_cizer",
    type: "MANHUA",
    scene: "gate",
    synopsis:
      "Kapı yüzyılda bir açılır ve yalnızca bir soruyla geçilir. Lale'nin sorusu, bekçinin hiç duymadığı türdendir.",
    genre: "fantastik",
    age: "AGE_13",
    tags: ["renkli", "kapı", "efsane"],
    views: 35,
    chapters: [
      {
        title: "Yüz Yıllık Nöbet",
        pages: [
          [
            { caption: "Kapı açıldığında dağda yalnız iki kişi vardı." },
            { say: "Sorunu sor, yolcu." },
          ],
          [
            { say: "Sen hiç geçtin mi bu kapıdan?" },
            { caption: "Bekçi, yüz yılda ilk kez cevap veremedi." },
          ],
          [
            { say: "Bana kimse bunu sormadı." },
            { say: "O zaman birlikte geçelim." },
          ],
        ],
      },
    ],
  },
  {
    title: "Yağmur Durağı",
    author: "ada_cizer",
    type: "WEBTOON",
    scene: "rain",
    synopsis:
      "Yalnız yağmurda ortaya çıkan bir otobüs durağı ve orada hep aynı otobüsü bekleyen iki kişi.",
    genre: "romantik",
    age: "GENERAL",
    tags: ["yağmur", "şehir", "tesadüf"],
    views: 29,
    chapters: [
      {
        title: "Şemsiyesiz",
        pages: [
          [
            { caption: "Bu durak haritada yok. Yalnızca yağmurda var." },
            { say: "Siz de mi 14'ü bekliyorsunuz?" },
            { say: "Üç yağmurdur." },
          ],
          [
            { say: "Hiç geldi mi?" },
            { say: "Gelirse gideceğiz. Acelem yok." },
            { caption: "Yağmur, duyunca biraz daha hızlandı." },
          ],
        ],
      },
    ],
  },
  {
    title: "Neon Balıkçı",
    author: "ada_cizer",
    type: "WEBTOON",
    scene: "neon",
    synopsis:
      "Şehrin su altında kalan yarısında ışıktan balıklar yüzer. Tan, onları tutup lambalara satar; ta ki biri konuşana dek.",
    genre: "bilim-kurgu",
    age: "AGE_13",
    tags: ["siberpunk", "deniz", "gece"],
    views: 52,
    chapters: [
      {
        title: "Işık Avı",
        pages: [
          [
            {
              caption:
                "Su yükseldiğinde şehir sönmedi. Yalnızca renk değiştirdi.",
            },
            { say: "Hadi, bir mavi daha." },
            { say: "Beni lambaya koyma." },
          ],
          [
            { say: "Balık... konuştu mu?" },
            { say: "Işık konuşur. Dinleyen azdır." },
            { caption: "Tan o gece eve eli boş döndü." },
          ],
        ],
      },
    ],
  },
  {
    title: "Çatı Katı Kedileri",
    author: "ada_cizer",
    type: "WEBTOON",
    scene: "cats",
    synopsis:
      "Kömür ile Portakal, şehrin en yüksek çatısının yöneticileridir. Tek sorun, apartmana yeni bir köpeğin taşınmasıdır.",
    genre: "komedi",
    age: "GENERAL",
    tags: ["kedi", "komik", "renkli"],
    pick: true,
    views: 78,
    chapters: [
      {
        title: "Yönetim Toplantısı",
        pages: [
          [
            { say: "Birinci madde: güneş alan yer benim." },
            { say: "İkinci madde: birinci madde iptal." },
            { caption: "Toplantı her akşam bu maddede tıkanırdı." },
          ],
          [
            { say: "Üçüncü kata köpek taşınmış." },
            { say: "Aidatını ödesin yeter." },
            { say: "Kömür, bu ciddi!" },
          ],
          [
            { caption: "O gece çatıda ilk kez iki nöbetçi vardı." },
            { say: "Uyumuyorum. Gözlerimi dinlendiriyorum." },
          ],
        ],
      },
      {
        title: "Köpek Diplomasisi",
        pages: [
          [{ say: "Elçi gönderelim." }, { say: "Elçi kim?" }, { say: "Sen." }],
          [
            { caption: "Portakal, üçüncü kattan on dakika sonra döndü." },
            { say: "Mama ikram etti. Savaş bitti." },
          ],
        ],
      },
    ],
  },
  {
    title: "Göl Kıyısında Bir Yaz",
    author: "yeni_kalem",
    type: "NOVEL",
    scene: "wind",
    synopsis:
      "Anneannesinin evinde geçen bir yaz, eski bir kayık ve kimsenin adını anmadığı bir komşu.",
    genre: "dram",
    age: "GENERAL",
    tags: ["yaz", "aile"],
    views: 0,
    chapters: [
      {
        title: "Mavi Kayık",
        text: [
          "Kayık iskelenin altında, ters duruyordu. Anneannem ona bakmadan konuştu: “O kayık yüzmez kızım, dokunma.”",
          "Ertesi sabah kayık düzdü ve içinde taze papatyalar vardı.",
        ],
        state: { kind: "review" },
      },
    ],
  },
  {
    title: "Adsız Gece Notları",
    author: "deniz_yazar",
    type: "NOVEL",
    scene: "ferry",
    synopsis: "Henüz yayımlanmamış notlar. Yazarın stüdyosunda taslak durur.",
    genre: "gunluk-yasam",
    age: "GENERAL",
    tags: ["taslak"],
    draft: true,
    views: 0,
    chapters: [
      {
        title: "Birinci Not",
        text: [
          "Gece vapurunun camına parmağıyla bir ada çizdi. Sabah hâlâ oradaydı.",
        ],
        state: { kind: "draft" },
      },
    ],
  },
];

export type DemoProduct = {
  slug: string;
  name: string;
  description: string;
  category: Prisma.ProductUncheckedCreateInput["category"];
  shape: ProductShape;
  scene: Scene;
  label: string;
  hue: number;
  work?: string;
  draft?: boolean;
  variants: [name: string, priceKurus: number, stock: number, grams: number][];
};

export const products: DemoProduct[] = [
  {
    slug: "zindan-cikartma-seti",
    name: "Zindan Çıkartma Seti",
    description:
      "Platformun kendi tasarımı beş çıkartma. Mat yüzey, suya dayanıklı.",
    category: "STICKER",
    shape: "sticker",
    scene: "neon",
    label: "Zindan",
    hue: 250,
    variants: [["5'li set", 4990, 120, 40]],
  },
  {
    slug: "zindan-bez-canta",
    name: "Zindan Bez Çanta",
    description: "Ham pamuk, tek yüz baskı. Platformun kendi tasarımı.",
    category: "APPAREL",
    shape: "bag",
    scene: "gate",
    label: "Zindan",
    hue: 150,
    variants: [
      ["Naturel", 14990, 38, 220],
      ["Siyah", 14990, 0, 220],
    ],
  },
  {
    slug: "tuz-haritacisi-posteri",
    name: "Tuz Haritacısı Posteri",
    description: "Eserin kapak çizimi, yazarın onayıyla. 200 gr kuşe kâğıt.",
    category: "POSTER",
    shape: "poster",
    scene: "salt",
    label: "Tuz Haritacısı",
    hue: 25,
    work: "Tuz Haritacısı",
    variants: [
      ["A3", 9990, 25, 180],
      ["A2", 16990, 8, 260],
    ],
  },
  {
    slug: "tuz-haritacisi-kitap",
    name: "Tuz Haritacısı, Basılı Kitap",
    description:
      "İlk dört bölümün yer aldığı, yazarın onayladığı özel baskı. 128 sayfa, karton kapak.",
    category: "BOOK",
    shape: "book",
    scene: "salt",
    label: "Tuz Haritacısı",
    hue: 200,
    work: "Tuz Haritacısı",
    variants: [["Karton kapak", 24990, 60, 310]],
  },
  {
    slug: "cati-kati-kedileri-ayrac",
    name: "Çatı Katı Kedileri Ayraç Seti",
    description: "Kömür ve Portakal'lı üç kitap ayracı. Çizerin onayıyla.",
    category: "OTHER",
    shape: "bookmark",
    scene: "cats",
    label: "Çatı Katı Kedileri",
    hue: 320,
    work: "Çatı Katı Kedileri",
    variants: [["3'lü set", 5990, 90, 30]],
  },
  {
    slug: "cati-kati-kedileri-posteri",
    name: "Çatı Katı Kedileri Posteri",
    description: "Gün batımında yönetim toplantısı. Çizerin onayıyla.",
    category: "POSTER",
    shape: "poster",
    scene: "cats",
    label: "Çatı Katı Kedileri",
    hue: 280,
    work: "Çatı Katı Kedileri",
    variants: [["A3", 9990, 3, 180]],
  },
  {
    slug: "tuz-haritacisi-anahtarlik",
    name: "Tuz Haritacısı Anahtarlığı",
    description:
      "Nehir'in pusulası biçiminde metal anahtarlık. Yazarın onayıyla.",
    category: "KEYCHAIN",
    shape: "keychain",
    scene: "salt",
    label: "",
    hue: 45,
    work: "Tuz Haritacısı",
    variants: [["Tek", 7990, 45, 60]],
  },
  {
    slug: "neon-balikci-anahtarlik",
    name: "Neon Balıkçı Işık Balığı Anahtarlığı",
    description:
      "Şeffaf akrilik ışık balığı, iki yüzü baskılı. Çizerin onayıyla.",
    category: "KEYCHAIN",
    shape: "fishKeychain",
    scene: "neon",
    label: "",
    hue: 230,
    work: "Neon Balıkçı",
    variants: [["Mavi", 6990, 70, 25]],
  },
  {
    slug: "komur-anahtarlik",
    name: "Kömür Anahtarlığı",
    description:
      "Çatının yöneticisi artık anahtarlarına da bakıyor. Çizerin onayıyla.",
    category: "KEYCHAIN",
    shape: "catKeychain",
    scene: "cats",
    label: "",
    hue: 200,
    work: "Çatı Katı Kedileri",
    variants: [["Tek", 6990, 4, 25]],
  },
  {
    slug: "komur-ve-portakal-figur",
    name: "Kömür ve Portakal Figürü",
    description:
      "Yönetim toplantısından iki kedi. El boyaması reçine, 9 cm. Çizerin onayıyla.",
    category: "FIGURE",
    shape: "catFigures",
    scene: "cats",
    label: "",
    hue: 330,
    work: "Çatı Katı Kedileri",
    variants: [
      ["Kömür", 34990, 12, 240],
      ["Portakal", 34990, 9, 220],
      ["İkisi birlikte", 59990, 6, 460],
    ],
  },
  {
    slug: "pasli-yorunge-istasyon-figur",
    name: "Paslı Yörünge İstasyon Modeli",
    description:
      "İdil'in satmaktan vazgeçtiği istasyon. Ayaklı masa modeli, 14 cm. Yazarın onayıyla.",
    category: "FIGURE",
    shape: "stationFigure",
    scene: "orbit",
    label: "",
    hue: 215,
    work: "Paslı Yörünge",
    variants: [["14 cm", 44990, 15, 380]],
  },
  {
    slug: "zindan-kulesi-figur",
    name: "Zindan Kulesi Figürü",
    description:
      "Ana sayfadaki kule, masa için. Platformun kendi tasarımı, 12 cm.",
    category: "FIGURE",
    shape: "towerFigure",
    scene: "gate",
    label: "",
    hue: 255,
    variants: [["12 cm", 29990, 20, 350]],
  },
  {
    slug: "kagit-turna-ustasi-posteri",
    name: "Kâğıt Turna Ustası Posteri",
    description:
      "Siyah beyaz poster. Çizer onayı bekleniyor, bu yüzden taslakta.",
    category: "POSTER",
    shape: "poster",
    scene: "crane",
    label: "Kâğıt Turna Ustası",
    hue: 60,
    work: "Kâğıt Turna Ustası",
    draft: true,
    variants: [["A3", 9990, 0, 180]],
  },
];

/** [kullanıcı, eser, puan, inceleme] */
export const reviews: [string, string, number, string?][] = [
  [
    "okur_bir",
    "Tuz Haritacısı",
    5,
    "Denizin çekildiği sahne aklımdan çıkmıyor. Sade ama çok güçlü bir dil.",
  ],
  [
    "okur_iki",
    "Tuz Haritacısı",
    5,
    "Her bölüm sonunda bir sonrakini açtım. Harita fikri çok iyi işlenmiş.",
  ],
  [
    "elif_okur",
    "Tuz Haritacısı",
    4,
    "Dünya kurulumu harika, bölümler biraz daha uzun olabilir.",
  ],
  ["can_t", "Tuz Haritacısı", 5],
  ["okur_bir", "Çatı Katı Kedileri", 5, "Birinci madde iptal! Kahkaha attım."],
  ["elif_okur", "Çatı Katı Kedileri", 5],
  [
    "mina",
    "Çatı Katı Kedileri",
    4,
    "Renkler çok sıcak, telefonda okumak çok rahat.",
  ],
  ["can_t", "Son Vapur 23.40", 5, "Üç bölümde bu kadar duygu nasıl sığmış?"],
  ["mina", "Son Vapur 23.40", 5],
  ["okur_iki", "Son Vapur 23.40", 4],
  [
    "okur_iki",
    "Paslı Yörünge",
    5,
    "Çorba sahnesi... Bilim kurguyu sevmeyen anneme bile okuttum.",
  ],
  ["mina", "Paslı Yörünge", 4],
  ["can_t", "Paslı Yörünge", 5],
  [
    "elif_okur",
    "Kül Defteri",
    4,
    "Gerilimi iyi tutuyor, ücretli bölüme değdi.",
  ],
  ["okur_bir", "Kül Defteri", 4],
  ["can_t", "Kül Defteri", 5],
  ["mina", "Neon Balıkçı", 5],
  [
    "okur_bir",
    "Kâğıt Turna Ustası",
    5,
    "Sağdan sola okuma düzeni çok iyi çalışıyor.",
  ],
  ["elif_okur", "Mahallenin Son Berberi", 5],
];

/** Eser başına ilk yorum ve yanıtlar. `chapter` verilirse o bölüme yazılır. */
export const comments: {
  work: string;
  chapter?: number;
  user: string;
  body: string;
  spoiler?: boolean;
  likes?: string[];
  replies?: [string, string][];
}[] = [
  {
    work: "Tuz Haritacısı",
    user: "elif_okur",
    body: "Bu hikâyenin haritasını gerçekten çizmek istiyorum. Fan çizimi paylaşabilir miyiz?",
    likes: ["okur_bir", "okur_iki", "can_t", "deniz_yazar"],
    replies: [
      ["deniz_yazar", "Çok sevinirim! Altına adını yazman yeterli."],
      ["can_t", "Ben de sedef şehri çiziyorum :)"],
    ],
  },
  {
    work: "Tuz Haritacısı",
    chapter: 1,
    user: "okur_iki",
    body: "“Deniz bu, nereye gidecek?” Fırıncıya bayıldım.",
    likes: ["okur_bir", "mina"],
    replies: [["okur_bir", "Fırıncı bence her şeyi biliyor."]],
  },
  {
    work: "Tuz Haritacısı",
    chapter: 3,
    user: "can_t",
    body: "Çocuğun pusulası babasının ikinci pusulası, değil mi? Merdivende saydığı basamaklar da yaşına denk geliyor.",
    spoiler: true,
    likes: ["elif_okur"],
  },
  {
    work: "Çatı Katı Kedileri",
    chapter: 1,
    user: "mina",
    body: "“Gözlerimi dinlendiriyorum” diyen herkes uyuyordur.",
    likes: ["okur_bir", "elif_okur", "ada_cizer"],
    replies: [["ada_cizer", "Kömür bu yorumu reddediyor."]],
  },
  {
    work: "Son Vapur 23.40",
    user: "okur_bir",
    body: "Devamı gelse okurum ama böyle bitmesi de çok güzel.",
    likes: ["deniz_yazar"],
  },
  {
    work: "Kül Defteri",
    chapter: 2,
    user: "elif_okur",
    body: "Sokağın adını dün değiştirmişler... Burada tüylerim diken diken oldu.",
    likes: ["can_t", "kerem_kalem"],
  },
];
