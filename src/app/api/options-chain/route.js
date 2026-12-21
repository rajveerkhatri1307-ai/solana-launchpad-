// Real options chains from Deribit's public market data (the deepest crypto options market).
// BTC and ETH are coin-settled (prices in BTC/ETH, converted to USD with the live underlying);
// SOL, XRP and others are USDC-settled. Cached 20 s per coin.
export const dynamic = "force-dynamic";

const UNDERLYINGS = { BTC: { currency: "BTC", prefix: "BTC-" }, ETH: { currency: "ETH", prefix: "ETH-" }, SOL: { currency: "USDC", prefix: "SOL_USDC-" }, XRP: { currency: "USDC", prefix: "XRP_USDC-" }, HYPE: { currency: "USDC", prefix: "HYPE_USDC-" } };
const MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
const cache = new Map();

const getJson = async (url) => {
  const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000), cache: "no-store" });
  if (!r.ok) throw new Error(`Deribit ${r.status}`);
  return r.json();
};

// "BTC-27DEC26-100000-C" → expiry (08:00 UTC), strike, type
function parseName(name, prefix) {
  const rest = name.slice(prefix.length).split("-");
  if (rest.length !== 3) return null;
  const m = /^(\d{1,2})([A-Z]{3})(\d{2})$/.exec(rest[0]);
  if (!m || !(m[2] in MONTHS)) return null;
  const expiry = Date.UTC(2000 + Number(m[3]), MONTHS[m[2]], Number(m[1]), 8);
  const strike = Number(String(rest[1]).replace("d", "."));
  if (!(strike > 0)) return null;
  return { expiry, expiryCode: rest[0], strike, type: rest[2] === "C" ? "call" : "put" };
}

async function load(sym) {
  const u = UNDERLYINGS[sym];
  const d = await getJson(`https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=${u.currency}&kind=option`);
  const coinSettled = u.currency !== "USDC";
  const rows = [];
  let spot = 0;
  for (const x of d?.result || []) {
    const name = String(x.instrument_name || "");
    if (!name.startsWith(u.prefix)) continue;
    const p = parseName(name, u.prefix);
    if (!p || p.expiry <= Date.now()) continue;
    const under = Number(x.underlying_price) || 0;
    if (!spot && Number(x.estimated_delivery_price) > 0) spot = Number(x.estimated_delivery_price);
    const mult = coinSettled ? under || Number(x.estimated_delivery_price) || 0 : 1; // coin-settled prices are in BTC/ETH
    const usd = (v) => (v == null || !(Number(v) > 0) || !(mult > 0) ? null : Number(v) * mult);
    rows.push({
      name,
      ...p,
      bid: usd(x.bid_price),
      ask: usd(x.ask_price),
      mark: usd(x.mark_price),
      iv: Number(x.mark_iv) > 0 ? Number(x.mark_iv) : null,
      oi: Number(x.open_interest) || 0, // contracts (1 contract = 1 coin)
      vol24: Number(x.volume) || 0,
      under,
    });
  }
  return { sym, spot, rows, at: Date.now() };
}

export async function GET(req) {
  const sym = String(new URL(req.url).searchParams.get("sym") || "BTC").toUpperCase();
  if (!UNDERLYINGS[sym]) return Response.json({ error: "unknown coin", coins: Object.keys(UNDERLYINGS) }, { status: 400 });
  const hit = cache.get(sym);
  if (hit && Date.now() - hit.at < 20000) return Response.json(hit);
  try {
    const data = await load(sym);
    if (!data.rows.length) throw new Error("no options listed");
    cache.set(sym, data);
    return Response.json(data);
  } catch (e) {
    if (hit) return Response.json({ ...hit, stale: true });
    return Response.json({ error: String(e?.message || e) }, { status: 502 });
  }
}
