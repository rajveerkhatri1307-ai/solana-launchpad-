import { headers } from "next/headers";

export default function NoCoinSite() {
  const host = (headers().get("x-forwarded-host") || headers().get("host") || "").toLowerCase();
  const main = /^[a-z0-9-]+\.createcrypto\.in/.test(host) && !host.startsWith("www.") ? "https://createcrypto.in" : "";
  return (
    <main style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 24, background: "#07080c", color: "#e5e7eb", textAlign: "center", position: "relative", zIndex: 5 }}>
      <p style={{ fontSize: 22, fontWeight: 800 }}>No coin website here</p>
      <p style={{ fontSize: 14, color: "#9ca3af", maxWidth: 420 }}>Every coin launched on CreateCrypto gets a free website at createcrypto.in/site/its-ticker. This name doesn&apos;t belong to one yet.</p>
      <a href={`${main}/?create=1`} style={{ marginTop: 6, padding: "10px 18px", borderRadius: 12, background: "#10b981", color: "#04110b", fontWeight: 800, textDecoration: "none" }}>
        Launch your own coin
      </a>
    </main>
  );
}
