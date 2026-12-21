import type { NextRequest } from "next/server";
import { PageStatus, UserStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { pageFileKey } from "@/lib/page-segments";
import { getObject } from "@/lib/storage";
import { pageCacheTags } from "@/server/cdn";
import { checkPagePath } from "@/server/page-urls";

const TYPES = { webp: "image/webp", avif: "image/avif" } as const;

const refuse = (status: number) =>
  new Response(null, { status, headers: { "cache-control": "no-store" } });

/**
 * Görsel bölüm sayfaları. Adres kısa ömürlüdür ve bölümün görünürlüğü
 * denetlenerek verilir (bkz. signPages). Yalnızca işlenmiş dosya adları
 * kabul edilir: taranmamış özgün yüklemeler (yuklemeler/) buradan okunamaz.
 */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/api/pages/[page]/[file]">,
): Promise<Response> {
  // Başka sitelerin sayfaya gömmesi (hotlink). Adres bar ve uygulama içi
  // istekler "same-origin" ya da "none" gelir.
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return refuse(403);
  }
  const { page, file } = await params;
  const key = pageFileKey(page, file);
  if (!key) return refuse(404);

  const now = Date.now();
  const { searchParams } = request.nextUrl;
  const expires = searchParams.get("e");
  const check = checkPagePath(
    `${page}/${file}`,
    expires,
    searchParams.get("s"),
    now,
  );
  if (check !== "ok") return refuse(403);

  // Kaldırılan, gizlenen ya da silinen içerik imzası sürse de verilmez.
  const visible = await db.chapterPage.findFirst({
    where: {
      id: page,
      status: PageStatus.READY,
      chapter: {
        deletedAt: null,
        hiddenAt: null,
        work: {
          deletedAt: null,
          hiddenAt: null,
          author: { status: UserStatus.ACTIVE, deletedAt: null },
        },
      },
    },
    select: { chapterId: true, chapter: { select: { workId: true } } },
  });
  const body = visible ? await getObject(key) : null;
  if (!visible || !body) return refuse(404);

  const maxAge = Math.max(0, Math.floor(Number(expires) - now / 1000));
  const extension = file.endsWith(".avif") ? "avif" : "webp";
  return new Response(body, {
    headers: {
      "content-type": TYPES[extension],
      "x-content-type-options": "nosniff",
      // CDN de tarayıcı da imza süresince saklar, sonra adres geçersizdir.
      "cache-control": `public, max-age=${maxAge}, immutable`,
      "cache-tag": pageCacheTags(visible.chapter.workId).join(","),
    },
  });
}
