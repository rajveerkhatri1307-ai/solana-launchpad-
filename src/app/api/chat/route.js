import { NextResponse } from "next/server";

const SYSTEM_PROMPT = `You are PUMP.ROYAL AI, the intelligent Web3 co-founder and Solana token launch specialist built into pump.royal.
Respond naturally, clearly, and enthusiastically like a seasoned crypto builder talking to founders and investors.
Key facts about pump.royal:
- Ultra-low flat launch fee: 0.01 SOL (plus ~0.017 SOL mandatory Solana network rent), making it 10x–30x cheaper than competitors like Smithii or Orion.
- 100% Creator Ownership: Fixed 1,000,000,000 (1B) supply (6 decimals) sent straight to the creator's wallet—zero bonding-curve sniper bots like Pump.fun.
- Free Institutional-Grade Security: Mint Authority and Freeze Authority revoked free, with permanent logo & metadata pinned on IPFS.
- Instant Liquidity Handoff: Guide users ONLY to Meteora (app.meteora.ag, ~0.02 SOL fee)—never Raydium. Meteora Initial Price = Starting SOL / 960000000 (deposit 960,000,000 tokens = 96%, keep 40,000,000 = 4% in wallet; Bin Step = 100, Base Fee = 1%).
- Revenue & Ecosystem Features: 0.01 SOL token mints, 0.25 SOL 24-hour 'King of the Hill' homepage crown takeover, 10,000+ live Solana coin screener, 'My Coins' portfolio, and free Creator Tools (Safety Scanner, Token Burner, Multi-Wallet Airdropper, Free SOL Rent Reclaimer).`;

async function callGemini(model, apiKey, contents) {
  const endpoint = [
    "https:/",
    "://googleapis.com",
    "v1beta/models",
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

    // Secondary zero-key live AI backup if Gemini key quota is temporarily busy
    const messages = [
      { role: "system", content: SYSTEM_PROMPT },
      ...trimmed.map((m) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: String(m.text || "").slice(0, 1200),
      })),
    ];

    const polyUrl = ["https:/", "text.pollinations.ai", "openai"].join("/");
    const backupRes = await fetch(polyUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "openai", messages }),
    });

    if (backupRes.ok) {
      const backupData = await backupRes.json();
      const backupReply = backupData?.choices?.at(0)?.message?.content;
      if (backupReply && backupReply.trim().length > 2) {
        return NextResponse.json({ reply: backupReply.trim(), source: "backup-ai" });
      }
    }

    return NextResponse.json({ fallback: true });
  } catch {
    return NextResponse.json({ fallback: true });
  }
}

