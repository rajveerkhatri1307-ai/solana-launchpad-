// The maths behind the calculator tools, as plain functions: the tools draw them and the tools robot
// (api/toolsBot.js) works each one out again with an example whose answer is known (CALC_CHECKS below).
const ok = (x) => (Number.isFinite(x) ? x : NaN);

export const percentChange = (from, to) => ({ pct: from > 0 ? ((to - from) / from) * 100 : NaN, x: from > 0 ? to / from : NaN });

export const capPrice = ({ supply, price, target }) => ({
  cap: ok(price * supply),
  priceAt: supply > 0 ? target / supply : NaN,
  x: supply > 0 && price > 0 ? target / supply / price : NaN,
});

export function positionSize({ account, risk, entry, stop }) {
  const loss = (account * risk) / 100;
  const per = Math.abs(entry - stop); // what one coin loses at the stop (a short's stop is above its entry)
  const coins = per > 0 && entry > 0 ? loss / per : NaN;
  return { loss, coins, size: coins * entry, short: stop > entry };
}

// "100 @ 0.001" lines: dollars spent @ price
export const parseBuys = (text) =>
  String(text || "")
    .split("\n")
    .map((l) => l.split("@").map((s) => Number(String(s).replace(/[$,\s]/g, ""))))
    .filter(([a, p]) => a > 0 && p > 0);
export function averageEntry(rows) {
  const spent = rows.reduce((s, [a]) => s + a, 0);
  const coins = rows.reduce((s, [a, p]) => s + a / p, 0);
  return { spent, coins, avg: coins > 0 ? spent / coins : NaN };
}

// Fee and slippage are taken on the buy and again on the sell
export function breakEven({ fee, slip }) {
  const c = (fee + slip) / 100;
  return c < 1 ? (1 / ((1 - c) * (1 - c)) - 1) * 100 : NaN;
}

export function compound({ start, rate, periods }) {
  const end = start * Math.pow(1 + rate / 100, periods);
  return { end, pct: start > 0 ? (end / start - 1) * 100 : NaN };
}

export const minReceived = ({ out, pct }) => ({ min: out * (1 - pct / 100), risk: out * (pct / 100) });

export const lpShare = ({ mine, total, tvl }) => ({ pct: total > 0 ? (mine / total) * 100 : NaN, value: total > 0 ? (mine / total) * tvl : NaN });

// Constant-product pool against just holding, when one side's price changes r times
export const impermanentLoss = (r) => (r > 0 ? ((2 * Math.sqrt(r)) / (1 + r) - 1) * 100 : NaN);

export const vesting = ({ total, tge, cliff, months }) => ({ first: (total * tge) / 100, each: (total * (1 - tge / 100)) / months, done: cliff + months });

// India, section 115BBH: 30% of the gain plus 4% cess, nothing off for losses or expenses; 194S: 1% TDS on the sale
export function indiaTax({ buy, sell }) {
  const gain = sell - buy;
  const tax = Math.max(0, gain) * 0.3 * 1.04;
  return { gain, tax, tds: sell * 0.01, kept: sell - tax };
}

export function tradeProfit({ buySol, entry, exit, fee }) {
  const f = Math.min(Math.max(fee, 0), 50) / 100;
  const x = entry > 0 ? exit / entry : 0;
  const out = buySol * (1 - f) * x * (1 - f);
  return { x, out, profit: out - buySol, pct: buySol > 0 ? (out / buySol - 1) * 100 : NaN };
}

export function burnImpact({ supply, burn, price }) {
  const b = Math.min(burn, supply);
  return { pct: supply > 0 ? (b / supply) * 100 : NaN, left: supply - b, before: supply * price, after: (supply - b) * price };
}

export function rawUnits(ui, decimals) {
  const s = String(ui).replace(/,/g, "").trim();
  if (!/^\d*\.?\d*$/.test(s) || !s || s === ".") return null;
  const [w, f = ""] = s.split(".");
  return BigInt(w || "0") * 10n ** BigInt(decimals) + BigInt((f + "0".repeat(decimals)).slice(0, decimals) || "0");
}

export const capTarget = ({ start, target, bagPct, supply }) => ({ x: start > 0 ? target / start : NaN, price: supply > 0 ? target / supply : NaN, bag: (target * bagPct) / 100 });

export const liquidityShare = ({ liquidity, mcap }) => (mcap > 0 ? (liquidity / mcap) * 100 : NaN);

export function startPrice({ sol, solPrice, pct, supply }) {
  const inPool = (supply * Math.min(100, Math.max(0, pct))) / 100;
  const price = inPool > 0 ? (sol * solPrice) / inPool : NaN;
  return { inPool, price, cap: price * supply };
}

// Constant-product pool: the price moves by ((x + dx) / x)² where x is the money side
export function priceImpact({ liquidity, buy }) {
  const x = Math.max(1e-9, liquidity / 2);
  return { pct: (Math.pow((x + buy) / x, 2) - 1) * 100, share: (buy / (x + buy)) * 100, paid: (buy / x) * 100 };
}

// What opening one coin account locks in it (165 bytes). Solana sets the rate: it was 0.00203928 SOL until late 2026.
// solanaTools.js accountRent() reads today's; this is the figure of 25 December 2026.
export const ACCOUNT_RENT = 0.000754475;
// Worst case: every wallet needs a new account for the coin, 5 wallets per transaction
export function airdropCost(wallets, rent = ACCOUNT_RENT) {
  const n = Math.max(1, Math.round(wallets));
  const txs = Math.ceil(n / 5);
  return { txs, sol: n * rent + txs * (0.000005 + 0.00003) };
}

export const supplySplit = ({ supply, pct }) => ({ pool: (supply * pct) / 100, mine: (supply * (100 - pct)) / 100 });

// Launching here (curveSettings.js): 0.01 SOL launch fee, ~0.016 SOL of Solana rent, and the first buy
export function launchBudget({ firstBuyUsd, solPrice }) {
  const fixed = 0.01 + 0.016;
  const buy = solPrice > 0 ? firstBuyUsd / solPrice : NaN;
  return { fixed, buy, total: fixed + buy };
}

// A futures position with its own margin (isolated), paid in dollars. mmr = the market's maintenance margin (%).
// Liquidation is where what is left of the margin equals the maintenance margin of the position at that price.
export function futuresTrade({ side, entry, exit, margin, lev, mmr, feePct = 0, fundingPct = 0, hours = 0 }) {
  const long = side !== "short";
  const size = margin * lev;
  const coins = entry > 0 ? size / entry : NaN;
  const m = mmr / 100;
  const liq = long ? (entry * (1 - 1 / lev)) / (1 - m) : (entry * (1 + 1 / lev)) / (1 + m);
  const move = long ? exit - entry : entry - exit;
  const fees = (size * feePct) / 100 + (coins * exit * feePct) / 100;
  const funding = ((size * fundingPct) / 100) * hours * (long ? 1 : -1); // longs pay a positive rate, shorts receive it
  const gross = coins * move;
  const dead = long ? exit <= liq : exit >= liq;
  const net = dead ? -margin : gross - fees - funding;
  return { size, coins, liq: Math.max(0, liq), liqMove: entry > 0 ? (Math.max(0, liq) / entry - 1) * 100 : NaN, gross, fees, funding, net, roe: margin > 0 ? (net / margin) * 100 : NaN, dead };
}

// The same money put in every day, week or month at each day's real closing price. rows: [{ t (ms), c }], oldest first;
// `rate(t)` turns one unit of the visitor's money into dollars that day (1 for dollars).
export function sipBack(rows, { amount, every = "month", from = 0, rate = () => 1 }) {
  const list = rows.filter((r) => r.t >= from && r.c > 0);
  if (!list.length) return null;
  let coins = 0;
  let put = 0;
  let next = list[0].t;
  const points = [];
  let buys = 0;
  let worst = 0;
  for (const r of list) {
    const fx = rate(r.t);
    if (r.t >= next - 3600000 && fx > 0) {
      coins += (amount * fx) / r.c;
      put += amount;
      buys++;
      const d = new Date(next);
      if (every === "day") next += 86400000;
      else if (every === "week") next += 7 * 86400000;
      else {
        // the same day of every month (the last day where a month is shorter)
        const start = new Date(list[0].t).getUTCDate();
        const y = d.getUTCFullYear();
        const mo = d.getUTCMonth() + 1;
        next = Date.UTC(y, mo, Math.min(start, new Date(Date.UTC(y, mo + 1, 0)).getUTCDate()));
      }
    }
    const worth = fx > 0 ? (coins * r.c) / fx : null;
    if (worth != null && put > 0) {
      points.push({ t: r.t, put, worth });
      worst = Math.min(worst, (worth / put - 1) * 100);
    }
  }
  const last = points.at(-1);
  if (!last) return null;
  const firstBuy = list[0];
  const lump = rate(firstBuy.t) > 0 && rate(last.t) > 0 ? (put * rate(firstBuy.t) * list.at(-1).c) / firstBuy.c / rate(last.t) : null; // all of it on day one
  return { buys, put, coins, worth: last.worth, pct: (last.worth / put - 1) * 100, worst, avg: coins > 0 ? put / coins : NaN, lump, points };
}

const near = (a, b, tol = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= Math.abs(b) * tol + 1e-9;

// Worked examples with answers known beforehand: [tool, the example in words, does the tool's maths agree]
export const CALC_CHECKS = {
  15: ["$20,000 → $2,000,000 is 100x", () => near(capTarget({ start: 20000, target: 2000000, bagPct: 0.1, supply: 1e9 }).x, 100) && near(capTarget({ start: 20000, target: 2000000, bagPct: 0.1, supply: 1e9 }).bag, 2000)],
  16: ["$15,000 in a pool of a $120,000 coin is 12.5%", () => near(liquidityShare({ liquidity: 15000, mcap: 120000 }), 12.5)],
  17: ["10 SOL at $100 against 800M coins: $1,250 market cap", () => near(startPrice({ sol: 10, solPrice: 100, pct: 80, supply: 1e9 }).cap, 1250)],
  18: ["Buying $1,000 in a $20,000 pool moves the price 21%", () => near(priceImpact({ liquidity: 20000, buy: 1000 }).pct, 21)],
  19: ["250 new wallets at 0.002 SOL each: 50 transactions, 0.50175 SOL", () => airdropCost(250, 0.002).txs === 50 && near(airdropCost(250, 0.002).sol, 0.50175)],
  20: ["80% of 1 billion is 800 million", () => near(supplySplit({ supply: 1e9, pct: 80 }).pool, 8e8) && near(supplySplit({ supply: 1e9, pct: 80 }).mine, 2e8)],
  21: ["$1 first buy at $100 a SOL: 0.036 SOL", () => near(launchBudget({ firstBuyUsd: 1, solPrice: 100 }).total, 0.036)],
  36: ["1 SOL from $50K to $250K with 1% fees: 4.9005 SOL", () => near(tradeProfit({ buySol: 1, entry: 50000, exit: 250000, fee: 1 }).out, 4.9005)],
  37: ["Burning 100M of 1B leaves 900M (10%)", () => near(burnImpact({ supply: 1e9, burn: 1e8, price: 1 }).left, 9e8) && near(burnImpact({ supply: 1e9, burn: 1e8, price: 1 }).pct, 10)],
  38: ["1.5 coins with 6 decimals is 1,500,000 units", () => rawUnits("1.5", 6) === 1500000n],
  84: ["100 → 150 is +50%", () => near(percentChange(100, 150).pct, 50)],
  85: ["$1,000,000 over 1 billion coins is $0.001", () => near(capPrice({ supply: 1e9, price: 0.0005, target: 1e6 }).priceAt, 0.001) && near(capPrice({ supply: 1e9, price: 0.0005, target: 1e6 }).x, 2)],
  86: ["Risking 2% of $1,000 with a stop 20% lower: a $100 buy", () => near(positionSize({ account: 1000, risk: 2, entry: 0.001, stop: 0.0008 }).size, 100)],
  87: ["$100 at $1 and $100 at $2 averages $1.3333", () => near(averageEntry([[100, 1], [100, 2]]).avg, 4 / 3)],
  88: ["2% lost each way needs +4.123%", () => near(breakEven({ fee: 1, slip: 1 }), 4.123282, 1e-5)],
  89: ["$100 at +10% twice is $121", () => near(compound({ start: 100, rate: 10, periods: 2 }).end, 121)],
  90: ["1,000 coins at 1% slippage: at least 990", () => near(minReceived({ out: 1000, pct: 1 }).min, 990)],
  91: ["10 of 1,000 LP tokens of a $50,000 pool: $500", () => near(lpShare({ mine: 10, total: 1000, tvl: 50000 }).value, 500)],
  92: ["A price that doubles costs 5.719%", () => near(impermanentLoss(2), -5.71909584, 1e-6)],
  93: ["100M, 10% at launch, 12 months: 7.5M a month", () => near(vesting({ total: 1e8, tge: 10, cliff: 3, months: 12 }).each, 7.5e6)],
  94: ["Bought ₹10,000, sold ₹25,000: ₹4,680 tax, ₹250 TDS", () => near(indiaTax({ buy: 10000, sell: 25000 }).tax, 4680) && near(indiaTax({ buy: 10000, sell: 25000 }).tds, 250)],
  110: ["$100 at 10x long from $100, 1% maintenance: liquidated at $90.91", () => {
    const a = futuresTrade({ side: "long", entry: 100, exit: 110, margin: 100, lev: 10, mmr: 1 });
    return near(a.liq, 90 / 0.99) && near(a.net, 100) && near(a.roe, 100);
  }],
  108: ["$100 at $1, $2 and $4 is worth $700", () => {
    const d = 86400000;
    const s = sipBack([{ t: d, c: 1 }, { t: 2 * d, c: 2 }, { t: 3 * d, c: 4 }], { amount: 100, every: "day" });
    return s && s.buys === 3 && near(s.put, 300) && near(s.worth, 700);
  }],
};
