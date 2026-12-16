const BASE = "http://site.invalid";

/** Girişten sonra dönülecek adres. Site dışına çıkan her değer "/" olur. */
export function safeNextPath(value: string | null): string {
  if (!value?.startsWith("/") || !URL.canParse(value, BASE)) return "/";
  const url = new URL(value, BASE);
  // "//kotu.example" ve "/\kotu.example" başka siteye gider.
  return url.origin === BASE ? url.pathname + url.search : "/";
}

export function nextPathFromLocation(): string {
  return safeNextPath(new URLSearchParams(location.search).get("sonra"));
}

export function signInPath(next: string): string {
  return `/giris?sonra=${encodeURIComponent(next)}`;
}
