import { bodyJson } from "../reqBody";
import { tooMany } from "../visitor";
// Relay to Derive's options exchange API (api.derive.xyz/v3). Derive doesn't allow calls straight from a
// browser on another site, so the visitor's browser sends them here and they are passed on unchanged.
// Nothing is signed or stored here: orders, session keys and withdrawals arrive already signed by the
// visitor's own wallet (or the trading key that wallet approved), and login headers are passed through.
// Only the methods the Options tab uses are relayed. Public market data is cached briefly.
export const dynamic = "force-dynamic";

const API = "https://api.derive.xyz/v3";

const PUBLIC = {
  "public/get_all_live_instruments": 60e3,
  "public/get_instrument": 3600e3,
  "public/get_risk_universes": 600e3,
  "public/get_tickers": 4e3,
  "public/get_ticker": 2e3,
  "public/get_subaccounts": 0,
  "public/get_pending_deposits": 0,
  "public/register_deposit_address": 0,
};
const PRIVATE = new Set([
  "private/set_session_key",
  "private/session_keys",
  "private/get_all_portfolios",
  "private/get_subaccount",
  "private/get_subaccounts",
  "private/get_open_orders",
  "private/order",
  "private/cancel",
  "private/withdraw",
  "private/get_deposit_history",
  "private/get_withdrawal_history",
  "private/get_trade_history",
]);
const AUTH = ["x-derivewallet", "x-derivetimestamp", "x-derivesignature"];

const cache = new Map();
const inflight = new Map();

async function send(method, params, headers = {}) {
  const r = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: JSON.stringify(params || {}),
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: { code: r.status, message: `Derive answered ${r.status}` } };
  }
}

export async function POST(req) {
  const busy = tooMany(req, "derive", 600);
  if (busy) return busy;
  let body;
  try {
    body = await bodyJson(req, 64 * 1024);
  } catch {
    return Response.json({ error: { message: "bad request" } }, { status: 400 });
  }
  const method = String(body?.method || "");
  const params = body?.params && typeof body.params === "object" ? body.params : {};
  if (method in PUBLIC) {
    const ttl = PUBLIC[method];
    if (!ttl) return Response.json(await send(method, params).catch((e) => ({ error: { message: String(e?.message || e) } })));
    const key = method + JSON.stringify(params);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttl) return Response.json(hit.data);
    let p = inflight.get(key);
    if (!p) {
      p = send(method, params).finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    try {
      const data = await p;
      if (data?.result) {
        cache.set(key, { at: Date.now(), data });
        if (cache.size > 800) cache.delete(cache.keys().next().value);
      }
      return Response.json(data);
    } catch (e) {
      if (hit) return Response.json(hit.data);
      return Response.json({ error: { message: "Derive isn't answering right now." } }, { status: 502 });
    }
  }
  if (PRIVATE.has(method)) {
    const headers = {};
    for (const h of AUTH) {
      const v = req.headers.get(h);
      if (v) headers[h.replace("x-derive", "X-Derive").replace("wallet", "Wallet").replace("timestamp", "Timestamp").replace("signature", "Signature")] = v;
    }
    if (Object.keys(headers).length !== 3) return Response.json({ error: { message: "Not logged in to Derive." } }, { status: 401 });
    try {
      return Response.json(await send(method, params, headers));
    } catch {
      return Response.json({ error: { message: "Derive isn't answering right now." } }, { status: 502 });
    }
  }
  return Response.json({ error: { message: "method not allowed" } }, { status: 400 });
}
