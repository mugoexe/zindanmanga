import type { Role } from "@/generated/prisma/enums";

export type Person = {
  username: string;
  name: string;
  role: keyof typeof Role;
  bio?: string;
  /** Yaşını onaylamış: +18 eseri görebilir. */
  adult?: boolean;
  /** Demo panelinde yazan açıklama. */
  shows: string;
};

// Uydurma kişiler. E-postaları <kullanıcı adı>@example.com.
export const people: Person[] = [
  {
    username: "okur_bir",
    name: "Zeynep Okur",
    role: "READER",
    bio: "Vapurda okuyanlardan.",
    adult: true,
    shows:
      "Premium okur: kütüphane, seri, rozet, cüzdan, siparişler, bildirimler",
  },
  {
    username: "okur_iki",
    name: "Emre Sayfa",
    role: "READER",
    adult: true,
    shows: "Ücretli bölüm açmamış okur: jetonla açma, sepet ve ödeme denemesi",
  },
  {
    username: "mina",
    name: "Mina",
    role: "READER",
    shows: "Yaşını onaylamamış okur: +18 eser kapısı",
  },
  {
    username: "deniz_yazar",
    name: "Deniz Tuzcu",
    role: "AUTHOR",
    bio: "Deniz kenarında haritalar ve yalanlar yazıyorum.",
    adult: true,
    shows: "Yazar: stüdyo, zamanlanmış ve ücretli bölüm, sürümler, kazanç",
  },
  {
    username: "ada_cizer",
    name: "Ada Çizer",
    role: "AUTHOR",
    bio: "Kediler, balıklar ve kâğıt kuşlar çiziyorum.",
    adult: true,
    shows: "Çizer: webtoon, manga ve manhua sayfaları",
  },
  {
    username: "kerem_kalem",
    name: "Kerem Kalem",
    role: "AUTHOR",
    bio: "Gizem, korku ve arada bir uzay.",
    adult: true,
    shows: "Yazar: ödeme talebi, moderasyon kararı ve itiraz",
  },
  {
    username: "selin_kurgu",
    name: "Selin Kurgu",
    role: "AUTHOR",
    bio: "Mahalle hikâyeleri.",
    adult: true,
    shows: "Yazar: gençlik ve komedi eserleri",
  },
  {
    username: "yeni_kalem",
    name: "Yeni Kalem",
    role: "AUTHOR",
    shows: "Yeni yazar: ilk bölümü moderatör onayı bekliyor",
  },
  {
    username: "yonetici",
    name: "Yönetici",
    role: "ADMIN",
    adult: true,
    shows: "Yönetim: kullanıcılar, mağaza, siparişler, ödemeler, mutabakat",
  },
  {
    username: "moderator",
    name: "Moderatör",
    role: "MODERATOR",
    adult: true,
    shows: "Moderasyon: şikâyet, onay, telif ve itiraz kuyrukları",
  },
  {
    username: "editor",
    name: "Editör",
    role: "EDITOR",
    adult: true,
    shows: 'Editör: eser sayfasında "Editör seçimine ekle", ana sayfa rafı',
  },
  {
    username: "magazaci",
    name: "Mağaza Sorumlusu",
    role: "SHOP_MANAGER",
    adult: true,
    shows: "Mağaza: ürün, stok, sipariş, kargo ve iade",
  },
  {
    username: "elif_okur",
    name: "Elif",
    role: "READER",
    adult: true,
    shows: "Okur: herkese açık liste, 40 günlük seri",
  },
  { username: "can_t", name: "Can T.", role: "READER", shows: "Okur" },
  {
    username: "reklam_hesabi",
    name: "Reklam Hesabı",
    role: "READER",
    shows: "Şikâyet edilen ve geçici susturulan hesap",
  },
];

export const STAFF_ROLES = ["ADMIN", "MODERATOR", "EDITOR", "SHOP_MANAGER"];
export const emailOf = (username: string) => `${username}@example.com`;
