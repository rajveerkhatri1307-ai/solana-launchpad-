import { NextResponse } from "next/server";
import { siteHealth } from "../siteDoctor";

// The site doctor's report: every page, feed and data source it checks, and every robot. No keys, no visitors' data.
export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json(siteHealth(), { headers: { "Cache-Control": "no-store" } });
}
