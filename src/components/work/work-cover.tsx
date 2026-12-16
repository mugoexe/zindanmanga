import { cn } from "cn";
import Image from "next/image";

const TONES = [
  "bg-primary text-primary-foreground",
  "bg-foreground text-background",
  "bg-secondary text-secondary-foreground",
];

/**
 * 2:3 kapak. Görsel yoksa eserin adıyla sade bir kapak çizer. Adı hep yanında
 * yazdığı için ekran okuyucuya söylenmez.
 */
export function WorkCover({
  title,
  coverKey,
  sizes,
  preload = false,
  className,
}: {
  title: string;
  coverKey: string | null;
  /** Ekranda kapladığı genişlik, örneğin "160px". */
  sizes: string;
  /** Sayfanın ilk ekranındaki büyük kapakta. */
  preload?: boolean;
  className?: string;
}) {
  const shape = cn(
    "relative aspect-2/3 shrink-0 overflow-hidden rounded-md",
    className,
  );
  if (coverKey) {
    return (
      <div className={cn(shape, "bg-muted")}>
        <Image
          src={`/api/covers/${coverKey}`}
          alt=""
          fill
          sizes={sizes}
          preload={preload}
          className="object-cover"
        />
      </div>
    );
  }
  const tone = [...title].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return (
    <div
      aria-hidden="true"
      className={cn(shape, "@container", TONES[tone % TONES.length])}
    >
      {/* Markadaki kulenin katmanları. */}
      <svg
        viewBox="0 0 100 150"
        className="absolute inset-0 size-full fill-none stroke-current opacity-25"
      >
        {Array.from({ length: 12 }, (_, i) => (
          <ellipse key={i} cx="78" cy={150 - i * 7} rx={62 - i * 2.5} ry="17" />
        ))}
      </svg>
      <p className="absolute inset-x-[9cqw] top-[10cqw] line-clamp-5 text-[13cqw] leading-tight font-bold tracking-tight wrap-break-word">
        {title}
      </p>
    </div>
  );
}
