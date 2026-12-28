import { NextResponse } from "next/server";
import { toolsBotStatus, noteOpen } from "../toolsBot";
import { bodyJson } from "../reqBody";
import { visitorIp } from "../visitor";

export const dynamic = "force-dynamic";

// GET: every tool's last check by the tools robot, the most used tools and fresh example coins (see toolsBot.js)
export async function GET() {
  return NextResponse.json(toolsBotStatus(), { headers: { "Cache-Control": "no-store" } });
}

// POST { n }: a visitor opened tool n (counted once per visitor and 6 hours; nothing about the visitor is kept)
export async function POST(req) {
  const j = await bodyJson(req, 4 * 1024).catch(() => null);
  const who = visitorIp(req);
  return NextResponse.json({ ok: noteOpen(Number(j?.n), who) });
}
