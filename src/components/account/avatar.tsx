import { cn } from "cn";
import Image from "next/image";

/** Görsel yoksa adın ilk harfini gösterir. Ad hep yanında yazdığı için süstür. */
export function Avatar({
  name,
  image,
  className,
}: {
  name: string;
  image: string | null;
  className?: string;
}) {
  const shape = cn("size-24 shrink-0 rounded-full", className);
  if (image) {
    return (
      // Sunucu görseli zaten 256 piksel WebP olarak hazırladı.
      <Image
        src={image}
        alt=""
        width={256}
        height={256}
        unoptimized
        className={cn(shape, "object-cover")}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        shape,
        "grid place-items-center bg-secondary text-4xl font-bold text-secondary-foreground",
      )}
    >
      {[...name][0]?.toLocaleUpperCase("tr")}
    </span>
  );
}
