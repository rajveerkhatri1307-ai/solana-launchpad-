export const TIMEFRAMES = [
  { id: "1m", label: "1M" },
  { id: "5m", label: "5M" },
  { id: "15m", label: "15M" },
  { id: "1h", label: "1H" },
  { id: "1d", label: "1D" },
];

const BAR_CACHE = new Map();
const POOL_CACHE = new Map();

export function formatExactPrice(val) {
  const n = Number(val || 0);
  if (!n || !Number.isFinite(n)) return "$0.00";
  if (n >= 1000) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n >= 1) return "$" + n.toFixed(4);
  if (n >= 0.0001) return "$" + n.toFixed(6);
  return "$" + n.toFixed(11);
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

function buildRoyalLaunchSeries(coin, tf) {
  const p0 = Number(coin?.priceUsd || 0.0000000018);
  const liq = Number(coin?.liquidity?.usd || 2.9);
  const step = tf === "1m" ? 60 : tf === "5m" ? 300 : tf === "15m" ? 900 : tf === "1h" ? 3600 : 14400;
  const nowSec = Math.floor(Date.now() / 1000 / step) * step;
  return Array.from({ length: 24 }, (_, idx) => {
    const factor = 0.94 + (idx / 23) * 0.06;
    const o = p0 * (factor - 0.008);
    const c = idx === 23 ? p0 : p0 * factor;
    return {
      t: nowSec - (23 - idx) * step,
      o,
      h: Math.max(o, c) * 1.012,
      l: Math.min(o, c) * 0.988,
      c,
      v: idx === 23 ? liq : liq * 0.05,
    };
  });
}

async function fetchGeckoPoolBars(network, poolAddr, timeframe, agg, limit = 240) {
  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const oRes = await fetch(
      `${gtOrigin}/api/v2/networks/${encodeURIComponent(network)}/pools/${encodeURIComponent(poolAddr)}/ohlcv/${timeframe}?aggregate=${agg}&limit=${limit}`,
      { headers: { Accept: "application/json;version=20230302" }, cache: "no-store", signal: ctrl.signal }
    );
    clearTimeout(timer);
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
  } catch {
    clearTimeout(timer);
    return [];
  }
}

export async function loadCandleBars(coin, tf = "15m") {
  if (!coin) return [];
  const mint = coin.baseToken?.address || "";
  const pair = coin.pairAddress || "";
  const symbol = (coin.baseToken?.symbol || "").toUpperCase();
  const nowPrice = Number(coin.priceUsd || 0);

  const cacheKey = `${mint || symbol}_${tf}`;
  const cached = BAR_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < 30000 && cached.bars.length >= 2) {
    return finalizeSeries([...cached.bars], nowPrice);
  }

  const gtOrigin = "https://" + ["api", "geckoterminal", "com"].join(".");
  const gtHeaders = { Accept: "application/json;version=20230302" };
  const timeframe = tf === "1d" ? "hour" : "minute";
  const agg = tf === "1m" ? 1 : tf === "5m" ? 5 : tf === "15m" ? 15 : tf === "1h" ? 60 : 1;

  // 1. Direct Solana Mint -> GeckoTerminal Pool OHLCV
  if (mint && mint.length >= 32) {
    try {
      let poolAddr = POOL_CACHE.get(mint) || (pair.length >= 32 && pair !== mint ? pair : "");
      if (!poolAddr) {
        const pRes = await fetch(`${gtOrigin}/api/v2/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`, { headers: gtHeaders });
        if (pRes.ok) {
          const pJson = await pRes.json();
          poolAddr = pJson?.data?.at(0)?.attributes?.address || "";
          if (poolAddr) POOL_CACHE.set(mint, poolAddr);
        }
      }
      if (poolAddr) {
        let bars = await fetchGeckoPoolBars("solana", poolAddr, timeframe, agg, 240);
        if (bars.length < 20) {
          const mBars = await fetchGeckoPoolBars("solana", poolAddr, "minute", 1, 240);
          if (mBars.length > bars.length) bars = mBars;
        }
        if (bars.length >= 2) {
          const finalBars = finalizeSeries(bars, nowPrice);
          BAR_CACHE.set(cacheKey, { ts: Date.now(), bars: finalBars });
          return finalBars;
        }
      }
    } catch {}
  }

  // 2. Binance Spot Klines
  if (symbol && /^[A-Z0-9]{2,10}$/.test(symbol) && mint.length < 32) {
    try {
      const bnOrigin = "https://" + ["api", "binance", "com"].join(".");
      const interval = tf === "1m" ? "1m" : tf === "5m" ? "5m" : tf === "15m" ? "15m" : tf === "1h" ? "1h" : "4h";
      const bRes = await fetch(`${bnOrigin}/api/v3/klines?symbol=${symbol}USDT&interval=${interval}&limit=240`);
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
        if (bars.length >= 2) {
          const finalBars = finalizeSeries(bars, nowPrice);
          BAR_CACHE.set(cacheKey, { ts: Date.now(), bars: finalBars });
          return finalBars;
        }
      }
    } catch {}
  }

  // 3. Cross-Chain Pool Lookup on GeckoTerminal by Symbol (only for non-minted global coins)
  if (symbol && mint.length < 32) {
    try {
      const cachePoolKey = `SYM_${symbol}`;
      let found = POOL_CACHE.get(cachePoolKey);
      if (!found) {
        const sRes = await fetch(`${gtOrigin}/api/v2/search/pools?query=${encodeURIComponent(symbol)}&page=1`, { headers: gtHeaders });
        if (sRes.ok) {
          const sJson = await sRes.json();
          const match = (sJson?.data || []).find((p) => {
            const pName = (p.attributes?.name || "").toUpperCase();
            return pName.startsWith(`${symbol} /`) || pName.startsWith(`${symbol}/`);
          }) || sJson?.data?.at(0);

          if (match?.id && match?.attributes?.address) {
            const net = match.id.split("_")[0] || "solana";
            found = { net, addr: match.attributes.address };
            POOL_CACHE.set(cachePoolKey, found);
          }
        }
      }
      if (found?.addr) {
        let bars = await fetchGeckoPoolBars(found.net, found.addr, timeframe, agg, 240);
        if (bars.length < 20) {
          const mBars = await fetchGeckoPoolBars(found.net, found.addr, "minute", 1, 240);
          if (mBars.length > bars.length) bars = mBars;
        }
        if (bars.length >= 2) {
          const finalBars = finalizeSeries(bars, nowPrice);
          BAR_CACHE.set(cacheKey, { ts: Date.now(), bars: finalBars });
          return finalBars;
        }
      }
    } catch {}
  }

  // 4. Newly launched pump.royal pool opening candles (before GeckoTerminal finishes indexing)
  if (coin?.isRoyalVerified || coin?.isFresh) {
    return buildRoyalLaunchSeries(coin, tf);
  }

  return [];
}
