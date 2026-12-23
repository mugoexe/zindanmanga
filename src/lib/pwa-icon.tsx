import { ImageResponse } from "next/og";

/**
 * Uygulama simgesi: koyu zemin, ortada harf. Maskeli kullanım için harf
 * güvenli bölgede (ortadaki %60) kalır.
 */
export function pwaIcon(size: number): ImageResponse {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0e1120",
        color: "#9097ff",
        fontSize: size * 0.5,
        fontWeight: 700,
      }}
    >
      Z
    </div>,
    {
      width: size,
      height: size,
      headers: { "cache-control": "public, max-age=86400" },
    },
  );
}
