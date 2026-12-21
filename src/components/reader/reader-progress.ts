"use client";

import { createContext, useContext } from "react";

/**
 * Sayfa sayfa okuyucu kaydırmaz, okunan yeri kendisi bildirir. Çerçeve
 * (Reader) kaydetmeyi ve ilerleme çubuğunu ona bu bağlamla verir.
 */
export interface ReaderProgress {
  /** Kalınan yer, binde oran. Yalnızca tarayıcıda çağrılır. */
  getInitial: () => number;
  save: (position: number) => void;
  /** İlerleme çubuğu, yüzde. */
  show: (percent: number) => void;
}

export const ReaderProgressContext = createContext<ReaderProgress | null>(null);

export function useReaderProgress(): ReaderProgress {
  const value = useContext(ReaderProgressContext);
  if (!value) throw new Error("ReaderProgressContext dışında kullanıldı.");
  return value;
}
