import { ImageResponse } from "next/og";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Loopwise. Turn every visit into a reason to return.";
export default function Og() {
  return new ImageResponse(<div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0e3b2e", color: "#fff", padding: 72 }}><div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>Loopwise</div><div style={{ display: "flex", fontSize: 92, fontWeight: 700, lineHeight: 1.03, maxWidth: 980 }}>Turn every visit into a reason to return.</div><div style={{ display: "flex", gap: 20 }}>{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} style={{ width: 72, height: 72, borderRadius: 72, background: i < 6 ? "#ffb51f" : "transparent", border: "5px solid #ffb51f", opacity: i < 6 ? 1 : 0.5 }} />)}</div></div>, size);
}
