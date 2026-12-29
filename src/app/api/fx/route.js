import { NextResponse } from "next/server";
import { fxRates } from "../fxRates";

// The day's rates per US dollar for the currency picker: { rates: { INR: 83.1, EUR: 0.92 … }, src, day, at }.
export const dynamic = "force-dynamic";

export async function GET() {
  const s = await fxRates();
  if (!s.rates) return NextResponse.json({ rates: null, err: s.err || "no rates yet" }, { status: 503, headers: { "cache-control": "no-store" } });
  return NextResponse.json(
    { rates: s.rates, src: s.src, day: s.day, at: s.at, checked: s.checked || null },
    { headers: { "cache-control": "public, max-age=600, stale-while-revalidate=3600" } }
  );
}
