import { cn } from "cn";
import { StarIcon } from "lucide-react";
import tr from "@/messages/tr.json";

/** Verilmiş puan, 5 yıldız üzerinden. */
export function Stars({
  score,
  className,
}: {
  score: number;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex gap-0.5 text-primary", className)}>
      <span className="sr-only">
        {tr.rating.stars.replace("{score}", String(score))}
      </span>
      {[1, 2, 3, 4, 5].map((star) => (
        <StarIcon
          key={star}
          aria-hidden
          className={cn("size-4", star <= score && "fill-current")}
        />
      ))}
    </span>
  );
}
