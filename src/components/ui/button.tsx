"use client";

import { Button as ButtonPrimitive } from "@base-ui/react/button";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { useIsReady } from "@/components/forms/use-is-ready";
import { buttonVariants } from "@/components/ui/button-variants";

function Button({
  className,
  variant = "default",
  size = "default",
  disabled,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  // İşi tarayıcıdaki koda bağlı düğme, kod yüklenmeden basılırsa tıklamayı
  // sessizce yutar. O ana dek kapalı durur. Gönder düğmeleri useForm'dadır.
  const isReady = useIsReady();
  const needsCode = props.onClick !== undefined;
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled || (needsCode && !isReady)}
      {...props}
    />
  );
}

export { Button };
