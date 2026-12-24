import { NextResponse } from "next/server";
import { speedGuardStatus } from "../speedGuard";

export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json(speedGuardStatus(), { headers: { "Cache-Control": "no-store" } });
}
