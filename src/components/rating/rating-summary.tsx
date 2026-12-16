import { StarIcon } from "lucide-react";
import tr from "@/messages/tr.json";
import { getRatingSummary } from "@/server/ratings";

const t = tr.rating;

export const formatAverage = (average: number) =>
  average.toLocaleString("tr-TR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

/** Eserin başlığındaki kısa ortalama. Yeterli puan yoksa hiç görünmez. */
export async function RatingSummary({ workId }: { workId: string }) {
  const { average, count } = await getRatingSummary(workId);
  if (average === null) return null;
  return (
    <p className="mt-3">
      <a
        href="#puanlar"
        className="inline-flex items-center gap-1.5 rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <StarIcon aria-hidden className="size-5 fill-current text-primary" />
        <span className="sr-only">
          {t.average.replace("{average}", formatAverage(average))},
        </span>
        <span aria-hidden className="font-semibold">
          {formatAverage(average)}
        </span>
        <span className="text-muted-foreground">
          {t.count.replace("{count}", count.toLocaleString("tr-TR"))}
        </span>
      </a>
    </p>
  );
}
