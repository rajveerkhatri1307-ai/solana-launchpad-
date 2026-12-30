"use client";

// Real candles this browser already holds, so a tapped coin's chart is drawn in the first frame while the
// newest candles load. Filled from three places, never from guesses:
//   - /api/chart-pack: the charts the server keeps ready for the rows on screen (sent after the table loads),
//   - the table's own small-chart fetches (the same pool's 5-minute candles from GeckoTerminal),
//   - charts opened earlier in this visit.
// A copy is shown only while it is under 10 minutes old, and any fresh real series replaces it.
import { openTf } from "./chartOpen";

const MEM = new Map(); // key -> { t: ms, tf, c: [{time,open,high,low,close,volume}], rank }
const MAX = 160;
export const MEMORY_MS = 10 * 60000;

export const chartKey = (addr, pool, tf) => `${addr}:${pool || ""}:${tf}`;

export function rememberChart(key, tf, candles, rank = 1, t = Date.now()) {
  if (!Array.isArray(candles) || candles.length < 2) return;
  const old = MEM.get(key);
  if (old && old.t > t && old.rank >= rank) return;
  MEM.delete(key);
  MEM.set(key, { t, tf, rank, c: candles });
  while (MEM.size > MAX) MEM.delete(MEM.keys().next().value);
}

export function recallChart(key) {
  const v = MEM.get(key);
  return v && Date.now() - v.t < MEMORY_MS ? v : null;
}

const ASKED = new Map(); // address -> when the server was last asked for its chart
// Told about the rows the server had no chart ready for (browserSparklines.js fetches their real candles itself)
let onMissing = null;
export function setMissingCharts(fn) {
  onMissing = fn;
}
let waiting = null;
let pending = new Map();
let lastSent = 0;

async function send() {
  waiting = null;
  const items = [...pending.values()].slice(0, 24);
  pending = new Map();
  if (!items.length || document.visibilityState !== "visible") return;
  lastSent = Date.now();
  for (const it of items) ASKED.set(it.cg || it.addr, Date.now());
  while (ASKED.size > 600) ASKED.delete(ASKED.keys().next().value);
  try {
    const r = await fetch("/api/chart-pack", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }), cache: "no-store" });
    const packs = r.ok ? (await r.json())?.packs || {} : {};
    const missing = [];
    for (const it of items) {
      const p = packs[it.cg || it.addr];
      if (!p?.c?.length) {
        // not ready on the server yet: ask again in half a minute
        ASKED.set(it.cg || it.addr, Date.now() - 150000);
        missing.push(it);
        continue;
      }
      const candles = p.c.map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }));
      rememberChart(chartKey(it.cg || it.addr, it.cg ? "" : it.pair, it.cg ? "15m" : openTf(it.born)), p.tf, candles, 1, Number(p.at) || Date.now());
    }
    if (missing.length && onMissing) onMissing(missing);
  } catch {}
}

/**
 * Asks for the charts of the rows on screen: [{ addr, pair, chain, cg, born }]. Rows asked for in the last
 * 3 minutes are skipped; requests are bundled and go out at most every 4 seconds, never while saving data.
 */
export function requestCharts(rows) {
  if (typeof window === "undefined" || navigator.connection?.saveData) return;
  const now = Date.now();
  for (const r of rows || []) {
    const id = r?.cg || r?.addr;
    if (!id || now - (ASKED.get(id) || 0) < 180000) continue;
    pending.set(id, r);
  }
  if (!pending.size || waiting) return;
  waiting = setTimeout(send, Math.max(350, 4000 - (now - lastSent)));
}
