import { NextResponse } from "next/server";

let activeKing = null;

export async function GET() {
  if (activeKing && activeKing.expiresAt > Date.now()) {
    return NextResponse.json({ king: activeKing });
  }
  activeKing = null;
  return NextResponse.json({ king: null });
}

export async function POST(req) {
  try {
    const body = await req.json();
    const mint = String(body.mint || "").trim();
    const signature = String(body.signature || "").trim();
    if (mint.length < 32 || signature.length < 32) {
      return NextResponse.json({ error: "Invalid mint or tx signature" }, { status: 400 });
    }
    activeKing = {
      mint,
      signature,
      pair: body.pair || null,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    };
    return NextResponse.json({ king: activeKing });
  } catch {
    return NextResponse.json({ error: "Failed to save crown" }, { status: 500 });
  }
}
