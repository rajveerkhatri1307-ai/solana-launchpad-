import { NextResponse } from "next/server";
import { sellGuardStatus } from "../sellGuard";

export const dynamic = "force-dynamic";

// The sell guard's status: coins watched, signs seen, tests run, and the last coins it hid (api/sellGuard.js)
export async function GET() {
  return NextResponse.json(sellGuardStatus(), { headers: { "Cache-Control": "no-store" } });
}
