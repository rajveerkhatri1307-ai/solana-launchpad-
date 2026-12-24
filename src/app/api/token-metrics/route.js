// Token Metrics data for the Pro Hub AI Analyst: their AI Trader Grade (0-100, with its technical and quant parts),
// AI trading signal (bullish / bearish, with the signal's and holding returns), and, when the plan includes them,
// Investor Grade and their AI reports. Their own figures, shown as Token Metrics' and never mixed into ours.
//
// The API key lives only here (Hostinger env TOKEN_METRICS_API_KEY), never in the browser. Token Metrics' free plan
// allows few calls a month, so: one call covers the 20 major coins plus the coin asked for (symbols are comma-joined),
// answers are cached (grades and signals 12 h, reports 24 h, in memory and a temp file), an endpoint the plan refuses
// is skipped for 24 h, and a monthly call budget (TOKEN_METRICS_MONTHLY_CALLS, default 450) is never exceeded.
import { NextResponse } from "next/server";
import fs from "fs";
import os from "os";
import path from "path";

export const dynamic = "force-dynamic";
const BASE = process.env.TOKEN_METRICS_BASE || "https://api.tokenmetrics.com/v2"; // override only for local tests
const FILE = path.join(os.tmpdir(), "createcrypto-token-metrics-v1.json");
const MAJORS = ["BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "ADA", "TRX", "AVAX", "LINK", "BCH", "SUI", "DOT", "LTC", "NEAR", "PEPE", "SHIB", "BONK", "WIF", "JUP"];
const TTL = { "trader-grades": 12 * 3600e3, "trading-signals": 12 * 3600e3, "investor-grades": 12 * 3600e3, "ai-reports": 24 * 3600e3 };

const g = (globalThis.__prTM ||= load());
function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return { cache: j.cache || {}, refused: j.refused || {}, month: j.month || "", used: j.used || 0, busy: {} };
  } catch {
    return { cache: {}, refused: {}, month: "", used: 0, busy: {} };
  }
}
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      fs.writeFileSync(FILE, JSON.stringify({ cache: g.cache, refused: g.refused, month: g.month, used: g.used }));
    } catch {}
  }, 500);
}
function budgetLeft() {
  const m = new Date().toISOString().slice(0, 7);
  if (g.month !== m) Object.assign(g, { month: m, used: 0 });
  return Math.max(0, (Number(process.env.TOKEN_METRICS_MONTHLY_CALLS) || 450) - g.used);
}

// Field names differ between Token Metrics' API versions (TM_TRADER_GRADE vs tm_trader_grade…): read them loosely.
function pick(o, ...names) {
  if (!o || typeof o !== "object") return null;
  const keys = Object.keys(o);
  for (const n of names) {
    const want = n.toLowerCase().replace(/[^a-z0-9]/g, "");
    const k = keys.find((x) => x.toLowerCase().replace(/[^a-z0-9]/g, "") === want);
    if (k != null && o[k] != null && o[k] !== "") return o[k];
  }
  return null;
}
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const symOf = (r) => String(pick(r, "TOKEN_SYMBOL", "symbol") || "").toUpperCase();
const dateOf = (r) => {
  const d = pick(r, "DATE", "date", "TIMESTAMP", "datetime");
  const t = d ? Date.parse(d) : NaN;
  return Number.isFinite(t) ? t : 0;
};

async function call(endpoint, params) {
  const key = process.env.TOKEN_METRICS_API_KEY;
  if (!key) return { off: true };
  if (g.refused[endpoint] && Date.now() - g.refused[endpoint].at < 24 * 3600e3) return { refused: g.refused[endpoint].why };
  if (budgetLeft() <= 0) return { budget: true };
  g.used++;
  save();
  const url = `${BASE}/${endpoint}?${new URLSearchParams(params)}`;
  try {
    // Token Metrics' own SDK sends the key as "api_key"; newer docs use "x-api-key": send both
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12000), headers: { accept: "application/json", api_key: key, "x-api-key": key } });
    const j = await r.json().catch(() => null);
    if (r.status === 401 || r.status === 403 || r.status === 402) {
      g.refused[endpoint] = { at: Date.now(), why: (j && (j.message || j.error)) || `HTTP ${r.status}` };
      save();
      return { refused: g.refused[endpoint].why };
    }
    if (!r.ok || !j) return { error: (j && (j.message || j.error)) || `HTTP ${r.status}` };
    const rows = Array.isArray(j.data) ? j.data : Array.isArray(j) ? j : [];
    return { rows };
  } catch (e) {
    return { error: String(e?.message || e).slice(0, 120) };
  }
}

// One cached read of an endpoint for a set of symbols; returns { rows } or a reason it has none
async function cached(endpoint, syms, extra = {}) {
  const id = `${endpoint}:${syms.join(",")}`;
  const hit = g.cache[id];
  if (hit && Date.now() - hit.at < TTL[endpoint]) return hit;
  if (g.busy[id]) return g.busy[id];
  g.busy[id] = (async () => {
    const res = await call(endpoint, { symbol: syms.join(","), limit: "1000", page: "0", ...extra });
    if (res.rows) {
      g.cache[id] = { at: Date.now(), rows: res.rows };
      // drop entries older than a week
      for (const k of Object.keys(g.cache)) if (Date.now() - g.cache[k].at > 7 * 86400e3) delete g.cache[k];
      save();
      return g.cache[id];
    }
    // keep serving the last answer while the API refuses or the budget is spent
    return hit ? { ...hit, stale: true } : res;
  })().finally(() => delete g.busy[id]);
  return g.busy[id];
}

const ymd = (t) => new Date(t).toISOString().slice(0, 10);
const latestBy = (rows) => {
  const m = {};
  for (const r of rows || []) {
    const s = symOf(r);
    if (s && (!m[s] || dateOf(r) > dateOf(m[s]))) m[s] = r;
  }
  return m;
};

function gradeOf(r, rowsAll) {
  if (!r) return null;
  const s = symOf(r);
  const hist = (rowsAll || []).filter((x) => symOf(x) === s).sort((a, b) => dateOf(a) - dateOf(b));
  return {
    date: dateOf(r) || null,
    trader: num(pick(r, "TM_TRADER_GRADE", "TRADER_GRADE")),
    traderChange24h: num(pick(r, "TM_TRADER_GRADE_24H_PCT_CHANGE", "TRADER_GRADE_24H_PCT_CHANGE")),
    ta: num(pick(r, "TA_GRADE", "TM_TA_GRADE")),
    quant: num(pick(r, "QUANT_GRADE", "TM_QUANT_GRADE")),
    history: hist.map((x) => [dateOf(x), num(pick(x, "TM_TRADER_GRADE", "TRADER_GRADE"))]).filter((x) => x[0] && x[1] != null).slice(-30),
  };
}
function signalOf(r, rowsAll) {
  if (!r) return null;
  const s = symOf(r);
  const v = num(pick(r, "TRADING_SIGNAL", "SIGNAL"));
  // the day the current signal started: walk back while the signal stayed the same
  const hist = (rowsAll || []).filter((x) => symOf(x) === s).sort((a, b) => dateOf(b) - dateOf(a));
  let since = dateOf(r);
  for (const x of hist) {
    if (num(pick(x, "TRADING_SIGNAL", "SIGNAL")) !== v) break;
    since = dateOf(x) || since;
  }
  return {
    date: dateOf(r) || null,
    signal: v,
    since: since || null,
    trend: num(pick(r, "TOKEN_TREND", "TREND")),
    signalReturns: num(pick(r, "TRADING_SIGNALS_RETURNS", "TRADING_SIGNAL_RETURNS")),
    holdingReturns: num(pick(r, "HOLDING_RETURNS")),
    traderGrade: num(pick(r, "TM_TRADER_GRADE")),
    investorGrade: num(pick(r, "TM_INVESTOR_GRADE")),
  };
}
function investorOf(r) {
  if (!r) return null;
  return {
    date: dateOf(r) || null,
    investor: num(pick(r, "TM_INVESTOR_GRADE", "INVESTOR_GRADE")),
    change7d: num(pick(r, "TM_INVESTOR_GRADE_7D_PCT_CHANGE", "INVESTOR_GRADE_7D_PCT_CHANGE")),
    fundamental: num(pick(r, "FUNDAMENTAL_GRADE")),
    technology: num(pick(r, "TECHNOLOGY_GRADE")),
    valuation: num(pick(r, "VALUATION_GRADE")),
  };
}
function reportOf(r) {
  if (!r) return null;
  const clip = (t) => (typeof t === "string" && t.trim() ? t.trim().slice(0, 6000) : null);
  const out = { trader: clip(pick(r, "TRADER_REPORT")), fundamental: clip(pick(r, "FUNDAMENTAL_REPORT")), technology: clip(pick(r, "TECHNOLOGY_REPORT")) };
  return out.trader || out.fundamental || out.technology ? out : null;
}
const why = (res) => (res?.off ? "off" : res?.refused ? `not in the plan (${res.refused})` : res?.budget ? "monthly limit reached" : res?.error || null);

export async function GET(req) {
  const noStore = { headers: { "Cache-Control": "no-store" } };
  if (!process.env.TOKEN_METRICS_API_KEY) return NextResponse.json({ enabled: false }, noStore);
  const q = new URL(req.url).searchParams;
  const sym = String(q.get("sym") || "").toUpperCase().replace(/USDT$/, "").replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const scan = q.get("scan") === "1";
  if (!sym && !scan) return NextResponse.json({ enabled: true, error: "sym required" }, { status: 400, ...noStore });

  // one call covers all 20 majors (the Market scan and any of them later); another coin gets its own small call
  const syms = sym && !MAJORS.includes(sym) ? [sym] : MAJORS;
  const range = { startDate: ymd(Date.now() - 30 * 86400e3), endDate: ymd(Date.now()) };
  const [grades, signals] = await Promise.all([cached("trader-grades", syms, range), cached("trading-signals", syms, range)]);
  const gl = latestBy(grades.rows), sl = latestBy(signals.rows);

  if (scan) {
    const out = {};
    for (const s of MAJORS) {
      const gr = gradeOf(gl[s], grades.rows), sg = signalOf(sl[s], signals.rows);
      if (gr || sg) out[s] = { trader: gr?.trader ?? null, traderChange24h: gr?.traderChange24h ?? null, signal: sg?.signal ?? null };
    }
    return NextResponse.json({ enabled: true, coins: out, note: why(grades.rows ? null : grades) }, noStore);
  }

  // per-coin extras, only for the coin asked for
  const [inv, rep] = await Promise.all([cached("investor-grades", [sym], range), cached("ai-reports", [sym])]);
  const body = {
    enabled: true,
    sym,
    grade: gradeOf(gl[sym], grades.rows),
    signal: signalOf(sl[sym], signals.rows),
    investor: investorOf(latestBy(inv.rows)[sym]),
    report: reportOf(latestBy(rep.rows)[sym] || (rep.rows || []).find((r) => symOf(r) === sym)),
    missing: { grade: grades.rows ? null : why(grades), signal: signals.rows ? null : why(signals), investor: inv.rows ? null : why(inv), report: rep.rows ? null : why(rep) },
    stale: Boolean(grades.stale || signals.stale),
    budgetLeft: budgetLeft(),
  };
  return NextResponse.json(body, noStore);
}
