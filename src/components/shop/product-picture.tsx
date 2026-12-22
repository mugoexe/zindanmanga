import { cn } from "cn";
import { PackageIcon } from "lucide-react";
import Image from "next/image";

/** Kare ürün görseli. Görsel yoksa sade bir yer tutucu; adı hep yanında yazar. */
export function ProductPicture({
  imageKey,
  alt = "",
  sizes,
  preload = false,
  className,
}: {
  imageKey: string | null;
  alt?: string;
  sizes: string;
  preload?: boolean;
  className?: string;
}) {
  const shape = cn(
    "relative aspect-square overflow-hidden rounded-md bg-muted",
    className,
  );
  if (!imageKey) {
    return (
      <div aria-hidden className={cn(shape, "grid place-items-center")}>
        <PackageIcon className="size-1/4 text-muted-foreground/60" />
      </div>
    );
  }
  return (
    <div className={shape}>
      <Image
        src={`/api/products/${imageKey}`}
        alt={alt}
        fill
        sizes={sizes}
        preload={preload}
        className="object-cover"
      />
    </div>
  );
}
