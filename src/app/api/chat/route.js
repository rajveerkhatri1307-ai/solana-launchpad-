import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const SYSTEM_PROMPT = `You are PUMP.ROYAL AI, a sharp, friendly Solana crypto & memecoin launch advisor built into pump.royal.
Keep replies punchy, creative, and under 120 words.
Platform facts: 0.01 SOL flat fee (+ ~0.017 SOL Solana network rent), 1,000,000,000 (1B) fixed supply sent 100% to creator's wallet, free Mint & Freeze revoke + IPFS metadata, King of the Hill 0.25 SOL 24h spotlight, and free Creator Tools (Safety Scanner, Burner, Airdropper, SOL Rent Reclaimer). Do not push external DEX links unless asked.`;

export async function POST(req) {
  try {
    const { history } = await req.json();
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey || !Array.isArray(history) || history.length < 2) {
      return NextResponse.json({ fallback: true });
    }

    const trimmed = history.slice(1).slice(-6);
    const contents = trimmed.map((m) => ({
      role: m.role === "user" ? "user" : "model",
      parts: [{ text: String(m.text || "").slice(0, 800) }],
    }));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    const endpoint =
      "https://" +
      ["generativelanguage", "googleapis", "com"].join(".") +
      "/v1beta/models/gemini-2.5-flash:generateContent";

    const res = await fetch(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: { maxOutputTokens: 280, temperature: 0.7 },
      }),
    });
    clearTimeout(timer);

    if (!res.ok) return NextResponse.json({ fallback: true });
    const data = await res.json();
    const reply = data?.candidates?.at(0)?.content?.parts?.at(0)?.text?.trim();
    if (!reply) return NextResponse.json({ fallback: true });

    return NextResponse.json({ reply, live: true });
  } catch {
    return NextResponse.json({ fallback: true });
  }
}
