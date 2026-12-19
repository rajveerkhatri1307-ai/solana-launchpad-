// Technical indicators for the Coin Analyzer. Every value is computed from the real
// candles the chart shows: nothing is estimated, smoothed into or invented.

export function cleanCandles(candles) {
  const byTime = new Map();
  for (const c of candles || []) {
    const t = Math.floor(Number(c?.time || 0));
    const o = Number(c?.open), h = Number(c?.high), l = Number(c?.low), cl = Number(c?.close);
    if (t > 0 && cl > 0 && o > 0 && h > 0 && l > 0) byTime.set(t, { time: t, open: o, high: Math.max(h, o, cl), low: Math.min(l, o, cl), close: cl, volume: Math.max(0, Number(c.volume) || 0) });
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export function ema(values, period) {
  const out = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((s, v) => s + v, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function sma(values, period) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function bollinger(values, period = 20, mult = 2) {
  const mid = sma(values, period);
  const upper = new Array(values.length).fill(null);
  const lower = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const m = mid[i];
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) v += (values[j] - m) ** 2;
    const sd = Math.sqrt(v / period);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { mid, upper, lower };
}

// Volume-weighted average price over the loaded bars (needs real volume)
export function vwap(c) {
  let pv = 0, vol = 0;
  return c.map((b) => {
    const tp = (b.high + b.low + b.close) / 3;
    pv += tp * b.volume;
    vol += b.volume;
    return vol > 0 ? pv / vol : null;
  });
}

// Wilder's RSI
export function rsi(values, period = 14) {
  const out = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  out[period] = loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss);
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

export function macd(values, fast = 12, slow = 26, signal = 9) {
  const f = ema(values, fast), s = ema(values, slow);
  const line = values.map((_, i) => (f[i] != null && s[i] != null ? f[i] - s[i] : null));
  const start = line.findIndex((v) => v != null);
  const sig = new Array(values.length).fill(null);
  if (start >= 0) {
    const sub = ema(line.slice(start), signal);
    sub.forEach((v, i) => (sig[start + i] = v));
  }
  const hist = line.map((v, i) => (v != null && sig[i] != null ? v - sig[i] : null));
  return { line, signal: sig, hist };
}

export function atr(c, period = 14) {
  const out = new Array(c.length).fill(null);
  if (c.length <= period) return out;
  const tr = c.map((b, i) => (i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - c[i - 1].close), Math.abs(b.low - c[i - 1].close))));
  let a = tr.slice(1, period + 1).reduce((s, v) => s + v, 0) / period;
  out[period] = a;
  for (let i = period + 1; i < c.length; i++) {
    a = (a * (period - 1) + tr[i]) / period;
    out[i] = a;
  }
  return out;
}

// Swing highs/lows (a bar higher/lower than `w` bars on each side), clustered into levels
export function keyLevels(c, w = 3) {
  if (c.length < w * 2 + 3) return { support: [], resistance: [] };
  const last = c.at(-1).close;
  const highs = [], lows = [];
  for (let i = w; i < c.length - w; i++) {
    let isH = true, isL = true;
    for (let j = i - w; j <= i + w; j++) {
      if (j === i) continue;
      if (c[j].high >= c[i].high) isH = false;
      if (c[j].low <= c[i].low) isL = false;
    }
    if (isH) highs.push({ price: c[i].high, time: c[i].time });
    if (isL) lows.push({ price: c[i].low, time: c[i].time });
  }
  const cluster = (pts) => {
    const sorted = [...pts].sort((a, b) => a.price - b.price);
    const groups = [];
    for (const p of sorted) {
      const g = groups.at(-1);
      if (g && Math.abs(p.price - g.price) / g.price < 0.012) {
        g.touches += 1;
        g.price = (g.price * (g.touches - 1) + p.price) / g.touches;
      } else groups.push({ price: p.price, touches: 1 });
    }
    return groups;
  };
  const support = cluster(lows).filter((g) => g.price < last).sort((a, b) => b.price - a.price).slice(0, 3);
  const resistance = cluster(highs).filter((g) => g.price > last).sort((a, b) => a.price - b.price).slice(0, 3);
  return { support, resistance };
}

// Volume traded at each price band, from real candle volume (spread across each bar's range)
export function volumeProfile(c, bins = 18) {
  if (c.length < 5) return null;
  const lo = Math.min(...c.map((b) => b.low)), hi = Math.max(...c.map((b) => b.high));
  if (!(hi > lo)) return null;
  const size = (hi - lo) / bins;
  const rows = Array.from({ length: bins }, (_, i) => ({ from: lo + i * size, to: lo + (i + 1) * size, vol: 0, buy: 0 }));
  let total = 0;
  for (const b of c) {
    if (!b.volume) continue;
    const a = Math.max(0, Math.floor((b.low - lo) / size)), z = Math.min(bins - 1, Math.floor((b.high - lo) / size));
    const share = b.volume / (z - a + 1);
    for (let i = a; i <= z; i++) {
      rows[i].vol += share;
      if (b.close >= b.open) rows[i].buy += share;
    }
    total += b.volume;
  }
  if (!total) return null;
  const poc = rows.reduce((m, r) => (r.vol > m.vol ? r : m), rows[0]);
  return { rows: rows.reverse(), total, poc: (poc.from + poc.to) / 2 };
}

// A plain-language technical read built from the indicators above.
// Each factor is +1 (bullish), -1 (bearish) or 0, and is shown to the user.
export function technicalRead(c) {
  const n = c.length;
  if (n < 30) return { enough: false, bars: n };
  const closes = c.map((b) => b.close);
  const last = closes.at(-1);
  const e20 = ema(closes, 20).at(-1), e50 = n >= 50 ? ema(closes, 50).at(-1) : null;
  const r = rsi(closes).at(-1);
  const m = macd(closes);
  const mh = m.hist.at(-1), mhPrev = m.hist.at(-2);
  const a = atr(c).at(-1);
  const bb = bollinger(closes);
  const up = bb.upper.at(-1), lo = bb.lower.at(-1);
  const recentVol = c.slice(-10).reduce((s, b) => s + b.volume, 0) / 10;
  const priorVol = c.slice(-40, -10).reduce((s, b) => s + b.volume, 0) / Math.max(1, Math.min(30, n - 10));
  const look = Math.min(n - 1, 20);
  const momentum = ((last - closes[n - 1 - look]) / closes[n - 1 - look]) * 100;

  const f = [];
  f.push({ label: "Price vs EMA 20", value: last >= e20 ? "Above" : "Below", s: last >= e20 ? 1 : -1 });
  if (e50 != null) f.push({ label: "EMA 20 vs EMA 50", value: e20 >= e50 ? "Uptrend" : "Downtrend", s: e20 >= e50 ? 1 : -1 });
  if (r != null) f.push({ label: "RSI (14)", value: r.toFixed(1) + (r >= 70 ? " · overbought" : r <= 30 ? " · oversold" : ""), s: r >= 70 ? -1 : r <= 30 ? 1 : r >= 55 ? 1 : r <= 45 ? -1 : 0 });
  if (mh != null) f.push({ label: "MACD histogram", value: (mh >= 0 ? "Positive" : "Negative") + (mhPrev != null ? (Math.abs(mh) > Math.abs(mhPrev) ? ", growing" : ", fading") : ""), s: mh >= 0 ? 1 : -1 });
  f.push({ label: `Momentum (${look} bars)`, value: (momentum >= 0 ? "+" : "") + momentum.toFixed(2) + "%", s: momentum > 1 ? 1 : momentum < -1 ? -1 : 0 });
  if (priorVol > 0) {
    const ratio = recentVol / priorVol;
    f.push({ label: "Volume trend", value: ratio >= 1 ? `${ratio.toFixed(1)}× higher` : `${(1 / Math.max(ratio, 0.01)).toFixed(1)}× lower`, s: ratio >= 1.3 ? (momentum >= 0 ? 1 : -1) : 0 });
  }
  if (up != null && lo != null) f.push({ label: "Bollinger position", value: last > up ? "Above upper band" : last < lo ? "Below lower band" : `${Math.round(((last - lo) / (up - lo || 1)) * 100)}% of band`, s: 0 });

  const score = f.reduce((s, x) => s + x.s, 0);
  const max = f.filter((x) => x.s !== 0 || true).length;
  const verdict = score >= 3 ? "Strong bullish" : score >= 1 ? "Bullish" : score <= -3 ? "Strong bearish" : score <= -1 ? "Bearish" : "Neutral";
  return {
    enough: true,
    bars: n,
    verdict,
    score,
    max,
    factors: f,
    rsi: r,
    atrPct: a != null ? (a / last) * 100 : null,
    rangeHigh: Math.max(...c.map((b) => b.high)),
    rangeLow: Math.min(...c.map((b) => b.low)),
  };
}

// Stochastic oscillator (%K smoothed by `smooth`, %D = SMA of %K), from real highs, lows and closes
export function stochastic(c, period = 14, smooth = 3, dPeriod = 3) {
  const raw = c.map((b, i) => {
    if (i < period - 1) return null;
    let hi = -Infinity, lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      hi = Math.max(hi, c[j].high);
      lo = Math.min(lo, c[j].low);
    }
    return hi > lo ? ((b.close - lo) / (hi - lo)) * 100 : 50;
  });
  const avg = (vals, p) =>
    vals.map((_, i) => {
      if (i < p - 1) return null;
      let sum = 0;
      for (let j = i - p + 1; j <= i; j++) {
        if (vals[j] == null) return null;
        sum += vals[j];
      }
      return sum / p;
    });
  const k = avg(raw, smooth);
  return { k, d: avg(k, dPeriod) };
}

// Heikin Ashi candles computed from the real candles (a standard way of drawing the same trades)
export function heikinAshi(c) {
  const out = [];
  c.forEach((b, i) => {
    const close = (b.open + b.high + b.low + b.close) / 4;
    const open = i === 0 ? (b.open + b.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    out.push({ time: b.time, open, close, high: Math.max(b.high, open, close), low: Math.min(b.low, open, close) });
  });
  return out;
}
