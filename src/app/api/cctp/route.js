import { tooMany } from "../visitor";
// Relay for Circle's public CCTP API (iris-api.circle.com), used by the "Move to Base" bridge in Futures:
//   ?fee=1     Circle's current fees for Ethereum (domain 0) -> Base (domain 6)
//   ?tx=0x…    the attestation of a burn on Ethereum: pending, or { status: "complete", message, attestation }
// Read-only: nothing is signed or sent here. Results are cached briefly; a finished attestation never changes.
export const dynamic = "force-dynamic";

const IRIS = "https://iris-api.circle.com";
const cache = new Map();

async function iris(path, ttl) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttl) return hit.body;
  const r = await fetch(IRIS + path, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
  const body = r.status === 404 ? { notFound: true } : await r.json();
  if (!r.ok && r.status !== 404) throw new Error(`Circle answered ${r.status}`);
  if (cache.size > 500) cache.clear();
  cache.set(path, { at: Date.now(), body });
  return body;
}

export async function GET(req) {
  const busy = tooMany(req, "cctp", 240);
  if (busy) return busy;
  const u = new URL(req.url);
  try {
    if (u.searchParams.get("fee")) {
      const fees = await iris("/v2/burn/USDC/fees/0/6", 60000);
      return Response.json({ fees: Array.isArray(fees) ? fees : fees?.data || [] });
    }
    const tx = u.searchParams.get("tx") || "";
    if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) return Response.json({ error: "bad tx" }, { status: 400 });
    const path = `/v2/messages/0?transactionHash=${tx}`;
    const d = await iris(path, 10000);
    const m = d?.messages?.[0];
    const done = m && m.status === "complete" && m.attestation && m.attestation !== "PENDING" && m.message && m.message !== "0x";
    if (done) {
      cache.set(path, { at: Date.now() + 365 * 864e5, body: d }); // final: keep
      return Response.json({ status: "complete", message: m.message, attestation: m.attestation });
    }
    return Response.json({ status: "pending" });
  } catch (e) {
    return Response.json({ status: "unknown", error: String(e?.message || e).slice(0, 120) }, { status: 502 });
  }
}
