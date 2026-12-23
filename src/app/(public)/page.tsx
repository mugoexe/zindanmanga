import type { Metadata } from "next";
import { Tower } from "@/components/brand/tower";
import { Shelf } from "@/components/home/shelf";
import { ButtonLink } from "@/components/ui/button-link";
import { ListedWork } from "@/components/work/listed-work";
import { WorkTile } from "@/components/work/work-grid";
import { getCurrentUser } from "@/lib/session";
import tr from "@/messages/tr.json";
import { getContinueShelf, getShelves } from "@/server/shelves";

const t = tr.home.shelves;

// Başlık ve açıklama kök yerleşimden gelir.
export const metadata: Metadata = { alternates: { canonical: "/" } };

// Raflar önbellekten gelir, "devam et" rafı kişiye özeldir.
export const instant = false;

function Hero() {
  return (
    <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.2fr_1fr]">
      <div>
        <h1 className="text-5xl leading-none font-bold tracking-tighter text-balance sm:text-6xl lg:text-7xl">
          {tr.home.title}
        </h1>
        <p className="mt-6 max-w-lg text-xl text-pretty text-muted-foreground">
          {tr.home.lead}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/kesfet" size="lg">
            {tr.home.explore}
          </ButtonLink>
          <ButtonLink href="/studyo" size="lg" variant="outline">
            {tr.home.write}
          </ButtonLink>
        </div>
      </div>
      <Tower className="mx-auto max-h-[32rem] w-full" />
    </section>
  );
}

export default async function HomePage() {
  const user = await getCurrentUser();
  const [shelves, reading] = await Promise.all([
    getShelves(),
    user ? getContinueShelf(user.id) : [],
  ]);
  const lists = [
    { title: t.picks, works: shelves.picks, href: undefined },
    { title: t.popular, works: shelves.popular, href: "/kesfet" },
    { title: t.newest, works: shelves.newest, href: "/kesfet?sirala=yeni" },
    ...shelves.visual.map(({ type, works }) => ({
      title: t.visual[type],
      works,
      href: `/kesfet?bicim=${type}&sirala=yeni`,
    })),
    {
      title: t.completed,
      works: shelves.completed,
      href: "/kesfet?durum=COMPLETED",
    },
  ].filter(({ works }) => works.length > 0);

  return (
    <>
      {/* Okuması süren kişi tanıtımı değil, kaldığı yeri görür. */}
      {reading.length > 0 ? (
        <h1 className="sr-only">{tr.home.welcome}</h1>
      ) : (
        <Hero />
      )}
      {(reading.length > 0 || lists.length > 0) && (
        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-12 px-4 py-10 sm:px-6">
          {reading.length > 0 && (
            <Shelf title={t.continue} href="/kutuphane">
              {reading.map((item) => (
                <WorkTile
                  key={item.id}
                  href={`/oku/${item.slug}/${item.chapterId}`}
                  title={item.title}
                  coverKey={item.coverKey}
                  label={tr.library.readWork.replace(
                    "{title}",
                    () => item.title,
                  )}
                >
                  <p className="mt-1 text-sm text-muted-foreground">
                    {tr.library.place
                      .replace("{number}", String(item.number))
                      .replace("{percent}", String(item.percent))}
                  </p>
                </WorkTile>
              ))}
            </Shelf>
          )}
          {lists.map(({ title, works, href }) => (
            <Shelf key={title} title={title} href={href}>
              {works.map((work) => (
                <ListedWork key={work.id} work={work} />
              ))}
            </Shelf>
          ))}
        </div>
      )}
    </>
  );
}
