// Türkiye yaz saati uygulamıyor, fark her zaman +03:00.
const TIME_ZONE = "Europe/Istanbul";
const OFFSET = 3 * 60 * 60 * 1000;

const formatter = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: TIME_ZONE,
});

const dateFormatter = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "long",
  timeZone: TIME_ZONE,
});

export function formatDate(date: Date): string {
  return dateFormatter.format(date);
}

export function formatDateTime(date: Date): string {
  return formatter.format(date);
}

/** `datetime-local` alanının beklediği Türkiye saati: "2026-12-16T18:30". */
export function toDateTimeInput(date: Date): string {
  return new Date(date.getTime() + OFFSET).toISOString().slice(0, 16);
}

/** Alandaki Türkiye saatini tam zamana çevirir. Geçersizse null döner. */
export function fromDateTimeInput(value: string): string | null {
  const date = new Date(`${value}:00+03:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
