// The live options chain on Derive (on-chain options exchange) for one coin: every listed expiry and strike
// with Derive's own bid, ask, mark, implied volatility and open interest. These are the prices a visitor can
// actually trade from their wallet on the Options tab. Same row shape as /api/options-chain (Deribit).
// Cached 8 s per coin; a failed refresh serves the last good chain.
export const dynamic = "force-dynamic";

const API = "https://api.derive.xyz/v3";
// Crypto plus Derive's real-world-asset options: gold (XAUT, Tether Gold = 1 oz), WTI oil, S&P 500, Nasdaq-100 and US stocks
const COINS = new Set(["BTC", "ETH", "SOL", "XRP", "HYPE", "XAUT", "WTI", "US500", "US100", "NVDA", "TSLA", "GOOGL"]);
const cache = new Map();
const inflight = new Map();
let live = { at: 0, names: [] };

async function call(method, params) {
  const r = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(params || {}),
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });
  const d = await r.json();
  if (d?.error) throw new Error(d.error.message || "Derive error");
  return d.result;
}

async function liveNames() {
  if (Date.now() - live.at < 60e3 && live.names.length) return live.names;
  const names = await call("public/get_all_live_instruments", {});
  if (Array.isArray(names) && names.length) live = { at: Date.now(), names };
  return live.names;
}

// "BTC-20261225-45000-C" / "XRP-20261225-0_65-P" → expiry (08:00 UTC), strike, type
function parseDerive(name) {
  const p = String(name).split("-");
  if (p.length !== 4 || !/^\d{8}$/.test(p[1]) || !/^[CP]$/.test(p[3])) return null;
  const y = Number(p[1].slice(0, 4)), m = Number(p[1].slice(4, 6)) - 1, d = Number(p[1].slice(6, 8));
  const strike = Number(p[2].replace("_", "."));
  if (!(strike > 0)) return null;
  return { sym: p[0], expiryCode: p[1], expiry: Date.UTC(y, m, d, 8), strike, type: p[3] === "C" ? "call" : "put" };
}

async function load(sym) {
  const names = (await liveNames()).filter((n) => n.startsWith(sym + "-"));
  const byExp = new Map();
  for (const n of names) {
    const p = parseDerive(n);
    if (!p || p.sym !== sym || p.expiry <= Date.now()) continue;
    byExp.set(p.expiryCode, p.expiry);
  }
  const codes = [...byExp.keys()].sort();
  const rows = [];
  let spot = 0;
  const results = await Promise.allSettled(codes.map((code) => call("public/get_tickers", { instrument_type: "option", currency: sym, expiry_date: code })));
  results.forEach((res) => {
    if (res.status !== "fulfilled") return;
    for (const [name, t] of Object.entries(res.value?.tickers || {})) {
      const p = parseDerive(name);
      if (!p) continue;
      const num = (v) => (Number(v) > 0 ? Number(v) : null);
      const index = Number(t.I) || 0;
      if (!spot && index > 0) spot = index;
      const iv = Number(t.option_pricing?.i);
      rows.push({
        name,
        expiry: p.expiry,
        expiryCode: p.expiryCode,
        strike: p.strike,
        type: p.type,
        bid: num(t.b),
        ask: num(t.a),
        bidSize: Number(t.B) || 0,
        askSize: Number(t.A) || 0,
        mark: num(t.M),
        iv: iv > 0 ? iv * 100 : null,
        oi: Number(t.stats?.oi) || 0,
        vol24: Number(t.stats?.v) || 0,
        under: Number(t.option_pricing?.f) || index,
        minp: num(t.minp),
        maxp: num(t.maxp),
      });
    }
  });
  if (!rows.length) throw new Error("no Derive options listed");
  return { sym, spot, rows, source: "derive", at: Date.now() };
}

export async function GET(req) {
  const sym = String(new URL(req.url).searchParams.get("sym") || "BTC").toUpperCase();
  if (!COINS.has(sym)) return Response.json({ error: "unknown coin", coins: [...COINS] }, { status: 400 });
  const hit = cache.get(sym);
  if (hit && Date.now() - hit.at < 8e3) return Response.json(hit);
  let p = inflight.get(sym);
  if (!p) {
    p = load(sym).finally(() => inflight.delete(sym));
    inflight.set(sym, p);
  }
  try {
    const data = await p;
    cache.set(sym, data);
    return Response.json(data);
  } catch (e) {
    if (hit) return Response.json(hit);
    return Response.json({ error: String(e?.message || e) }, { status: 502 });
  }
}
