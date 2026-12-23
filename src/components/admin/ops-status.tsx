import { Badge } from "@/components/ui/badge";
import tr from "@/messages/tr.json";
import type { OpsStatusRow } from "@/server/ops-status";

const t = tr.admin.ops;
const limits: Partial<Record<string, string>> = t.limits;
const empty: Partial<Record<string, string>> = t.empty;

function show(row: OpsStatusRow, workerFresh: boolean): string {
  if (row.value === null) {
    // Worker durmuşsa değerler bilinmiyor; çalışıyorsa boş değerin anlamı var.
    if (row.key !== "worker" && !workerFresh) return t.unknown;
    return empty[row.key] ?? t.unknown;
  }
  const value =
    row.key === "diskUsedRatio" ? Math.round(row.value * 100) : row.value;
  return t.values[row.key].replace("{value}", value.toLocaleString("tr-TR"));
}

function limitText(row: OpsStatusRow): string {
  const limit =
    row.key === "diskUsedRatio" ? Math.round(row.limit * 100) : row.limit;
  return (limits[row.key] ?? t.limit).replace(
    "{limit}",
    limit.toLocaleString("tr-TR"),
  );
}

export function OpsStatus({ rows }: { rows: OpsStatusRow[] }) {
  const workerFresh = rows.find(({ key }) => key === "worker")?.ok ?? false;
  return (
    <section className="mt-12" aria-labelledby="ops-status-title">
      <h2
        id="ops-status-title"
        className="text-xl font-semibold tracking-tight"
      >
        {t.title}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t.hint}</p>
      <dl className="mt-4 divide-y divide-border rounded-lg bg-card text-sm text-card-foreground">
        {rows.map((row) => {
          const known = row.value !== null || row.key === "worker";
          const state = row.ok
            ? t.ok
            : known || workerFresh
              ? t.warn
              : t.unknown;
          return (
            <div
              key={row.key}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
            >
              <dt className="min-w-52 font-medium">{t.labels[row.key]}</dt>
              <dd className="flex flex-1 flex-wrap items-center gap-x-3">
                <span className="tabular-nums">{show(row, workerFresh)}</span>
                <span className="text-muted-foreground">{limitText(row)}</span>
                <Badge
                  variant={
                    row.ok
                      ? "secondary"
                      : state === t.unknown
                        ? "outline"
                        : "destructive"
                  }
                  className="ms-auto"
                >
                  {state}
                </Badge>
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
