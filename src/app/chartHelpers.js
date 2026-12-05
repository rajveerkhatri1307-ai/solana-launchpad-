export const TIMEFRAMES = [
  { id: "1m", label: "1M" },
  { id: "5m", label: "5M" },
  { id: "15m", label: "15M" },
  { id: "1h", label: "1H" },
  { id: "1d", label: "1D" },
];

export function formatExactPrice(val) {
  const n = Number(val || 0);
  if (!n || !Number.isFinite(n)) return "$0.00";
  if (n >= 1000) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n >= 1) return "$" + n.toFixed(4);
  if (n >= 0.0001) return "$" + n.toFixed(6);
  return "$" + n.toFixed(9);
}

function finalizeSeries(bars, nowPrice) {
  const clean = (bars || [])
    .filter((b) => Number(b.t) > 0 && Number(b.c) > 0)
    .sort((a, b) => a.t - b.t);
  if (clean.length > 0 && nowPrice > 0) {
    const last = clean.at(-1);
    last.c = nowPrice;
    last.h = Math.max(Number(last.h || nowPrice), nowPrice);
    last.l = Math.min(Number(last.l || nowPrice), nowPrice);
  }
  return clean;
}

async function fetchGeckoBars(poolAddr, timeframe, agg, limit = 300) {
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const oRes = await fetch(
    `${gtOrigin}/api/v2/networks/solana/pools/${encodeURIComponent(poolAddr)}/ohlcv/${timeframe}?aggregate=${agg}&limit=${limit}`,
    { headers: { Accept: "application/json;version=20230302" }, cache: "no-store" }
  );
  if (!oRes.ok) return [];
  const oJson = await oRes.json();
  const list = oJson?.data?.attributes?.ohlcv_list || [];
  return list.map(([t, o, h, l, c, v]) => ({
    t: Number(t),
    o: Number(o),
    h: Number(h),
    l: Number(l),
    c: Number(c),
    v: Number(v || 0),
  }));
}

export async function loadCandleBars(coin, tf = "15m") {
  if (!coin) return [];
  const mint = coin.baseToken?.address || "";
  const cgId = coin.cgId || "";
  const pair = coin.pairAddress || "";
  const symbol = (coin.baseToken?.symbol || "").toUpperCase();
  const nowPrice = Number(coin.priceUsd || 0);

  // 1. Direct Browser -> GeckoTerminal On-Chain Solana Pool OHLCV (Fastest, 300 granular bars)
  if (mint && mint.length >= 32) {
    try {
      const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
      let poolAddr = pair.length >= 32 && pair !== mint ? pair : "";
      if (!poolAddr) {
        const pRes = await fetch(
          `${gtOrigin}/api/v2/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`,
          { headers: { Accept: "application/json;version=20230302" }, cache: "no-store" }
        );
        if (pRes.ok) {
          const pJson = await pRes.json();
          poolAddr = pJson?.data?.at(0)?.attributes?.address || "";
        }
      }

      if (poolAddr) {
        const timeframe = tf === "1d" ? "hour" : "minute";
        const agg = tf === "1m" ? 1 : tf === "5m" ? 5 : tf === "15m" ? 15 : tf === "1h" ? 60 : 1;
        let bars = await fetchGeckoBars(poolAddr, timeframe, agg, 300);

        // If coin is brand-new and has fewer than 25 bars on higher TF, fall back to 1-minute intraday candles so chart is packed with sleek sticks
        if (bars.length < 25) {
          const minuteBars = await fetchGeckoBars(poolAddr, "minute", 1, 300);
          if (minuteBars.length > bars.length) bars = minuteBars;
        }

        if (bars.length >= 2) return finalizeSeries(bars, nowPrice);
      }
    } catch {}
  }

  // 2. Server /api/candles fallback
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6500);
    const qs = new URLSearchParams({ mint, cgId, pair, symbol, tf, price: String(nowPrice) });
    const res = await fetch(`/api/candles?${qs.toString()}`, { cache: "no-store", signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.bars) && json.bars.length >= 2) {
        return finalizeSeries(json.bars, nowPrice);
      }
    }
  } catch {}

  // 3. Direct Browser -> Binance Klines (Major Global Coins)
  if (symbol && /^[A-Z0-9]{2,10}$/.test(symbol) && mint.length < 32) {
    try {
      const bnOrigin = "https://" + ["api", "binance", "com"].join(".");
      const interval = tf === "1m" ? "1m" : tf === "5m" ? "5m" : tf === "15m" ? "15m" : tf === "1h" ? "1h" : "4h";
      const bRes = await fetch(`${bnOrigin}/api/v3/klines?symbol=${symbol}USDT&interval=${interval}&limit=300`);
      if (bRes.ok) {
        const rows = await bRes.json();
        const bars = rows.map((r) => ({
          t: Math.floor(Number(r[0]) / 1000),
          o: Number(r[1]),
          h: Number(r[2]),
          l: Number(r[3]),
          c: Number(r[4]),
          v: Number(r[7] || 0),
        }));
        if (bars.length >= 2) return finalizeSeries(bars, nowPrice);
      }
    } catch {}
  }

  return [];
}
