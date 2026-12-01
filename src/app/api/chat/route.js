import { NextResponse } from "next/server";

const SYSTEM_PROMPT = `You are PUMP.ROYAL AI, the official non-custodial Solana SPL token launch assistant built into pump.royal.
Respond clearly, accurately, and professionally like a Web3 product specialist.
Key facts:
- pump.royal is a non-custodial software tool charging a flat 0.01 SOL service fee (plus ~0.017 SOL mandatory Solana blockchain account rent).
- Every token has a fixed 1,000,000,000 (1B) supply (6 decimals) minted directly to the creator's own self-custody wallet via Metaplex.
- Mint Authority and Freeze Authority are revoked for free, with permanent logo and metadata pinned on IPFS.
- For secondary market liquidity, guide users ONLY to Meteora (app.meteora.ag, ~0.02 SOL network/pool fee)—never Raydium. Meteora Initial Price = Starting SOL / 960000000 (deposit 960,000,000 tokens = 96%, keep 40,000,000 = 4% in wallet; Bin Step = 100, Base Fee = 1%).
- Built-in analytics & utilities: Real-time Solana market screener (Top Gainers, Top Losers, Big Market Cap, Movers 1H), 'My Coins' portfolio, 'King of the Hill' 0.25 SOL 24-hour spotlight, and free Creator Tools (Token Safety Scanner, Token Burner, Multi-Wallet Airdropper, Free SOL Rent Reclaimer).`;

async function callGemini(model, apiKey, contents) {
  const endpoint = [
    "https:",
    "",
    "://googleapis.com",
    "v1beta",
    "models",
    `${model}:generateContent?key=${apiKey}`,
  ].join("/");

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
        parts: [{ text: String(m.text || "").slice(0, 1200) }],
      }));

      const reply =
        (await callGemini("gemini-2.5-flash", apiKey, contents)) ||
        (await callGemini("gemini-2.0-flash", apiKey, contents)) ||
        (await callGemini("gemini-1.5-flash", apiKey, contents));

      if (reply) {
        return NextResponse.json({ reply: reply.trim(), source: "gemini" });
      }
    }

    return NextResponse.json({ fallback: true });
  } catch {
    return NextResponse.json({ fallback: true });
  }
}
