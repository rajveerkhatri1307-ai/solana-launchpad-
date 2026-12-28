import { jupAnswer, jupStatus } from "../jupCoins";

// Every Solana coin Jupiter can trade (api/jupCoins.js). `?since=<ts>` = only coins read again after
// that answer's `ts` (browsers ask so after the first full list); `?n=` = only the n busiest
// (phones: 2,500); `?status=1` = the robot's counters.
export const dynamic = "force-dynamic";

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  if (q.get("status")) return Response.json(jupStatus(), { headers: { "Cache-Control": "no-store" } });
  const { gz } = await jupAnswer(Number(q.get("since")) || 0, Number(q.get("n")) || 0);
  if (!gz) return Response.json({ coins: [], ts: 0 }, { headers: { "Cache-Control": "no-store" } });
  return new Response(gz, {
    headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store" },
  });
}
