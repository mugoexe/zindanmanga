import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";

// Düğme görünümlü bağlantı. buttonVariants doğrudan kullanılırsa
// çakışan sınıflar birleşmez (örneğin çerçeve rengi kaybolur).
export function ButtonLink({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof Link> & VariantProps<typeof buttonVariants>) {
  return (
    <Link
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
