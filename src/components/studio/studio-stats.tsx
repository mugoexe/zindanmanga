import tr from "@/messages/tr.json";

const t = tr.studio.stats;

/** Yazarın sayıları. `works` yalnızca bütün eserlerin özetinde verilir. */
export function StudioStats({
  works,
  chapters,
  views,
  readers,
}: {
  works?: number;
  chapters: number;
  views: number;
  readers: number;
}) {
  const items = [
    ...(works === undefined ? [] : [{ label: t.works, value: works }]),
    { label: t.chapters, value: chapters },
    { label: t.views, value: views },
    { label: t.readers, value: readers },
  ];
  return (
    <section aria-label={t.title}>
      <dl className="flex flex-wrap gap-x-10 gap-y-5 rounded-lg bg-card p-5 text-card-foreground sm:gap-x-14 sm:p-6">
        {items.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-3xl font-bold tracking-tight tabular-nums">
              {value.toLocaleString("tr-TR")}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-pretty text-muted-foreground">{t.hint}</p>
    </section>
  );
}
