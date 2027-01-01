// The chart editor's language. Words ("4 hour chart, mark support in red, test buying when RSI is under 30") become a
// short list of actions, either read right here in the browser (readOrder: English, Hinglish, Hindi; instant, no AI) or
// written by the AI (api/lab-ai). Both pass cleanActions, so nothing but these actions can ever reach the chart.
//
// Prices on the chart come from real candles or from the visitor: an action points at a real place ("H1" = the newest
// swing high, "LO" = the lowest candle on screen, "R1" = the nearest resistance, "ema50"…), and a bare number is only
// taken when the visitor said it or a real figure of the chart matches it (cleanActions' `known`).
import { keyLevels, volumeProfile } from "../analyzerMath";
import { OPS, PARTS, periodLevels, series, zigzag } from "./engine";

export const TFS = ["15s", "30s", "1m", "5m", "15m", "1h", "4h", "1d"];
export const TYPES = { candles: "candles", hollow: "hollow candles", heikin: "Heikin Ashi candles", bars: "bars", line: "a line", area: "an area", baseline: "a baseline chart" };
export const SCALES = { auto: 0, log: 1, percent: 2 };
export const INDICATORS = {
  ema9: "EMA 9", ema21: "EMA 21", ema50: "EMA 50", sma20: "SMA 20", sma50: "SMA 50", sma200: "SMA 200", bb: "Bollinger Bands", vwap: "VWAP", vol: "volume", volma: "average volume",
  rsi: "RSI", macd: "MACD", stoch: "Stochastic",
  st: "Supertrend", ich: "Ichimoku cloud", dc: "Donchian channel", kc: "Keltner channel", psar: "Parabolic SAR", pivots: "pivot points",
  adx: "ADX / DMI", obv: "on-balance volume", cci: "CCI", mfi: "Money Flow Index", willr: "Williams %R", atr: "ATR",
};
export const LAYERS = {
  levels: "support and resistance",
  trend: "trend lines",
  channel: "channel",
  shape: "chart patterns",
  structure: "highs and lows",
  zones: "buy and sell zones",
  gaps: "price gaps",
  diverge: "divergences",
  days: "day, week and month lines",
  sessions: "trading sessions",
  volume: "busiest prices",
  fib: "Fibonacci levels",
  vwap: "average price since a candle",
  ahead: "range ahead",
  alike: "look-alikes",
};
export const TOOL_IDS = ["story", "read", "mtf", "volat", "volume", "compare", "structure", "shapes", "candles", "signals", "diverge", "moves", "alike", "levels", "zones", "days", "sessions", "vwap", "test", "replay", "guess", "ahead", "season", "risk", "notes", "layouts"];
export const COLORS = { red: "#f6465d", green: "#0ecb81", blue: "#38bdf8", yellow: "#facc15", orange: "#f59e0b", purple: "#c084fc", pink: "#f472b6", white: "#e5e7eb", cyan: "#22d3ee" };
export const DRAW = { hline: "horizontal line", vline: "vertical line", trend: "trend line", ray: "ray", arrow: "arrow", rect: "box", ellipse: "circle", channel: "channel", fib: "Fibonacci", measure: "price range", long: "long trade", short: "short trade", text: "text" };
const WHICH = new Set(["last", "all", ...Object.keys(DRAW)]);
const NAMED = new Set(["last", "ema9", "ema21", "ema50", "sma20", "sma50", "sma200", "vwap", "bbU", "bbL", "poc", "dayOpen", "dayHigh", "dayLow", "weekOpen", "weekHigh", "weekLow", "monthOpen"]);
const REF = /^(HI|LO|NOW|START|[HLSR]([1-9]|1[0-2]))$/;

/* ---------- real places on the chart ---------- */
/** What words can point at: the newest swing highs H1, H2… and lows L1, L2…, the screen's HI and LO, S1/R1…, NOW, START. */
export function chartRefs(c, view) {
  const n = c.length;
  const refs = {};
  if (n < 2) return refs;
  const inView = view?.from > 0 ? c.filter((b) => b.time >= view.from && b.time <= view.to) : c.slice(-160);
  const seen = inView.length > 1 ? inView : c;
  let hi = seen[0];
  let lo = seen[0];
  for (const b of seen) {
    if (b.high > hi.high) hi = b;
    if (b.low < lo.low) lo = b;
  }
  refs.HI = { t: hi.time, p: hi.high };
  refs.LO = { t: lo.time, p: lo.low };
  refs.NOW = { t: c[n - 1].time, p: c[n - 1].close };
  refs.START = { t: seen[0].time, p: seen[0].open };
  const z = zigzag(c, 2.2).reverse();
  const count = { H: 0, L: 0 };
  for (const p of z) {
    const k = p.hi ? "H" : "L";
    if (count[k] < 12) refs[`${k}${++count[k]}`] = { t: p.t, p: p.p };
  }
  const lv = keyLevels(c);
  lv.support.forEach((l, i) => (refs[`S${i + 1}`] = { t: seen[0].time, p: l.price, touches: l.touches }));
  lv.resistance.forEach((l, i) => (refs[`R${i + 1}`] = { t: seen[0].time, p: l.price, touches: l.touches }));
  return refs;
}
const LINE_OF = { ema9: ["ema", 9], ema21: ["ema", 21], ema50: ["ema", 50], sma20: ["sma", 20], sma50: ["sma", 50], sma200: ["sma", 200], bbU: ["bbU", 20], bbL: ["bbL", 20] };
/** One of the chart's own figures by name (null when the candles don't reach that far). */
export function namedPrice(name, c, step) {
  if (name === "last") return c.at(-1)?.close ?? null;
  if (LINE_OF[name]) return series(c, { k: LINE_OF[name][0], n: LINE_OF[name][1] }).at(-1) ?? null;
  if (name === "poc") return volumeProfile(c, 36)?.poc ?? null;
  if (name === "vwap") {
    let pv = 0;
    let v = 0;
    for (const b of c) {
      pv += ((b.high + b.low + b.close) / 3) * (b.volume || 0);
      v += b.volume || 0;
    }
    return v > 0 ? pv / v : null;
  }
  const want = { dayOpen: "Today's open", dayHigh: "Yesterday's high", dayLow: "Yesterday's low", weekOpen: "This week's open", weekHigh: "Last week's high", weekLow: "Last week's low", monthOpen: "This month's open" }[name];
  return want ? periodLevels(c, step).find((l) => l.name === want)?.p ?? null : null;
}
/** The price an action means: a number, a real place or line of the chart, moved by a percentage if asked. */
export function priceOf(spec, { c, refs, step }) {
  if (typeof spec === "number") return spec > 0 ? spec : null;
  if (!spec) return null;
  const base = refs[spec.of]?.p ?? namedPrice(spec.of, c, step);
  return base > 0 ? base * (1 + (spec.pct || 0) / 100) : null;
}
/** The candle at (or just before) a moment. */
const candleAt = (c, t) => {
  let lo = 0;
  let hi = c.length - 1;
  if (t <= c[0].time) return c[0];
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (c[m].time <= t) lo = m;
    else hi = m - 1;
  }
  return c[lo];
};
/** The (time, price) an action means. */
export function pointOf(spec, ctx) {
  if (!spec) return null;
  const { c, refs, step } = ctx;
  if (spec.at) {
    const r = refs[spec.at];
    return r ? { t: r.t, p: r.p * (1 + (spec.pct || 0) / 100) } : null;
  }
  let b = null;
  let t = null;
  if (spec.ago != null) b = c[Math.max(0, c.length - 1 - spec.ago)];
  else if (spec.t) {
    // a date means the visitor's own clock; a daily candle is a UTC day
    t = Date.parse(step >= 86400 ? `${spec.t.slice(0, 10)}T00:00:00Z` : spec.t.length > 10 ? spec.t.replace(" ", "T") : `${spec.t}T00:00`) / 1000;
    if (!Number.isFinite(t) || t > c.at(-1).time + 400 * step) return null;
    b = candleAt(c, t);
  }
  if (!b) return null;
  const side = { high: b.high, low: b.low, open: b.open, close: b.close }[spec.p];
  const p = side ?? (spec.p == null ? b.close : priceOf(spec.p, ctx));
  return p > 0 ? { t: t != null && t > c.at(-1).time ? t : b.time, p } : null;
}

/* ---------- only these actions, in only this shape ---------- */
const num = (v, lo, hi) => {
  const n = typeof v === "string" ? Number(v.replace(/[$,%\s]/g, "")) : Number(v);
  return v !== "" && v != null && Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};
const txt = (v, n = 80) => String(v ?? "").replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const oneOf = (v, set) => (typeof v === "string" && Object.hasOwn(set, v) ? v : null);
const listOf = (v, set) => [...new Set((Array.isArray(v) ? v : [v]).filter((x) => typeof x === "string" && Object.hasOwn(set, x)))];
const colorOf = (v) => (typeof v === "string" ? COLORS[v.toLowerCase()] || (/^#[0-9a-f]{6}$/i.test(v) ? v : null) : null);

const part = (p) => {
  if (typeof p === "number") return { k: "num", v: p };
  if (!p || !Object.hasOwn(PARTS, p.k)) return null;
  if (p.k === "num") return num(p.v, -1e12, 1e12) == null ? null : { k: "num", v: Number(p.v) };
  const d = PARTS[p.k].n;
  return d ? { k: p.k, n: Math.round(num(p.n, 1, 400) ?? d) } : { k: p.k };
};
export const cleanRule = (r) => {
  const a = part(r?.a);
  const b = part(r?.b);
  return a && b && a.k !== "num" && Object.hasOwn(OPS, r.op) ? { a, op: r.op, b } : null;
};
const rules = (v) => (Array.isArray(v) ? v : []).map(cleanRule).filter(Boolean).slice(0, 4);
export function cleanStrategy(s) {
  const ins = rules(s?.in);
  if (!ins.length) return null;
  const out = { side: s.side === "short" ? "short" : "long", in: ins, out: rules(s.out) };
  for (const [k, hi] of [["stop", 90], ["take", 1000], ["trail", 90]]) {
    const v = num(s[k], 0.05, hi);
    if (v) out[k] = v;
  }
  const hold = num(s.hold, 1, 1000);
  if (hold) out.hold = Math.round(hold);
  if (!out.out.length && !out.stop && !out.take && !out.trail && !out.hold) out.hold = 20; // it has to end somehow
  return out;
}

/**
 * The actions in a raw list that this chart can do. `known(n)` says whether a bare price is real: said by the visitor or
 * one of the chart's own figures (left out: any price is taken, for words read from the visitor directly).
 */
export function cleanActions(raw, known = () => true) {
  const price = (v) => {
    if (typeof v === "string" && (REF.test(v) || NAMED.has(v))) return { of: v };
    if (v && typeof v === "object") {
      if (typeof v.of === "string" && (REF.test(v.of) || NAMED.has(v.of))) return { of: v.of, ...(num(v.pct, -95, 1000) ? { pct: num(v.pct, -95, 1000) } : {}) };
      return null;
    }
    const n = num(v, 1e-14, 1e12);
    return n && known(n) ? n : null;
  };
  const point = (v) => {
    if (typeof v === "string") v = REF.test(v) ? { at: v } : null;
    if (!v || typeof v !== "object") return null;
    if (typeof v.at === "string" && REF.test(v.at)) return { at: v.at, ...(num(v.pct, -95, 1000) ? { pct: num(v.pct, -95, 1000) } : {}) };
    const side = ["high", "low", "open", "close"].includes(v.p) ? v.p : v.p == null ? null : price(v.p);
    if (v.p != null && side == null) return null;
    const ago = num(v.ago, 0, 20000);
    if (ago != null) return { ago: Math.round(ago), p: side };
    if (typeof v.t === "string" && /^\d{4}-\d\d-\d\d([ T]\d\d:\d\d)?/.test(v.t)) return { t: v.t.slice(0, 16), p: side };
    return null;
  };
  const looks = (a) => {
    const o = {};
    const c = colorOf(a.color);
    if (c) o.color = c;
    const w = num(a.width, 1, 5);
    if (w) o.width = w;
    if (["solid", "dash", "dot"].includes(a.dash)) o.dash = a.dash;
    return o;
  };
  const out = [];
  for (const a of (Array.isArray(raw) ? raw : []).slice(0, 14)) {
    if (!a || typeof a !== "object") continue;
    const add = (x) => x && out.push({ do: a.do, ...x });
    switch (a.do) {
      case "coin":
        if (/[\p{L}\p{N}]/u.test(txt(a.q, 60))) add({ q: txt(a.q, 60) });
        break;
      case "tf":
        if (TFS.includes(a.v)) add({ v: a.v });
        break;
      case "type":
        if (oneOf(a.v, TYPES)) add({ v: a.v });
        break;
      case "scale":
        if (oneOf(a.v, SCALES)) add({ v: a.v });
        break;
      case "ind":
      case "layer": {
        const set = a.do === "ind" ? INDICATORS : LAYERS;
        const on = a.on ? listOf(a.on, set) : [];
        const off = a.off === "all" ? Object.keys(set) : a.off ? listOf(a.off, set).filter((x) => !on.includes(x)) : [];
        if (on.length || off.length) add({ on, off });
        break;
      }
      case "zoom": {
        const n = num(a.n, 5, 20000);
        const from = point(a.from);
        const sec = num(a.sec, 60, 40 * 365 * 86400);
        if (["in", "out", "all", "now"].includes(a.v)) add({ v: a.v });
        else if (sec) add({ sec });
        else if (n) add({ n: Math.round(n) });
        else if (from) add({ from, to: point(a.to) });
        break;
      }
      case "draw": {
        const k = oneOf(a.k, DRAW);
        if (!k) break;
        const text = txt(a.text, 60);
        const base = { k, ...looks(a), ...(text ? { text } : {}) };
        if (k === "hline") {
          const p = price(a.p);
          if (p) add({ ...base, p });
        } else if (k === "vline") {
          const p = point(a.a ?? a.p);
          if (p) add({ ...base, a: p });
        } else if (k === "text") {
          const p = point(a.a);
          if (p && text) add({ ...base, a: p });
        } else if (k === "long" || k === "short") {
          const p = point(a.a) || { at: "NOW" };
          const stop = price(a.stop) ?? (num(a.stopPct, 0.05, 95) ? { of: "entry", pct: num(a.stopPct, 0.05, 95) } : null);
          const take = price(a.target) ?? (num(a.targetPct, 0.05, 1000) ? { of: "entry", pct: num(a.targetPct, 0.05, 1000) } : null);
          add({ ...base, a: p, ...(price(a.entry) ? { entry: price(a.entry) } : {}), stop, take });
        } else {
          const p = point(a.a);
          const q = point(a.b);
          if (p && q) add({ ...base, a: p, b: q, ...(a.extend ? { extend: true } : {}) });
        }
        break;
      }
      case "mark": {
        const r = rules(a.if);
        if (r.length) add({ if: r, ...looks(a), ...(txt(a.text, 12) ? { text: txt(a.text, 12) } : {}) });
        break;
      }
      case "edit": {
        const which = WHICH.has(a.which) ? a.which : /^#\d{1,3}$/.test(a.which) ? a.which : "last";
        const x = looks(a);
        if (typeof a.text === "string") x.text = txt(a.text, 60);
        const p = a.p != null ? price(a.p) : null;
        if (p) x.p = p;
        const move = num(a.movePct, -90, 1000);
        if (move) x.movePct = move;
        for (const k of ["extend", "hidden", "locked"]) if (typeof a[k] === "boolean") x[k] = a[k];
        if (Object.keys(x).length) add({ which, ...x });
        break;
      }
      case "erase":
        add({ which: WHICH.has(a.which) || /^#\d{1,3}$/.test(a.which) ? a.which : a.which === "layers" ? "layers" : "last" });
        break;
      case "vwap": {
        const p = point(a.from);
        if (p) add({ from: p });
        break;
      }
      case "why": {
        const p = point(a.from) || point({ t: a.t });
        add(p ? { from: p } : { pick: ["up", "down"].includes(a.pick) ? a.pick : "any" });
        break;
      }
      case "test":
        add(cleanStrategy(a.s || a) && { s: cleanStrategy(a.s || a) });
        break;
      case "tool":
        if (TOOL_IDS.includes(a.v)) add({ v: a.v });
        break;
      case "compare":
        if (txt(a.q, 40)) add({ q: txt(a.q, 40) });
        break;
      case "alert": {
        const p = price(a.p);
        if (p) add({ p });
        break;
      }
      case "replay":
        add({ n: Math.round(num(a.n, 10, 5000) ?? 100) });
        break;
      case "undo":
      case "markup":
      case "picture":
      case "csv":
      case "full":
        add({});
        break;
      default:
    }
  }
  return out;
}

/* ---------- reading plain words ---------- */
// whole words and phrases, longest first: Hindi and Hinglish become the English the reader below knows
const SAME = [
  ["markup", "mark up|mark it up|mark this up|mark this chart up|mark the chart up|draw everything important"],
  ["golden cross", "golden cross"], ["death cross", "death cross"],
  ["trend line", "ट्रेंड लाइन|ट्रेंडलाइन|trendline|trend lain|trend lines|trendlines"],
  ["levels", "support and resistance|support & resistance|support resistance|support aur resistance|सपोर्ट और रेजिस्टेंस|सपोर्ट रेजिस्टेंस|supports and resistances|s/r levels|s/r|sr levels|key levels|important levels"],
  ["zones", "supply and demand zones|supply and demand|demand and supply|buy and sell zones|buy zones|sell zones|order blocks|order block|supply zones|demand zones|supply demand"],
  ["structure", "market structure|higher highs and higher lows|higher highs|lower lows|highs and lows|swing highs and lows|swings"],
  ["days", "yesterday's high and low|yesterdays high and low|yesterday high and low|previous day high and low|previous day levels|day and week lines|day lines|week lines|last week's high and low|daily and weekly levels|weekly levels|daily levels|kal ka high low"],
  ["patterns", "chart patterns|chart pattern|classic patterns|pattern|पैटर्न|head and shoulders|double top|double bottom|triangles|wedges|flags"],
  ["show", "दिखाओ|दिखा दो|दिखाइए|दिखाएं|दिखाना|dikhao|dikha do|dikhado|dikhaao|dikhana|dikhaiye|dikhaye|turn on|switch on|enable|add|put on|put|display|chalu karo|on karo|with"],
  ["remove", "हटाओ|हटा दो|मिटाओ|मिटा दो|hatao|hata do|hatado|mitao|mita do|mitado|nikalo|nikal do|turn off|switch off|disable|hide|delete|erase|clear|clean|get rid of|take off|band karo|off karo|saaf karo|without"],
  ["draw", "बनाओ|बना दो|खींचो|लगाओ|लगा दो|banao|bana do|banado|kheencho|khicho|khincho|lagao|laga do|lagado|daalo|dalo|daal do|mark|plot|make a|place"],
  ["change", "बदलो|badlo|badal do|make|set|turn|karo do"],
  ["red", "लाल|laal|lal"], ["green", "हरा|हरी|hara|hari"], ["blue", "नीला|नीली|neela|neeli|nila|nili"], ["yellow", "पीला|पीली|peela|peeli|pila|pili|golden|gold"], ["orange", "नारंगी|narangi"], ["purple", "बैंगनी|baingani|violet"], ["pink", "गुलाबी|gulabi"], ["white", "सफेद|safed"],
  ["and", "और|फिर|aur|phir|fir|then|also|plus|तथा"],
  ["all", "सब कुछ|सारी|सारे|सब|sab kuch|sabkuch|sab|sabhi|saari|sari|saare|sare|everything|every thing"],
  ["last", "पिछले|पिछला|पिछली|आखिरी|pichle|pichla|pichli|aakhri|akhri|past|previous|recent"],
  ["line", "लाइन|रेखा|lain|lines|lines ko"], ["chart", "चार्ट|charts|graph"], ["candles", "कैंडल|candle|bars back|candlesticks|candlestick|sticks"],
  ["days", "दिनों|दिन|din|dino"], ["weeks", "हफ्ते|हफ़्ते|hafte|hafta|week"], ["months", "महीने|mahine|mahina|month"], ["hours", "घंटे|घंटा|ghante|ghanta|hour|hrs|hr"], ["minutes", "मिनट|minute|mins|min"],
  ["high", "सबसे ऊपर|top price|highest point|highest|the top|sabse upar"], ["low", "सबसे नीचे|lowest point|lowest|the bottom|sabse neeche"],
  ["above", "ऊपर|se upar|upar|over|greater than|more than|higher than|bigger than|exceeds"], ["below", "नीचे|se neeche|se niche|neeche|niche|under|less than|lower than|smaller than"],
  ["crosses above", "crosses over|crosses up over|goes above|moves above|rises above|breaks above|cross above|crossing above|upar jaye|upar jaaye"], ["crosses below", "crosses under|goes below|goes under|moves below|falls below|drops below|breaks below|dips below|cross below|crossing below|neeche jaye|neeche jaaye"],
  ["buy", "खरीदो|खरीद|kharido|kharid|enter|go long"], ["sell", "बेचो|बेच|becho|bech do|exit|close it"], ["when", "जब|jab|if|whenever|where|every time"],
  ["zoom in", "bada karo|bada kar do|paas se|zoom karo|closer|zoom in more|magnify"], ["zoom out", "chhota karo|chota karo|door se|dur se|further out|zoom out more"],
  ["compare", "तुलना करो|तुलना|tulna karo|tulna|versus|against|vs"], ["alert", "अलर्ट|bata dena|batana|tell me|notify me|remind me|alarm|ping me"],
  ["explain", "समझाओ|समझा दो|samjhao|samjha do|kya hua|what happened|what is happening|what's happening|tell the story|story"],
].flatMap(([to, from]) => from.split("|").map((f) => [f, to])).sort((a, b) => b[0].length - a[0].length);
const FILLER = new Set("the a an on in to at of for me my please now this that it its is are be with from can could you i want need would like just also again only here there chart graph lines line ko ka ki ke mein me par pe se do karo kardo kar de dena wali wala wale zara bhai mujhe chahiye ye yeh is us thoda ek hai hain ho to se tak and so then ok okay hey hi करो कर दो दे को का की के में पर से वाली वाला एक ये यह है पे तक भाई मुझे चाहिए".split(" "));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const SAME_RE = new RegExp(`(?<![\\p{L}\\p{N}\\p{M}])(${SAME.map(([f]) => esc(f)).join("|")})(?![\\p{L}\\p{N}\\p{M}])`, "giu");
const SAME_TO = new Map(SAME);
export const plain = (text) =>
  ` ${String(text || "").toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[।!?]/g, " ").replace(/(\d),(?=\d{2,3}(\D|$))/g, "$1").replace(/\s+/g, " ")} `
    .replace(SAME_RE, (m) => SAME_TO.get(m.toLowerCase()) ?? m)
    .replace(/\s+/g, " ")
    .trim();

const NUM = "([\\d.]+)\\s*(k|m|lakh|thousand)?";
/** "45k", "$1,20,000", "0.0000012" as a number. */
const amount = (d, unit) => {
  const n = Number(d);
  return Number.isFinite(n) && n > 0 ? n * ({ k: 1e3, thousand: 1e3, lakh: 1e5, m: 1e6 }[unit] || 1) : null;
};
/** Every price the visitor wrote. */
export function saidPrices(text) {
  const out = [];
  for (const m of plain(text).matchAll(new RegExp(NUM + "(?![\\p{L}%])", "gu"))) {
    const v = amount(m[1].replace(/\.$/, ""), m[2]);
    if (v) out.push(v);
  }
  return out;
}

/** The day words mean ("23 december", "dec 23 2025", "yesterday"), as YYYY-MM-DD on the visitor's clock. */
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
function saidDay(s, now = new Date()) {
  const text = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const back = (n) => text(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
  if (/\b(yesterday|kal)\b|कल/.test(s)) return back(1);
  if (/\b(today|aaj)\b|आज/.test(s)) return back(0);
  const month = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
  const a = s.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${month}(?: (\\d{4}))?`));
  const b = a ? null : s.match(new RegExp(`\\b${month} (\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))?\\b`));
  const [d, m, y] = a ? [a[1], a[2], a[3]] : b ? [b[2], b[1], b[3]] : [];
  if (!d || Number(d) < 1 || Number(d) > 31) return null;
  const at = new Date(Number(y) || now.getFullYear(), MONTHS.indexOf(m), Number(d));
  if (!y && at > now) at.setFullYear(at.getFullYear() - 1);
  return text(at);
}

const IND_WORDS = [
  ["ema9", "ema 9|9 ema|ema9"], ["ema21", "ema 21|21 ema|ema21"], ["ema50", "ema 50|50 ema|ema50"], ["sma20", "sma 20|20 sma|sma20|20 day average|20 days average|20 dma|20 ma|ma 20|ma20"], ["sma50", "sma 50|50 sma|50 days average|50 days moving average|50 day average|50 day moving average|50 dma|50 ma|ma 50|ma50|50 day ma"],
  ["sma200", "sma 200|200 sma|200 days average|200 days moving average|200 day average|200 day moving average|200 dma|200 ma|ma 200|ma200|200 day ma|200 average|sma200"], ["bb", "bollinger bands|bollinger band|bollinger|bb"], ["vwap", "vwap"], ["volma", "average volume|volume average|volume ma"], ["vol", "volume bars|volume"], ["rsi", "rsi"], ["macd", "macd"], ["stoch", "stochastic|stoch"],
];
// indicators whose names hold words that mean an automatic drawing ("channel", "trend") or another indicator ("volume"):
// read before those
const IND_FIRST = [
  ["st", "supertrend|super trend"], ["dc", "donchian channels|donchian channel|donchian"], ["kc", "keltner channels|keltner channel|keltner"], ["ich", "ichimoku cloud|ichimoku|kumo"],
  ["cci", "commodity channel index|cci"], ["obv", "on balance volume|on-balance volume|obv"], ["mfi", "money flow index|mfi"], ["psar", "parabolic sar|psar|sar"],
  ["pivots", "pivot points|pivot levels|pivots|pivot"], ["adx", "directional movement|adx|dmi"], ["willr", "williams %r|williams r|williams"], ["atr", "average true range|atr"],
];
const LAYER_WORDS = [
  ["levels", "levels|support|resistance"], ["trend", "trend line|trend"], ["channel", "channel|channels"], ["shape", "patterns"], ["structure", "structure"], ["zones", "zones|zone"], ["gaps", "fair value gaps|fair value gap|price gaps|fvg|gaps|gap|imbalances"],
  ["diverge", "divergences|divergence"], ["days", "days"], ["sessions", "trading sessions|sessions|session"], ["volume", "volume profile|busiest prices|busiest price|poc|value area"], ["fib", "fibonacci levels|fibonacci|fib levels|fib"], ["ahead", "range ahead|expected range|possible range|cone|where can it go|price range ahead"], ["alike", "look-alikes|lookalikes|look alikes|similar stretches|similar moves|similar past|has this happened before|happened before"],
];
// what each tool is for, in visitors' words (longest first within a tool)
const TOOL_WORDS = [
  ["moves", "biggest moves|biggest move|big moves|largest moves|biggest candles|biggest jumps|biggest drops|biggest falls|biggest rises"],
  ["season", "best hours to trade|best hours|best hour|best time to trade|best times to trade|best time|which hours|best days to trade|best days|best day|best weekday|weekdays|hours of the day"],
  ["vwap", "average price paid|average paid|avg price paid|average cost|average buy price"],
  ["risk", "risk calculator|position size|position sizing|lot size|how much to buy|how much should i buy"],
  ["replay", "practice trading|practice trade|practice|paper trading|paper trade"],
  ["volat", "how wild is it|how wild|how volatile is it|how volatile|volatility"],
  ["story", "tell me the story|the story|story|the explain|explain|summary|summarize|summarise"],
  ["read", "quick read|technical read|technical analysis|read the chart"],
  ["signals", "classic signals|signals"],
  ["guess", "guess the next move|guess the next|guess game|guess"],
  ["notes", "my notes|notes"],
  ["layouts", "saved layouts|layouts"],
  ["mtf", "other timeframes|multi timeframe|all timeframes|higher timeframes|higher timeframe"],
];
const has = (s, words) => {
  const m = s.match(new RegExp(`(?<![\\p{L}\\p{N}])(${words.split("|").map(esc).join("|")})(?![\\p{L}\\p{N}])`, "iu"));
  return m ? m[0] : null;
};
const cut = (s, w) => s.replace(w, " ").replace(/\s+/g, " ").trim();
export const left = (s, extra = []) => s.split(/[\s,.;:]+/).filter((w) => w && !FILLER.has(w) && !extra.includes(w));

/** One condition in words: "rsi below 30", "price crosses above ema 50", "volume 3x average", "20 candles high". */
export function readRule(text) {
  let s = ` ${plain(text)} `.replace(/\bthe\b|\bits\b|\bis\b|\bits own\b/g, " ").replace(/\s+/g, " ").trim();
  if (/golden cross/.test(s)) return { a: { k: "sma", n: 50 }, op: "up", b: { k: "sma", n: 200 } };
  if (/death cross/.test(s)) return { a: { k: "sma", n: 50 }, op: "down", b: { k: "sma", n: 200 } };
  let m = s.match(/^volume (?:above )?([\d.]+) ?(?:x|times|×)/);
  if (m) return { a: { k: "volX", n: 20 }, op: "above", b: { k: "num", v: Number(m[1]) } };
  m = s.match(/^(?:it |price )?(falls|fall|drops|drop|dips|dip|loses|girta|gire|rises|rise|jumps|jump|gains|gain|pumps|chadhe|badhe) (?:by )?(?:more than |above )?([\d.]+) ?(?:%|percent)(?: in (\d+)(?: candles)?)?/);
  if (m) {
    const down = /^(fall|drop|dip|lose|gir)/.test(m[1]);
    return m[3] ? { a: { k: "chg", n: Number(m[3]) }, op: down ? "below" : "above", b: { k: "num", v: (down ? -1 : 1) * Number(m[2]) } } : { a: { k: "body" }, op: down ? "below" : "above", b: { k: "num", v: (down ? -1 : 1) * Number(m[2]) } };
  }
  m = s.match(/(?:breakout|breaks out|new high|breaks) ?(?:of |above )?(?:the )?(?:last )?(\d+)?(?: (?:candles|days))?(?: high)?$/);
  if (m && /breakout|breaks out|new high|high$/.test(s)) return { a: { k: "close" }, op: "above", b: { k: "hh", n: Number(m[1]) || 20 } };
  if (/macd (crosses above|turns up|crosses up|up|positive|turns positive|bullish)/.test(s)) return { a: { k: "macd" }, op: "up", b: { k: "macdS" } };
  if (/macd (crosses below|turns down|crosses down|down|negative|turns negative|bearish)/.test(s)) return { a: { k: "macd" }, op: "down", b: { k: "macdS" } };
  const op = [["crosses above", "up"], ["crosses below", "down"], ["crosses", "up"], ["above", "above"], ["below", "below"], [">", "above"], ["<", "below"], ["touches", "below"], ["hits", "below"]].find(([w]) => s.includes(w));
  if (!op) return null;
  const [l, r] = [s.slice(0, s.indexOf(op[0])).trim(), s.slice(s.indexOf(op[0]) + op[0].length).trim()];
  const side = (w, first) => {
    let q;
    if ((q = w.match(/^rsi ?(\d+)?$/))) return { k: "rsi", n: Number(q[1]) || 14 };
    if ((q = w.match(/^(?:stochastic|stoch) ?(\d+)?$/))) return { k: "stoch", n: Number(q[1]) || 14 };
    if ((q = w.match(/^ema ?(\d+)$/) || w.match(/^(\d+) ?ema$/))) return { k: "ema", n: Number(q[1]) };
    if ((q = w.match(/^(?:sma|ma) ?(\d+)$/) || w.match(/^(\d+) ?(?:sma|ma)$/) || w.match(/^(\d+)(?: (?:days|candles))? (?:moving )?average$/))) return { k: "sma", n: Number(q[1]) };
    if (/^(?:upper|top) (?:bollinger ?)?(?:band)?$/.test(w) || /^bollinger (?:upper|top)/.test(w)) return { k: "bbU", n: 20 };
    if (/^(?:low|lower|bottom) (?:bollinger ?)?(?:band)?$/.test(w) || /^bollinger (?:lower|bottom|low)/.test(w)) return { k: "bbL", n: 20 };
    if (/^(?:middle|mid) (?:bollinger ?)?(?:band)?$/.test(w)) return { k: "bbM", n: 20 };
    if ((q = w.match(/^(?:last )?(\d+) (?:candles |days )?high$/))) return { k: "hh", n: Number(q[1]) };
    if ((q = w.match(/^(?:last )?(\d+) (?:candles |days )?low$/))) return { k: "ll", n: Number(q[1]) };
    if (first && /^(?:price|it|close|coin)?$/.test(w)) return { k: "close" };
    if (first && w === "volume") return { k: "vol" };
    if (!first && /^average(?: volume)?$/.test(w)) return { k: "volA", n: 20 };
    if (!first && (q = w.match(new RegExp(`^\\$?${NUM}$`)))) return { k: "num", v: amount(q[1], q[2]) ?? Number(q[1]) };
    return null;
  };
  let a = side(l, true);
  let b = side(r, false);
  // "touches the lower band" = closes below it, the top one = above it
  let o = op[1];
  if ((op[0] === "touches" || op[0] === "hits") && b?.k === "bbU") o = "above";
  if (a?.k === "sma" && b?.k === "sma" && op[0] === "crosses") o = "up";
  return a && b ? { a, op: o, b } : null;
}
/** "buy when rsi below 30 and price above 200 ema, sell when rsi above 60, stop 5%, target 12%" */
export function readStrategy(text) {
  let s = plain(text).replace(/\bshow\b/g, " ").replace(/\s+/g, " ").trim().replace(/^(please )?(back ?test|test|try|check)( a strategy| strategy| buying| this)?[: ,]*/, "");
  if (/^when /.test(s)) s = `buy ${s}`;
  const out = { side: "long", in: [], out: [] };
  const pick = (re, k) => {
    const m = s.match(re);
    if (m) {
      out[k] = Number(m[1] ?? m[2]);
      s = s.replace(m[0], " ");
    }
  };
  pick(/(?:with )?(?:a )?trailing (?:stop )?(?:loss )?(?:of |at )?([\d.]+) ?(?:%|percent)/, "trail");
  pick(/(?:with )?(?:a )?(?:stop ?-?loss|stop|sl)(?: loss)? (?:of |at )?([\d.]+) ?(?:%|percent)|([\d.]+) ?(?:%|percent) (?:stop ?loss|stop|sl)\b/, "stop");
  pick(/(?:with )?(?:a )?(?:take profit|target|tp|profit)(?: of| at)? ([\d.]+) ?(?:%|percent)|([\d.]+) ?(?:%|percent) (?:take profit|target|tp|profit)\b/, "take");
  pick(/(?:hold|sell after|close after|exit after|keep)(?: it)?(?: for)? (\d+) candles/, "hold");
  const m = s.match(/(buy|short|sell short|go short)(?:ing)? when (.+?)(?:[,;]? ?(?:and )?(?:then )?(?:sell|cover|close)(?: it)? when (.+))?$/);
  if (!m) return null;
  if (/short/.test(m[1])) out.side = "short";
  const split = (v) => String(v || "").split(/ and |,/).map((x) => x.trim()).filter((x) => left(x).length);
  for (const [k, v] of [["in", m[2]], ["out", m[3]]])
    for (const w of split(v)) {
      const r = readRule(w);
      if (!r) return null;
      out[k].push(r);
    }
  return cleanStrategy(out);
}

/**
 * Reads an order without any AI. `coins` = tickers and names this page knows (Map lower-case → ticker).
 * Returns { actions, sure }: sure only when every word was understood.
 */
// words around an order that ask for it without changing it ("find the patterns", "where is support")
const ASKS = ["find", "spot", "detect", "identify", "highlight", "add", "plot", "put", "what", "where", "when", "which", "is", "are", "me", "on", "lines", "line"];
export function readOrder(text, { coins = new Map() } = {}) {
  const whole = plain(text);
  if (!whole) return { actions: [], sure: false };
  const quoted = String(text).match(/["“'‘](.{1,60}?)["”'’](?!\w)/)?.[1];
  // a strategy or a "mark every candle where" order is one sentence, commas and all
  if (/\b(buy|short|test|backtest|back test)\b.*\bwhen\b/.test(whole)) {
    const s = readStrategy(text);
    return s ? { actions: [{ do: "test", s }], sure: true } : { actions: [], sure: false };
  }
  let m = whole.match(/^(?:show |draw |highlight |find )?(?:me )?(?:all |every |each )?(?:the )?(?:candles? |times? |places? |it )?when (.+)$/);
  if (m) {
    const r = m[1].split(" and ").map(readRule);
    if (r.every(Boolean)) return { actions: [{ do: "mark", if: r }], sure: true };
    // "where is support" reads as "when is support": not a rule, so the words are read as an order below
    if (!/^when (is|are) /.test(whole)) return { actions: [], sure: false };
  }
  m = whole.replace(/\b(?:show|draw|and)\b/g, " ").replace(/\s+/g, " ").trim().match(/^(?:a )?(long|short|buy|sell)(?: trade| position)?(?: from| at)?(?: here| now)?(.*)$/);
  if (m && /(stop|sl|target|tp|risk)/.test(m[2])) {
    const st = m[2].match(/(?:stop ?loss|stop|sl) ?(?:of |at )?([\d.]+) ?(?:%|percent)/) || m[2].match(/([\d.]+) ?(?:%|percent) (?:stop ?loss|stop|sl)/);
    const tp = m[2].match(/(?:target|tp|take profit) ?(?:of |at )?([\d.]+) ?(?:%|percent)/) || m[2].match(/([\d.]+) ?(?:%|percent) (?:target|tp|take profit)/);
    if (st || tp) return { actions: [{ do: "draw", k: /long|buy/.test(m[1]) ? "long" : "short", stopPct: st ? Number(st[1]) : undefined, targetPct: tp ? Number(tp[1]) : undefined }], sure: true };
  }
  // words the visitor wants on the chart, at a place the chart knows
  if (quoted && /\b(write|text|note|label|likho|likh do)\b|लिखो|लिख दो/.test(whole)) {
    const rest = whole.replace(plain(quoted), " ");
    const at = has(rest, "high") ? "HI" : has(rest, "low") ? "LO" : has(rest, "here|now|last") ? "NOW" : null;
    if (at) return { actions: [{ do: "draw", k: "text", a: { at }, text: quoted }], sure: true };
  }
  // why did it move: on a day, or the biggest move on screen
  if (/^(but )?(why|kyu|kyun|kyon|kyo)\b|^क्यों|\b(kyu|kyun|kyon|kyo) (gira|gir|girna|badha|chadha|utha|crash|pump|dump|up|down)|क्यों (गिरा|बढ़ा|चढ़ा|गिर)|(gira|badha|chadha) (kyu|kyun|kyon|kyo)\b|(गिरा|बढ़ा|चढ़ा) क्यों/.test(whole)) {
    const down = /fall|fell|crash|drop|dump|down|red|gir|low|loss|dip|sink|sank|गिर/.test(whole);
    const up = !down && /rise|rose|pump|jump|up\b|green|badh|chadh|uth|rally|high|बढ़|चढ़/.test(whole);
    const day = saidDay(whole);
    if (day) return { actions: [{ do: "why", from: { t: day } }], sure: true };
    if (down || up || left(whole, ["why", "biggest", "move", "moved", "did", "was", "happened", "big", "coin"]).length <= 1) return { actions: [{ do: "why", pick: down ? "down" : up ? "up" : "any" }], sure: !/\d/.test(whole) };
  }
  const actions = [];
  let sure = true;
  let verb = "";
  const body = whole.replace(/\b(ema|sma|ma)\s*(\d{1,3})((?:\s*(?:,|and|&|\/)?\s*\d{1,3}\b)+)/g, (all, k, a, more) => [a, ...more.match(/\d{1,3}/g)].map((n) => `${k} ${n}`).join(" , "));
  for (let s of body.split(/\s*(?:,|;|\+|&| and )\s*/).filter(Boolean)) {
    const v = has(s, "remove") ? "remove" : has(s, "show|draw|find|spot|detect|identify|highlight|add|plot|put") ? "show" : "";
    if (v) verb = v;
    const off = verb === "remove";
    const done = (a, rest) => {
      actions.push(a);
      if (left(rest, ["show", "draw", "remove", "change", "all", "last", ...ASKS]).length) sure = false;
    };
    // whole-chart orders
    if (/^(mark ?up|markup|analyse|analyze|analysis|read)( this| it| the)?( chart)?( for me)?$/.test(s) || /^(what do you see|draw all important|show all important|draw all|draw up)( line| levels)?$/.test(s)) { actions.push({ do: "markup" }); continue; }
    if (/^explain\b/.test(s) && left(s, ["explain"]).length <= 1) { actions.push({ do: "tool", v: "story" }); continue; }
    if (/^undo\b/.test(s)) { actions.push({ do: "undo" }); continue; }
    if (/full ?screen/.test(s)) { done({ do: "full" }, s.replace(/full ?screen/, "")); continue; }
    if (/(save|download|share|take)\b.*(picture|image|photo|screenshot|png)|^(screenshot|snapshot|picture)$/.test(s)) { actions.push({ do: "picture" }); continue; }
    if (/(csv|excel|spreadsheet)/.test(s)) { actions.push({ do: "csv" }); continue; }
    // a tool asked for by what it does: opens it at once, no AI needed
    if (!off) {
      const tw = TOOL_WORDS.find(([, w]) => has(s, w));
      if (tw) {
        const f = has(s, tw[1]);
        done(tw[0] === "replay" ? { do: "replay", n: 100 } : { do: "tool", v: tw[0] }, cut(s, f).replace(/\b(find|open|mark|show|see|use|start|me|the|my|a|for|of|this|chart|tool|to)\b/g, " "));
        continue;
      }
    }
    // candle patterns have their own tool, which marks every one of them
    if (!off && (m = has(s, "candle patterns|candle pattern|candles patterns|candles pattern|candlestick patterns|candlestick pattern|hammers|hammer|bullish engulfing|bearish engulfing|engulfing|shooting stars|shooting star|dojis|doji"))) { done({ do: "tool", v: "candles" }, cut(s, m).replace(/\b(every|each|find|mark|patterns?|candles?)\b/g, " ")); continue; }
    // zoom
    if ((m = has(s, "zoom in"))) { done({ do: "zoom", v: "in" }, cut(s, m)); continue; }
    if ((m = has(s, "zoom out"))) { done({ do: "zoom", v: /full|all/.test(s) ? "all" : "out" }, cut(s, m).replace(/fully|full|all/, "")); continue; }
    if (/^(show )?(whole chart|full chart|full history|whole history|all history|all candles|fit|fit chart|reset zoom)$/.test(s)) { actions.push({ do: "zoom", v: "all" }); continue; }
    if (/^(go to |jump to |show )?(now|latest|today|latest candles|the end)$/.test(s)) { actions.push({ do: "zoom", v: "now" }); continue; }
    if ((m = s.replace(/ (?:show|zoom)$/, "").match(/^(?:show |zoom |zoom to |go to )?(?:me )?(?:the )?last (\d+)? ?(candles|minutes|hours|days|weeks|months)$/))) {
      const n = Number(m[1]) || 1;
      const sec = { minutes: 60, hours: 3600, days: 86400, weeks: 604800, months: 2592000 }[m[2]];
      actions.push(sec ? { do: "zoom", sec: n * sec } : { do: "zoom", n: Math.max(5, n) });
      continue;
    }
    // replay
    if ((m = s.match(/^(?:start )?replay(?: (?:from )?(?:last )?(\d+)?(?: candles)?(?: back| ago)?)?$/))) { actions.push({ do: "replay", n: Number(m[1]) || 100 }); continue; }
    // alert at a price
    if ((m = s.match(new RegExp(`alert.*?\\$?${NUM}(?! ?%)`))) && !off) { actions.push({ do: "alert", p: amount(m[1], m[2]) }); continue; }
    // compare with a coin
    if ((m = s.match(/^compare(?: it| this)?(?: with| to| and| show)? (.+?)(?: chart)?$/))) {
      const w = left(m[1]).join(" ");
      if (coins.has(w)) { actions.push({ do: "compare", q: coins.get(w) }); continue; }
      sure = false;
      continue;
    }
    // looks of what is already drawn
    const color = Object.keys(COLORS).find((c) => has(s, c));
    const width = has(s, "thicker|thick|bold|mota|moti") ? 3 : has(s, "thinner|thin|patla|patli") ? 1 : null;
    const dash = has(s, "dashed") ? "dash" : has(s, "dotted") ? "dot" : has(s, "solid") ? "solid" : null;
    const named = [["trend", "trend line"], ["hline", "horizontal line|price line"], ["rect", "box|boxes|rectangle|rectangles"], ["text", "text|writing|note"], ["fib", "fibonacci|fib"], ["channel", "channel"], ["vline", "vertical line"], ["long", "long trade"], ["short", "short trade"]].find(([, w]) => has(s, w));
    const looksOnly = (color || width || dash) && /^(change )?/.test(s) && (has(s, "change|it|that|this|last|all") || named) && !has(s, "show|draw") && !new RegExp(`(at|on) \\$?\\d`).test(s);
    if (looksOnly) {
      let rest = s;
      for (const w of [color, has(s, "thicker|thick|bold|mota|moti|thinner|thin|patla|patli"), has(s, "dashed|dotted|solid"), "change", "all", "last", "drawings", "drawing", named && has(s, named[1])].filter(Boolean)) rest = cut(rest, w);
      done({ do: "edit", which: has(s, "all") ? "all" : named ? named[0] : "last", ...(color ? { color } : {}), ...(width ? { width } : {}), ...(dash ? { dash } : {}) }, rest);
      continue;
    }
    if (!off && /golden cross|death cross/.test(s)) {
      done({ do: "mark", if: [readRule(s)], text: /golden/.test(s) ? "Golden" : "Death" }, s.replace(/golden cross|death cross/g, " "));
      continue;
    }
    // a horizontal line at a price or a real place
    if ((m = s.match(new RegExp(`(?:line|show|draw)?.*?\\b(?:at|on|line)\\b (?:the )?\\$?${NUM}(?! ?(?:%|minutes|hours|days|candles|ema|sma))\\b`))) && !off && has(s, "line|draw|show|at") && !(/^m/.test(m[2] || "") && /^(1|5|15)$/.test(m[1]) && !has(s, "line|draw"))) {
      const text2 = quoted || "";
      let rest = cut(s, m[0]);
      if (color) rest = cut(rest, color);
      done({ do: "draw", k: "hline", p: amount(m[1], m[2]), ...(color ? { color } : {}), ...(dash ? { dash } : {}), ...(text2 ? { text: text2 } : {}) }, rest);
      continue;
    }
    // removing
    if (off && /^(all|all of it|drawings|all drawings|all line|line|chart|all from chart|drawing)$/.test(s.replace(/\b(remove|the|my|ko|do|karo)\b/g, " ").replace(/\s+/g, " ").trim())) { actions.push({ do: "erase", which: "all" }, { do: "erase", which: "layers" }); continue; }
    if (off && /^(last|it|that|this|last (line|one|drawing))$/.test(s.replace(/\b(remove|the|my|ko|do|karo)\b/g, " ").replace(/\s+/g, " ").trim())) { actions.push({ do: "erase", which: "last" }); continue; }
    // candle size, with anything else said in the same breath left for the readers below
    const tfm = s.match(/(?<![\p{L}\p{N}])(15|30) ?s(?:ec(?:onds?)?)?(?![\p{L}])|(?<![\p{L}\p{N}])(1|5|15|one|five|fifteen) ?m(?:in(?:utes?)?)?(?![\p{L}])|(?<![\p{L}\p{N}])(1|4|one|four) ?h(?:ours?|r)?(?![\p{L}])|(?<![\p{L}])hourly(?![\p{L}])|(?<![\p{L}])daily(?![\p{L}])|(?<![\p{L}\p{N}])(1|one) ?d(?:ays?)?(?![\p{L}])/u);
    let size = null;
    if (tfm && !has(s, "last|average|ema|sma") && !off) {
      const w = { one: "1", five: "5", fifteen: "15", four: "4" };
      size = { do: "tf", v: tfm[1] ? `${tfm[1]}s` : tfm[2] ? `${w[tfm[2]] || tfm[2]}m` : tfm[3] ? `${w[tfm[3]] || tfm[3]}h` : /hourly/.test(tfm[0]) ? "1h" : "1d" };
      s = cut(s, tfm[0]);
      if (!left(s, ["change", "show", "open", "candles", "time", "frame", "timeframe", "switch", "go", "size", "view", "draw", "last", "all"]).length) {
        actions.push(size);
        continue;
      }
    }
    // coin
    if ((m = s.match(/^(?:open|go to|switch to|load|change to|change|show me|show|take me to)?\s*(.+?)(?: ka| ki)?(?: chart)?$/)) && !off) {
      const w = left(m[1], ["show", "open"]).join(" ");
      if (coins.has(w) && (/chart$|^(open|go to|switch to|load|change to|show me|take me to)/.test(s) || w === s)) {
        actions.push({ do: "coin", q: coins.get(w) });
        if (size) actions.push(size);
        continue;
      }
    }
    if (size) actions.push(size);
    // chart type and scale
    const type = [["heikin", "heikin ashi|heikin|heiken ashi"], ["hollow", "hollow candles|hollow"], ["baseline", "baseline"], ["area", "area chart|area"], ["bars", "ohlc bars|bar chart|bars"], ["line", "line chart"], ["candles", "candles chart|normal candles|candles"]].find(([, w]) => has(s, w));
    if (type && !off) {
      let rest = cut(s, has(s, type[1]));
      for (const x of ["change", "show", "switch", "use", "back", "type"]) rest = cut(rest, x);
      done({ do: "type", v: type[0] }, rest);
      continue;
    }
    const scale = [["log", "log scale|logarithmic|log"], ["percent", "percent scale|percentage scale|% scale"], ["auto", "normal scale|auto scale|linear scale"]].find(([, w]) => has(s, w));
    if (scale) {
      let rest = cut(s, has(s, scale[1]));
      for (const x of ["change", "show", "use", "scale", "switch"]) rest = cut(rest, x);
      done({ do: "scale", v: off ? "auto" : scale[0] }, rest);
      continue;
    }
    // indicators and automatic drawings, several in one breath
    let rest = s;
    const ind = [];
    const lay = [];
    if (has(rest, "moving averages|averages|ema lines|emas")) (ind.push("ema9", "ema21", "ema50"), (rest = cut(rest, has(rest, "moving averages|averages|ema lines|emas"))));
    if (has(rest, "all indicators|indicators") && off) (ind.push(...Object.keys(INDICATORS).filter((x) => x !== "vol")), (rest = cut(rest, has(rest, "all indicators|indicators"))));
    for (const [id, w] of IND_FIRST) {
      const f = has(rest, w);
      if (f) (ind.push(id), (rest = cut(rest, f)));
    }
    for (const [id, w] of [["volume", "volume profile|busiest prices|busiest price|poc|value area"], ...LAYER_WORDS]) {
      const f = has(rest, w);
      if (f) (lay.push(id), (rest = cut(rest, f)));
    }
    for (const [id, w] of IND_WORDS) {
      const f = has(rest, w);
      if (f) (ind.push(id), (rest = cut(rest, f)));
    }
    if (ind.length) actions.push(off ? { do: "ind", off: [...new Set(ind)] } : { do: "ind", on: [...new Set(ind)] });
    if (lay.length) actions.push(off ? { do: "layer", off: [...new Set(lay)] } : { do: "layer", on: [...new Set(lay)] });
    // a colour or a leftover word on an automatic drawing is more than this reader knows
    if ((!ind.length && !lay.length) || left(rest, ["show", "draw", "remove", "all", "auto", "automatic", "indicator", "indicators", "nearest", "key", "important", "main", ...ASKS]).length) sure = false;
  }
  return { actions, sure: sure && actions.length > 0 };
}

/* ---------- saying what was done ---------- */
const partText = (p, f) => (p.k === "num" ? (p.v >= 1e4 || (p.v > 0 && p.v < 0.01) ? f(p.v) : String(p.v)) : `${PARTS[p.k].name}${PARTS[p.k].n ? ` ${p.n}` : ""}`);
export const ruleText = (r, f = String) => `${partText(r.a, f)} ${OPS[r.op]} ${partText(r.b, f)}`;
export const strategyText = (s, f) =>
  [
    `${s.side === "short" ? "Short" : "Buy"} when ${s.in.map((r) => ruleText(r, f)).join(" and ")}`,
    s.out.length ? `${s.side === "short" ? "close" : "sell"} when ${s.out.map((r) => ruleText(r, f)).join(" or ")}` : null,
    s.stop ? `stop ${s.stop}%` : null,
    s.take ? `target ${s.take}%` : null,
    s.trail ? `trailing stop ${s.trail}%` : null,
    s.hold ? `leave after ${s.hold} candles` : null,
  ].filter(Boolean).join(", ");

/** Tickers and names an order may use for a coin, without the words that already mean something here ("core", "band"…). */
export function coinWords(list) {
  const out = new Map();
  for (const [sym, name] of list)
    for (const w of [sym, name]) {
      const k = String(w || "").toLowerCase().trim();
      if (k.length < 2 || out.has(k) || plain(k) !== k || !left(k).length || Object.hasOwn(COLORS, k) || TFS.includes(k)) continue;
      if ([...IND_FIRST, ...IND_WORDS, ...LAYER_WORDS].some(([, v]) => has(k, v)) || /^(line|chart|show|draw|remove|open|zoom|candles?|trend|high|low|last|now|all|why|test|buy|sell|short|long|area|bars?|log|text|box|note|alert|compare|replay|undo|picture)$/.test(k)) continue;
      out.set(k, String(sym).toUpperCase());
    }
  return out;
}
