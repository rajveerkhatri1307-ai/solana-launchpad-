// The running build's stamp (next.config.mjs): an open tab with another stamp is running old code (UpdateBar.js).
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ build: process.env.NEXT_PUBLIC_BUILD_STAMP || null }, { headers: { "Cache-Control": "no-store" } });
}
