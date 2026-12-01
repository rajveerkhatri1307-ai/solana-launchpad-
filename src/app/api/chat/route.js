import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `You are PUMP.ROYAL AI, the official Web3 launch strategist and creative crypto assistant built into pump.royal.
Respond clearly, creatively, and concisely like an experienced Solana founder.
Key platform facts:
- pump.royal is a non-custodial Solana SPL token launchpad charging a flat 0.01 SOL service fee (plus ~0.017 SOL mandatory Solana network account rent).
- Every token has a fixed 1,000,000,000 (1B) supply (6 decimals) minted straight to the creator's own wallet via Metaplex—zero bonding-curve sniper traps.
- Mint Authority and Freeze Authority are revoked for free, with permanent logo and metadata pinned on IPFS.
- Built-in features: Live multi-chain & Solana market screener (Top Gainers, Top Losers, Big Market Cap, Movers 1H), interactive candlestick charts, 'My Coins' portfolio, 'King of the Hill' 0.25 SOL 24-hour spotlight, and free Creator Tools (Token Safety Scanner, Token Burner, Multi-Wallet Airdropper, Free SOL Rent Reclaimer).
- Do NOT proactively push external DEX links unless the user specifically asks how to set up a liquidity pool after creating their token.`;

async function callGemini(model, apiKey, contents) {
  const endpoint =
    "https://" +
    ["generativelanguage", "googleapis", "com"].join(".") +
    `/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents,
    }),
  });

  if (!res.ok) {
    let msg = String(res.status);
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) msg = `${res.status}: ${errJson.error.message}`;
    } catch {}
    return { ok: false, err: `${model} (${msg.slice(0, 90)})` };
  }

  const data = await res.json();
  const text = data?.candidates?.at(0)?.content?.parts?.at(0)?.text || "";
  return text ? { ok: true, text: text.trim() } : { ok: false, err: `${model} (Empty)` };
}

export async function POST(req) {
  try {
    const { history } = await req.json();
    if (!Array.isArray(history) || history.length === 0) {
      return NextResponse.json({ fallback: true, reason: "No history" });
    }

    const trimmed = history.slice(1).slice(-8);
    if (trimmed.length === 0) return NextResponse.json({ fallback: true, reason: "Empty prompt" });

    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json({ fallback: true, reason: "GEMINI_API_KEY missing" });
    }

    const contents = trimmed.map((m) => ({
      role: m.role === "user" ? "user" : "model",
      parts: [{ text: String(m.text || "").slice(0, 1200) }],
    }));

    const models = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-flash-latest"];
    let lastErr = "";
    for (const m of models) {
      const result = await callGemini(m, apiKey, contents);
      if (result.ok) {
        return NextResponse.json({ reply: result.text, live: true, model: m });
      }
      lastErr = result.err;
    }

    return NextResponse.json({ fallback: true, reason: lastErr });
  } catch (e) {
    return NextResponse.json({ fallback: true, reason: e?.message || "Server error" });
  }
}
