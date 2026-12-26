// Pro Hub → Radar: what is happening in the market right now (api/radarData.js). ?k=sol,curves,tape,walls,day,fees,lighter,btcq,cex,funding,opts,chains,calls
import { gzipSync } from "node:zlib";
import { radarKind, RADAR_KINDS } from "../radarData";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const p = new URL(req.url).searchParams;
  const kinds = String(p.get("k") || "").split(",").filter((k) => RADAR_KINDS.includes(k)).slice(0, 8);
  const out = {};
  await Promise.all(kinds.map(async (k) => (out[k] = await radarKind(k))));
  return new Response(gzipSync(JSON.stringify(out)), { headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store" } });
}
