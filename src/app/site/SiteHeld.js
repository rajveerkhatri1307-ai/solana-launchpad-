// What a coin's website address shows when the content check flagged the coin (state "no": sexual, hateful or violent
// name, description or logo) or is still checking it ("wait": the page asks again by itself). Nothing of the coin itself
// (name, logo, text) is shown here.
export default function SiteHeld({ state }) {
  const no = state === "no";
  const btn = { padding: "10px 18px", borderRadius: 12, fontWeight: 800, textDecoration: "none" };
  return (
    <main style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 24, background: "#07080c", color: "#e5e7eb", textAlign: "center", position: "relative", zIndex: 5 }}>
      {!no && <meta httpEquiv="refresh" content="15" />}
      <p style={{ fontSize: 22, fontWeight: 800 }}>{no ? "No website for this coin" : "This coin's website is being prepared"}</p>
      <p style={{ fontSize: 14, color: "#9ca3af", maxWidth: 460 }}>
        {no
          ? "CreateCrypto makes free websites only for coins without adult, sexual, hateful or violent content. This coin's name, description or picture didn't pass that check, so it has no website here."
          : "Every new coin's name, description and picture are checked before its website goes up. This usually takes a few seconds, and this page refreshes by itself."}
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", marginTop: 6 }}>
        <a href="/?create=1" style={{ ...btn, background: "#10b981", color: "#04110b" }}>Launch your own coin</a>
        <a href="/example" style={{ ...btn, border: "1px solid #374151", color: "#e5e7eb" }}>See an example website</a>
        <a href="/" style={{ ...btn, border: "1px solid #374151", color: "#e5e7eb" }}>Open CreateCrypto</a>
      </div>
    </main>
  );
}
