import { useSyncExternalStore } from "react";

const noSubscription = () => () => undefined;

/**
 * Sayfanın kodu yüklenip bileşen çalışır hâle geldi mi? O ana dek basılan
 * düğme tıklamayı sessizce yutar, bu yüzden düğmeler kapalı durur.
 */
export function useIsReady(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}
