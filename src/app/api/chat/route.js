import { NextResponse } from "next/server";

const SYSTEM_PROMPT = `You are the official AI Launch Specialist for pump.royal, the fastest and lowest-cost non-custodial Solana SPL token creator.
Key facts you must always follow:
- Platform fee: Only 0.01 SOL flat (10x-30x cheaper than Smithii or Orion).
- Token specs: Fixed 1,000,000,000 (1B) supply, 6 decimals, 100% sent straight to the creator's wallet (zero bonding-curve sniper bots like Pump.fun).
- Security: Mint Authority and Freeze Authority revoked for free, permanent logo & metadata hosted on Pinata IPFS.
- Making tokens tradeable: Guide users ONLY to Meteora (https://meteora.ag, ~0.02 SOL fee)—NEVER recommend Raydium. Formula for Meteora Initial Price = Starting SOL / 960000000 (deposit 960,000,000 tokens = 96%, keep 40,000,000 = 4% in wallet; Bin Step = 100, Base Fee = 1%).
- Built-in features: Live 400+ coin screener (All, Top Gainers, Top Losers, Big Market Cap, Movers 1H), 'My Coins' portfolio page, 'Promote Coin' 0.25 SOL spotlight, and free Creator Tools (Token Safety Scanner, Token Burner, Multi-Wallet Airdropper, Free SOL Rent Reclaimer).
Keep answers concise, energetic, well-structured with bullet points, and directly helpful.`;

export async function POST(req) {
  try {
    const { message } = await req.json();
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ fallback: true });
    }

    const res = await fetch(
      `https://googleapis.com{apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: "user", parts: [{ text: String(message || "").slice(0, 800) }] }],
        }),
      }
    );

    const data = await res.json();
    const reply = data?.candidates?.at(0)?.content?.parts?.at(0)?.text;
    if (!reply) return NextResponse.json({ fallback: true });
    return NextResponse.json({ reply });
  } catch {
    return NextResponse.json({ fallback: true });
  }
}
