export default function NoCoinSite() {
  const btn = { padding: "10px 18px", borderRadius: 12, fontWeight: 800, textDecoration: "none" };
  return (
    <main style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 24, background: "#07080c", color: "#e5e7eb", textAlign: "center", position: "relative", zIndex: 5 }}>
      <p style={{ fontSize: 22, fontWeight: 800 }}>No coin website here</p>
      <p style={{ fontSize: 14, color: "#9ca3af", maxWidth: 440 }}>
        Every coin launched on CreateCrypto gets a free website at createcrypto.in/its-ticker. This name doesn&apos;t belong to one yet.
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", marginTop: 6 }}>
        <a href="/?create=1" style={{ ...btn, background: "#10b981", color: "#04110b" }}>
          Launch your own coin
        </a>
        <a href="/example" style={{ ...btn, border: "1px solid #374151", color: "#e5e7eb" }}>
          See an example website
        </a>
        <a href="/" style={{ ...btn, border: "1px solid #374151", color: "#e5e7eb" }}>
          Open CreateCrypto
        </a>
      </div>
    </main>
  );
}
