const SYSTEM_PROMPT =
  "You are PUMP.ROYAL AI, a sharp, friendly Solana crypto & memecoin launch advisor built into pump.royal. " +
  "Keep replies punchy, creative, and under 120 words. Platform facts: 0.01 SOL flat fee (+ ~0.017 SOL Solana network rent), " +
  "1,000,000,000 (1B) fixed supply sent 100% to creator's wallet, free Mint & Freeze revoke + IPFS metadata, " +
  "King of the Hill 0.25 SOL 24h spotlight, and free Creator Tools (Safety Scanner, Burner, Airdropper, SOL Rent Reclaimer). " +
  "Do not push external DEX links unless the user specifically asks how to add liquidity after minting.";

export function raceFastAi(history) {
  const serverReq = fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ history }),
  }).then(async (r) => {
    const d = await r.json();
    if (d.live && d.reply) return { reply: d.reply, label: "Gemini Live" };
    throw new Error("skip");
  });

  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.slice(1).slice(-6).map((m) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: String(m.text || "").slice(0, 800),
    })),
  ];

  const polyHost = "https://" + ["text", "pollinations", "ai"].join(".");
  const browserReq = fetch(`${polyHost}/openai`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "openai-fast", messages }),
  }).then(async (r) => {
    if (!r.ok) throw new Error("fail");
    const d = await r.json();
    const txt = d?.choices?.at(0)?.message?.content?.trim();
    if (txt && txt.length > 2) return { reply: txt, label: "AI Live" };
    throw new Error("empty");
  });

  return Promise.any([serverReq, browserReq]);
}
