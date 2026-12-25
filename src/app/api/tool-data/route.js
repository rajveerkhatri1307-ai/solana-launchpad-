import { NextResponse } from "next/server";
import { topTraders, gasNow, coinMeta, rupeeDays, newestPools } from "../toolData";

export const dynamic = "force-dynamic";

// Data for the Tools page that needs the server (see api/toolData.js).
// ?kind=traders&mint= · ?kind=gas · ?kind=meta&mint= · ?kind=inr · ?kind=new
export async function GET(req) {
  const q = new URL(req.url).searchParams;
  const kind = q.get("kind");
  try {
    const data = kind === "traders" ? await topTraders(q.get("mint")) : kind === "gas" ? await gasNow() : kind === "meta" ? await coinMeta(q.get("mint")) : kind === "inr" ? await rupeeDays() : kind === "new" ? await newestPools() : null;
    if (!data) return NextResponse.json({ error: "Unknown request" }, { status: 400 });
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const msg = String(e?.message || "");
    return NextResponse.json({ error: /^[A-Z].* /.test(msg) && msg.length < 120 ? msg : "The data source is busy right now. Try again in a minute." }, { status: 503 });
  }
}
