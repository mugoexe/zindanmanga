import { ImageResponse } from "next/og";
import tr from "@/messages/tr.json";

export const alt = tr.site.name;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Görseli olmayan sayfaların paylaşım kartı. */
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 96,
        background: "#0e1120",
        color: "#e9ecf3",
      }}
    >
      <div style={{ fontSize: 120, fontWeight: 700, color: "#9097ff" }}>
        {tr.site.name}
      </div>
      <div style={{ marginTop: 24, fontSize: 44, maxWidth: 900 }}>
        {tr.site.description}
      </div>
    </div>,
    size,
  );
}
