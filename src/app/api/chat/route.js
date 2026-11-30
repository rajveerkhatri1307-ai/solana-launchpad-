import { NextResponse } from "next/server";

const SYSTEM_PROMPT = `You are PUMP.ROYAL AI, a sharp, friendly Solana crypto & memecoin launch advisor built directly into pump.royal.
Talk naturally like a human Web3 co-founder—answer follow-up questions creatively and conversationally.
Always follow these exact platform facts:
- pump.royal charges a flat 0.01 SOL fee (10x-30x cheaper than competitors).
- Every coin has a fixed 1,000,000,000 (1B) supply (6 decimals) sent 100% straight to the creator's wallet—zero bonding-curve sniper bots.
- Mint & Freeze authorities are revoked for free, and logos/metadata are pinned permanently on IPFS.
- To make a coin tradeable, guide users ONLY to Meteora (https://meteora.ag, ~0.02 SOL fee)—NEVER mention Raydium. Meteora Initial Price = Starting SOL / 960000000 (deposit 960,000,000 tokens = 96%, keep 40,000,000 = 4% in wallet; Bin Step = 100, Base Fee = 1%).
- Built-in features: Live 400+ Solana token screener (All, Top Gainers, Top Losers, Big Market Cap, Movers 1H), 'My Coins' portfolio page, 'Promote Coin' 0.25 SOL homepage spotlight, and free Creator Tools (Token Safety Scanner, Token Burner, Multi-Wallet Airdropper, Free SOL Rent Reclaimer).
Keep replies punchy, engaging, and easy to read.`;

export async function POST(req) {
  try {
    const { history } = await req.json();
    if (!Array.isArray(history)) return NextResponse.json({ fallback: true });

    const messages = [
      { role: "system", content: SYSTEM_PROMPT },
      ...history.slice(-8).map((m) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: String(m.text || "").slice(0, 1000),
      })),
    ];

    const res = await fetch("https://pollinations.ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai",
        messages,
        seed: Math.floor(Math.random() * 10000),
      }),
    });

    const data = await res.json();
    const reply = data?.choices?.at(0)?.message?.content;
    if (!reply) return NextResponse.json({ fallback: true });
    return NextResponse.json({ reply });
  } catch {
    return NextResponse.json({ fallback: true });
  }
}
