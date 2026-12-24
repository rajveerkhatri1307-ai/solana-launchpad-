// Public market data of the big exchanges, in one format: 24h price lists, candles, order book and latest
// trades. No keys, no accounts: these are the exchanges' own open endpoints. Every figure is passed on as the
// exchange gave it (numbers only, checked to be finite); a broken or blocked exchange simply answers null.
//
// A ticker alone never says which coin it is (several coins share one): cexCoins.js only ties a pair to a coin
// when its price agrees with the coin's.
import { binanceJson } from "../binance";

const UA = { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; createcrypto/1.0)" };
async function get(url, ms = 9000) {
  const r = await fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`answered ${r.status}`);
  return r.json();
}
const n = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
// "BTC", "USDT", "BTC-USDT", price, open 24h ago (or the exchange's own % change), 24h volume in the quote coin
const row = (sym, quote, pair, price, pct, vol) => ({ sym: String(sym).toUpperCase(), quote: String(quote).toUpperCase(), pair, price: n(price), pct: pct == null || !Number.isFinite(Number(pct)) ? null : Number(pct), vol: n(vol) });
const byOpen = (last, open) => (n(open) > 0 ? (n(last) / n(open) - 1) * 100 : null);
// a joined symbol such as "BTCUSDT"
const QUOTES = ["USDT", "USDC", "USD", "INR", "BTC", "ETH"];
const split = (s) => {
  const q = QUOTES.find((x) => s.endsWith(x) && s.length > x.length);
  return q ? [s.slice(0, -q.length), q] : null;
};
const joined = (list, sym, f) =>
  list
    .map((t) => {
      const p = split(String(sym(t) || "").toUpperCase());
      return p ? f(t, p[0], p[1]) : null;
    })
    .filter(Boolean);
// [time (s), open, high, low, close, volume in the quote coin], oldest first
const candle = (t, o, h, l, c, v) => ({ time: Math.floor(n(t)), open: n(o), high: n(h), low: n(l), close: n(c), volume: n(v) });
const levels = (a, max = 200) => (Array.isArray(a) ? a : []).slice(0, max).map((x) => [n(x[0] ?? x.price), n(x[1] ?? x.quantity ?? x.size)]).filter((x) => x[0] > 0 && x[1] > 0);

const binanceLike = (name, base, tfs) => ({
  name,
  tickers: async () => joined(await get(`${base}/ticker/24hr`, 12000), (t) => t.symbol, (t, s, q) => row(s, q, t.symbol, t.lastPrice, byOpen(t.lastPrice, t.openPrice), t.quoteVolume)),
  candles: async (pair, tf, end) =>
    (await get(`${base}/klines?symbol=${pair}&interval=${tfs[tf]}&limit=500${end ? `&endTime=${end * 1000}` : ""}`)).map((r) => candle(r[0] / 1000, r[1], r[2], r[3], r[4], r[7])),
  book: async (pair) => {
    const d = await get(`${base}/depth?symbol=${pair}&limit=200`);
    return { bids: levels(d.bids), asks: levels(d.asks) };
  },
  trades: async (pair) => (await get(`${base}/trades?symbol=${pair}&limit=60`)).map((t) => ({ t: n(t.time), price: n(t.price), size: n(t.qty), side: t.isBuyerMaker ? "sell" : "buy" })).sort((a, b) => b.t - a.t),
});

export const EXCHANGES = {
  binance: {
    name: "Binance",
    tickers: async () => {
      const list = await binanceJson("/api/v3/ticker/24hr?type=MINI", 12000);
      if (!Array.isArray(list)) throw new Error("no answer");
      // a pair Binance stopped trading keeps its last price in this list: only pairs traded just now count
      const live = list.filter((t) => n(t.count) > 0 && Date.now() - n(t.closeTime) < 20 * 60000);
      return joined(live, (t) => t.symbol, (t, s, q) => row(s, q, t.symbol, t.lastPrice, byOpen(t.lastPrice, t.openPrice), t.quoteVolume));
    },
    // just these pairs (a visitor whose network blocks Binance's stream)
    some: async (pairs) => {
      const list = await binanceJson(`/api/v3/ticker/24hr?type=MINI&symbols=${encodeURIComponent(JSON.stringify(pairs))}`, 6000);
      return joined(Array.isArray(list) ? list : [], (t) => t.symbol, (t, s, q) => row(s, q, t.symbol, t.lastPrice, byOpen(t.lastPrice, t.openPrice), t.quoteVolume));
    },
    candles: async (pair, tf, end) => {
      const list = await binanceJson(`/api/v3/klines?symbol=${pair}&interval=${tf}&limit=500${end ? `&endTime=${end * 1000}` : ""}`);
      return (Array.isArray(list) ? list : []).map((r) => candle(r[0] / 1000, r[1], r[2], r[3], r[4], r[7]));
    },
    book: async (pair) => {
      const d = await binanceJson(`/api/v3/depth?symbol=${pair}&limit=100`);
      return { bids: levels(d?.bids), asks: levels(d?.asks) };
    },
    trades: async (pair) => ((await binanceJson(`/api/v3/trades?symbol=${pair}&limit=60`)) || []).map((t) => ({ t: n(t.time), price: n(t.price), size: n(t.qty), side: t.isBuyerMaker ? "sell" : "buy" })).sort((a, b) => b.t - a.t),
  },
  okx: {
    name: "OKX",
    tickers: async () =>
      (await get("https://www.okx.com/api/v5/market/tickers?instType=SPOT", 12000)).data.map((t) => {
        const [s, q] = String(t.instId).split("-");
        return row(s, q, t.instId, t.last, byOpen(t.last, t.open24h), t.volCcy24h);
      }),
    candles: async (pair, tf, end) => {
      const bar = { "1m": "1m", "5m": "5m", "15m": "15m", "1h": "1H", "4h": "4H", "1d": "1Dutc" }[tf];
      const d = await get(`https://www.okx.com/api/v5/market/${end ? "history-candles" : "candles"}?instId=${pair}&bar=${bar}&limit=300${end ? `&after=${end * 1000}` : ""}`);
      return d.data.map((r) => candle(r[0] / 1000, r[1], r[2], r[3], r[4], r[7])).reverse();
    },
    book: async (pair) => {
      const d = (await get(`https://www.okx.com/api/v5/market/books?instId=${pair}&sz=200`)).data[0];
      return { bids: levels(d.bids), asks: levels(d.asks) };
    },
    trades: async (pair) => (await get(`https://www.okx.com/api/v5/market/trades?instId=${pair}&limit=60`)).data.map((t) => ({ t: n(t.ts), price: n(t.px), size: n(t.sz), side: t.side })),
  },
  bybit: {
    name: "Bybit",
    tickers: async () => joined((await get("https://api.bybit.com/v5/market/tickers?category=spot", 12000)).result.list, (t) => t.symbol, (t, s, q) => row(s, q, t.symbol, t.lastPrice, n(t.price24hPcnt) * 100, t.turnover24h)),
    candles: async (pair, tf, end) => {
      const iv = { "1m": "1", "5m": "5", "15m": "15", "1h": "60", "4h": "240", "1d": "D" }[tf];
      const d = await get(`https://api.bybit.com/v5/market/kline?category=spot&symbol=${pair}&interval=${iv}&limit=500${end ? `&end=${end * 1000}` : ""}`);
      return d.result.list.map((r) => candle(r[0] / 1000, r[1], r[2], r[3], r[4], r[6])).reverse();
    },
    book: async (pair) => {
      const d = (await get(`https://api.bybit.com/v5/market/orderbook?category=spot&symbol=${pair}&limit=200`)).result;
      return { bids: levels(d.b), asks: levels(d.a) };
    },
    trades: async (pair) => (await get(`https://api.bybit.com/v5/market/recent-trade?category=spot&symbol=${pair}&limit=60`)).result.list.map((t) => ({ t: n(t.time), price: n(t.price), size: n(t.size), side: String(t.side).toLowerCase() })),
  },
  kucoin: {
    name: "KuCoin",
    tickers: async () =>
      (await get("https://api.kucoin.com/api/v1/market/allTickers", 12000)).data.ticker.map((t) => {
        const [s, q] = String(t.symbol).split("-");
        return row(s, q, t.symbol, t.last, t.changeRate == null ? null : n(t.changeRate) * 100, t.volValue);
      }),
    candles: async (pair, tf, end) => {
      const type = { "1m": "1min", "5m": "5min", "15m": "15min", "1h": "1hour", "4h": "4hour", "1d": "1day" }[tf];
      const sec = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 }[tf];
      const to = end || Math.floor(Date.now() / 1000) + sec;
      const d = await get(`https://api.kucoin.com/api/v1/market/candles?type=${type}&symbol=${pair}&startAt=${to - sec * 500}&endAt=${to}`);
      // KuCoin: [time, open, close, high, low, volume, turnover], newest first
      return d.data.map((r) => candle(r[0], r[1], r[3], r[4], r[2], r[6])).reverse();
    },
    book: async (pair) => {
      const d = (await get(`https://api.kucoin.com/api/v1/market/orderbook/level2_100?symbol=${pair}`)).data;
      return { bids: levels(d.bids), asks: levels(d.asks) };
    },
    trades: async (pair) => (await get(`https://api.kucoin.com/api/v1/market/histories?symbol=${pair}`)).data.map((t) => ({ t: Math.round(n(t.time) / 1e6), price: n(t.price), size: n(t.size), side: t.side })).sort((a, b) => b.t - a.t).slice(0, 60),
  },
  gate: {
    name: "Gate",
    tickers: async () =>
      (await get("https://api.gateio.ws/api/v4/spot/tickers", 12000)).map((t) => {
        const i = String(t.currency_pair).lastIndexOf("_");
        return row(t.currency_pair.slice(0, i), t.currency_pair.slice(i + 1), t.currency_pair, t.last, t.change_percentage, t.quote_volume);
      }),
    candles: async (pair, tf, end) => {
      const sec = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 }[tf];
      const d = await get(`https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${pair}&interval=${tf}${end ? `&from=${end - sec * 500}&to=${end}` : "&limit=500"}`);
      // Gate: [time, quote volume, close, high, low, open, base volume, closed]
      return d.map((r) => candle(r[0], r[5], r[3], r[4], r[2], r[1]));
    },
    book: async (pair) => {
      const d = await get(`https://api.gateio.ws/api/v4/spot/order_book?currency_pair=${pair}&limit=100`);
      return { bids: levels(d.bids), asks: levels(d.asks) };
    },
    trades: async (pair) => (await get(`https://api.gateio.ws/api/v4/spot/trades?currency_pair=${pair}&limit=60`)).map((t) => ({ t: Math.round(n(t.create_time_ms)), price: n(t.price), size: n(t.amount), side: t.side })),
  },
  bitget: {
    name: "Bitget",
    tickers: async () => joined((await get("https://api.bitget.com/api/v2/spot/market/tickers", 12000)).data, (t) => t.symbol, (t, s, q) => row(s, q, t.symbol, t.lastPr, byOpen(t.lastPr, t.open), t.quoteVolume)),
    candles: async (pair, tf, end) => {
      const g = { "1m": "1min", "5m": "5min", "15m": "15min", "1h": "1h", "4h": "4h", "1d": "1Dutc" }[tf];
      const d = await get(`https://api.bitget.com/api/v2/spot/market/candles?symbol=${pair}&granularity=${g}&limit=500${end ? `&endTime=${end * 1000}` : ""}`);
      return d.data.map((r) => candle(r[0] / 1000, r[1], r[2], r[3], r[4], r[7]));
    },
    book: async (pair) => {
      const d = (await get(`https://api.bitget.com/api/v2/spot/market/orderbook?symbol=${pair}&type=step0&limit=150`)).data;
      return { bids: levels(d.bids), asks: levels(d.asks) };
    },
    trades: async (pair) => (await get(`https://api.bitget.com/api/v2/spot/market/fills?symbol=${pair}&limit=60`)).data.map((t) => ({ t: n(t.ts), price: n(t.price), size: n(t.size), side: t.side })),
  },
  mexc: binanceLike("MEXC", "https://api.mexc.com/api/v3", { "1m": "1m", "5m": "5m", "15m": "15m", "1h": "60m", "4h": "4h", "1d": "1d" }),
  // Indian exchanges: their lists say which coins they offer (prices of thin rupee pairs are never used for a chart)
  coindcx: {
    name: "CoinDCX",
    listOnly: true,
    tickers: async () => {
      const [mk, tk] = await Promise.all([get("https://api.coindcx.com/exchange/v1/markets_details", 15000), get("https://api.coindcx.com/exchange/ticker", 12000)]);
      const px = new Map((Array.isArray(tk) ? tk : []).map((t) => [t.market, t]));
      return (Array.isArray(mk) ? mk : [])
        .filter((m) => m.status === "active")
        .map((m) => {
          const t = px.get(m.coindcx_name) || {};
          // CoinDCX's dollar markets trade on another exchange's order book (ecode "B" = Binance, "KC" = KuCoin…) and
          // carry that exchange's volume: only its own markets (ecode "I", mostly rupees) say what CoinDCX trades
          const own = String(m.ecode || "").toUpperCase() === "I";
          return { ...row(m.target_currency_short_name, m.base_currency_short_name, m.coindcx_name, t.last_price, t.change_24_hour, own ? n(t.volume) : 0), name: m.target_currency_name || "" };
        });
    },
  },
  wazirx: {
    name: "WazirX",
    listOnly: true,
    tickers: async () => (await get("https://api.wazirx.com/sapi/v1/tickers/24hr", 12000)).map((t) => row(t.baseAsset, t.quoteAsset, t.symbol, t.lastPrice, byOpen(t.lastPrice, t.openPrice), n(t.volume) * n(t.lastPrice))),
  },
  coinbase: {
    name: "Coinbase",
    listOnly: true,
    // products carry no price: matched by ticker and the coin's name on Coinbase
    tickers: async () => {
      const [pr, cur] = await Promise.all([get("https://api.exchange.coinbase.com/products", 12000), get("https://api.exchange.coinbase.com/currencies", 12000)]);
      const names = new Map(cur.map((c) => [c.id, c.name]));
      return pr.filter((p) => p.status === "online" && !p.trading_disabled).map((p) => ({ ...row(p.base_currency, p.quote_currency, p.id, 0, null, 0), name: names.get(p.base_currency) || "" }));
    },
  },
};
export const EX_IDS = Object.keys(EXCHANGES);
