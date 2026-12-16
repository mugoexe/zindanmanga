import type { Prisma } from "@/generated/prisma/client";
import { slugify } from "@/lib/slug";

// Yalnızca geliştirme için, bu proje adına yazılmış özgün kısa metinler.

interface SampleChapter {
  title: string;
  published: boolean;
  paragraphs: string[];
}

interface SampleWork {
  title: string;
  synopsis: string;
  genreSlug: string;
  ageRating: Prisma.WorkUncheckedCreateInput["ageRating"];
  published: boolean;
  tags: string[];
  chapters: SampleChapter[];
}

export const sampleWorks: SampleWork[] = [
  {
    title: "Tuz Haritacısı",
    synopsis:
      "Denizin çekildiği gün, kıyı kasabasının haritaları işe yaramaz hâle gelir. Nehir, babasından kalan pusulayla yeni kıyıyı çizmeye çıkar. Ama tuzun altında, hiçbir haritada görünmeyen bir şehir vardır.",
    genreSlug: "fantastik",
    ageRating: "GENERAL",
    published: true,
    tags: ["harita", "deniz", "kayıp şehir", "yolculuk"],
    chapters: [
      {
        title: "Çekilen Deniz",
        published: true,
        paragraphs: [
          "Deniz, salı sabahı gitti. Kimse gidişini görmedi; balıkçılar ağlarını toplamaya indiğinde kayıklar çamurun üstünde yan yatmıştı.",
          "Nehir önce sesi fark etti. Daha doğrusu, sesin olmayışını. On yedi yıldır penceresinin altında duyduğu o ağır soluk kesilmişti.",
          "“Geri döner,” dedi fırıncı, ekmekleri her zamanki gibi dizerken. “Deniz bu, nereye gidecek?”",
          "Nehir cevap vermedi. Babasının çekmecesinden pirinç pusulayı çıkardı. İbre kuzeyi göstermiyordu. Ufuktaki beyaz çizgiyi, denizin ardında bıraktığı tuzu gösteriyordu.",
        ],
      },
      {
        title: "Beyaz Yol",
        published: true,
        paragraphs: [
          "Tuz, ayağının altında kar gibi gıcırdıyordu. Her yüz adımda bir duruyor, defterine kısa bir çizgi çekiyordu.",
          "Öğleye doğru kasabanın feneri arkasında bir kibrit çöpü kadar kaldı. Önünde ise düzlüğün ortasından yükselen bir şey vardı. Kaya sandı. Yaklaşınca kapı olduğunu anladı.",
          "Kapının çevresinde duvar yoktu. Tokmağı ise yeni parlatılmış gibiydi.",
        ],
      },
      {
        title: "Kapının Öbür Yanı",
        published: false,
        paragraphs: [
          "Merdiven aşağı iniyordu ve basamaklar ıslaktı. Deniz, demek ki, gitmemişti. Yalnızca yer değiştirmişti.",
        ],
      },
    ],
  },
  {
    title: "Son Vapur 23.40",
    synopsis:
      "Her gece aynı vapurda karşılaşan iki yabancı, birbirlerine yalnızca yalan söyleyeceklerine söz verir.",
    genreSlug: "romantik",
    ageRating: "AGE_13",
    published: false,
    tags: ["şehir", "yavaş aşk"],
    chapters: [
      {
        title: "İlk Yalan",
        published: false,
        paragraphs: [
          "“Ben astronotum,” dedi kadın, çayına iki şeker atarken. Adam başını salladı. “Ben de vapurun kaptanıyım. Şu an mola verdim.”",
        ],
      },
    ],
  },
];

function toDocument(paragraphs: string[]) {
  return {
    type: "doc",
    content: paragraphs.map((text) => ({
      type: "paragraph",
      content: [{ type: "text", text }],
    })),
  };
}

export function toWorkData(
  authorId: string,
  work: SampleWork,
  now: Date,
): Prisma.WorkCreateInput {
  const publishedAt = work.published ? now : null;
  return {
    author: { connect: { id: authorId } },
    genre: { connect: { slug: work.genreSlug } },
    title: work.title,
    slug: slugify(work.title),
    synopsis: work.synopsis,
    ageRating: work.ageRating,
    status: work.published ? "PUBLISHED" : "DRAFT",
    originalConfirmedAt: now,
    publishedAt,
    tags: {
      create: work.tags.map((name, position) => ({
        position,
        tag: {
          connectOrCreate: {
            where: { slug: slugify(name) },
            create: { slug: slugify(name), name },
          },
        },
      })),
    },
    chapters: {
      create: work.chapters.map(({ title, published, paragraphs }, index) => ({
        number: index + 1,
        title,
        status: published ? "PUBLISHED" : "DRAFT",
        publishedAt: published ? now : null,
        wordCount: paragraphs.join(" ").split(/\s+/).length,
        text: { create: { content: toDocument(paragraphs) } },
      })),
    },
  };
}
