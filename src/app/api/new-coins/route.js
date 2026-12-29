import { newCoinsGz, newCoinsStatus, startNewCoins } from "../newCoins";
import { tooMany } from "../visitor";

export const dynamic = "force-dynamic";

// Coins launched in the last two hours, within seconds of their launch (api/newCoins.js), each scam-checked.
// ?since=<ts of the last answer> = only what changed since; ?status=1 = the robot's counters.
export async function GET(req) {
  startNewCoins();
  const url = new URL(req.url);
  if (url.searchParams.get("status")) return Response.json(newCoinsStatus(), { headers: { "Cache-Control": "no-store" } });
  const limited = tooMany(req, "newcoins", 150);
  if (limited) return limited;
  const since = Math.max(0, Number(url.searchParams.get("since")) || 0);
  const out = newCoinsGz(since);
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (out.gz) return new Response(out.gz, { headers: { ...headers, "Content-Encoding": "gzip" } });
  return new Response(out.body, { headers });
}
