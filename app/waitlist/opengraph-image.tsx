import { ImageResponse } from "next/og";

// The card Instagram, TikTok, iMessage, X and Slack show for /waitlist links.
// The waitlist page's own look: warm canvas, ink headline, the SOCIA mark.
// ImageResponse supports a flexbox subset only, so every element with more
// than one child is display:flex on purpose.

export const runtime = "edge";
export const alt = "SOCIA: your entire social media team, powered by AI. Join the waitlist.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function WaitlistOgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "72px 80px", background: "#f7f6f3", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          { }
          <img src="https://sociaos.com/brand/socia-mark.png" width={64} height={64} style={{ borderRadius: 16 }} alt="" />
          <div style={{ fontSize: 34, fontWeight: 700, color: "#17191d", letterSpacing: 1 }}>SOCIA</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, fontWeight: 700, color: "#17191d", lineHeight: 1.05, letterSpacing: -2 }}>Your entire social media team.</div>
          <div style={{ fontSize: 76, fontStyle: "italic", color: "#17191d", lineHeight: 1.1, letterSpacing: -1 }}>Powered by AI.</div>
        </div>
        <div style={{ display: "flex", fontSize: 30, color: "#5f646c" }}>Join the waitlist at sociaos.com/waitlist</div>
      </div>
    ),
    size,
  );
}
