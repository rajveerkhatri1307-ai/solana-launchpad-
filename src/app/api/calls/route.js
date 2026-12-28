// Community callouts (see api/callsStore.js): GET the latest calls and the callers' leaderboard,
// ?wallet= for when that wallet may call again, ?check=<mint> to confirm a coin has a real price,
// ?refresh=1 right after a call was sent (reads the chain at once, at most every 5 s).
import { NextResponse } from "next/server";
import { callsView, checkCoin, nextCallAt, readCalls, positionsOf } from "../callsStore";
import { tooMany } from "../visitor";

export const dynamic = "force-dynamic";
const R = (globalThis.__prCallsRefresh ||= { at: 0 });

export async function GET(req) {
  const busy = tooMany(req, "calls", 600);
  if (busy) return busy;
  const q = new URL(req.url).searchParams;
  const noStore = { headers: { "Cache-Control": "no-store" } };
  try {
    const pos = q.get("pos");
    if (pos) return NextResponse.json({ pos: await positionsOf(pos.split(",")) }, noStore);
    const check = q.get("check");
    if (check) return NextResponse.json({ coin: await checkCoin(check.trim()) }, noStore);
    if (q.get("refresh") === "1" && Date.now() - R.at > 5000) {
      R.at = Date.now();
      await readCalls(true);
    }
    const wallet = q.get("wallet");
    const view = await callsView();
    if (wallet) view.nextCallAt = await nextCallAt(wallet);
    return NextResponse.json(view, noStore);
  } catch (e) {
    return NextResponse.json({ error: "Could not read calls right now", calls: [], leaders: [] }, { status: 200, ...noStore });
  }
}
