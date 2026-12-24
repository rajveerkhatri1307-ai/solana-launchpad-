import { NextResponse } from "next/server";
import { logoBotStatus } from "../logoBot";

export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json(logoBotStatus(), { headers: { "Cache-Control": "no-store" } });
}
