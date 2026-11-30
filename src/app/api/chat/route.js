import { NextResponse } from "next/server";

const SYSTEM_PROMPT = `You are PUMP.ROYAL AI, a sharp, friendly Solana crypto & memecoin launch advisor built directly into pump.royal.
Talk naturally like a human Web3 co-founder—answer follow-up questions creatively, remember chat context, and keep replies punchy and easy to read.
Always follow these exact platform facts:
- pump.royal charges a flat 0.01 SOL fee (10x-30x cheaper than competitors).
- Every coin has a fixed 1,000,000,000 (1B) supply (6 decimals) sent 100% straight to the creator's wallet—zero bonding-curve sniper bots.
- Mint & Freeze authorities are revoked for free, and logos/metadata are pinned permanently on IPFS.
- To make a coin tradeable, guide users ONLY to Meteora (app.meteora.ag, ~0.02 SOL fee)—NEVER mention Raydium. Meteora Initial Price = Starting SOL / 960000000 (deposit 960,000,000 tokens = 96%, keep 40,000,000 = 4% in wallet; Bin Step = 100, Base Fee = 1%).
- Built-in features: Live 10,000+ Solana token screener (Top Gainers, Top Losers, Big Market Cap, Movers 1H), 'My Coins' portfolio page, 'King of the Hill' 0.25 SOL crown takeover, and free Creator Tools (Token Safety Scanner, Token Burner, Multi-Wallet Airdropper, Free SOL Rent Reclaimer).`;

async function callGemini(model, apiKey, contents) {
  const endpoint =
    "https" +
    "://://googleapis.com" +
    model +
    ":generateContent?key=" +
    apiKey;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents,
    }),
  });

  if (!res.ok) return null;
  const data = await res.json();
  return data?.candidates?.at(0)?.content?.parts?.at(0)?.text || null;
}

export async function POST(req) {
  try {
    const { history } = await req.json();
    if (!Array.isArray(history) || history.length === 0) {
      return NextResponse.json({ fallback: true });
    }

    const trimmed = history.slice(1).slice(-8);
    if (trimmed.length === 0) return NextResponse.json({ fallback: true });

    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (apiKey) {
      const contents = trimmed.map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: String(m.text || "").slice(0, 1000) }],
      }));

      const reply =
        (await callGemini("gemini-2.5-flash", apiKey, contents)) ||
        (await callGemini("gemini-2.0-flash", apiKey, contents));

      if (reply) {
        return NextResponse.json({ reply: reply.trim(), source: "gemini" });
      }
    }

    return NextResponse.json({ fallback: true });
  } catch {
    return NextResponse.json({ fallback: true });
  }
}
