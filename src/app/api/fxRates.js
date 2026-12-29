// The day's exchange rates per US dollar, for the site's currency picker (currency.js). open.er-api.com (160+ currencies,
// updated daily, free, no key), else Frankfurter (the European Central Bank's ~30). Kept 30 minutes; an older table is
// served while a fresh one is read, and kept up to 3 days when both sources are down (never a made-up rate).
const S = (globalThis.__prFx ||= { rates: null, at: 0, src: "", day: "", pending: null, err: "", checked: null });
const FRESH = 30 * 60_000;
const MAX_AGE = 3 * 86400_000;

async function json(url) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
function clean(rates) {
  const out = { USD: 1 };
  for (const [k, v] of Object.entries(rates || {})) if (/^[A-Z]{3}$/.test(k) && Number(v) > 0 && Number.isFinite(Number(v))) out[k] = Number(v);
  return out;
}
// Both sources are read; every currency both give is checked against the other. open.er-api.com covers 160+ currencies;
// the European Central Bank's ~30 (Frankfurter) are the official reference, so where the two differ by more than 1% the
// ECB figure is used (a stale or broken table at one source never reaches the site). `checked` = what was compared.
async function read() {
  const [er, ecb] = await Promise.all([
    json("https://open.er-api.com/v6/latest/USD").catch((e) => ({ err: e })),
    json("https://api.frankfurter.dev/v1/latest?base=USD").catch((e) => ({ err: e })),
  ]);
  const erOk = er?.result === "success" && er.rates?.INR > 0;
  const ecbOk = ecb?.rates?.EUR > 0;
  if (!erOk && !ecbOk) throw new Error(String(er?.err?.message || er?.["error-type"] || "no rates").slice(0, 120));
  if (!erOk) S.err = String(er?.err?.message || er?.["error-type"] || "open.er-api.com gave no rates").slice(0, 120);
  const rates = erOk ? clean(er.rates) : clean(ecb.rates);
  const checked = { compared: 0, fixed: [], INR: null };
  if (erOk && ecbOk) {
    const off = clean(ecb.rates);
    for (const [k, v] of Object.entries(off)) {
      if (k === "USD" || !(rates[k] > 0)) continue;
      checked.compared += 1;
      const gap = Math.abs(rates[k] / v - 1);
      if (k === "INR") checked.INR = { site: rates[k], ecb: v, gapPct: +(gap * 100).toFixed(3) };
      if (gap > 0.01) {
        checked.fixed.push({ code: k, was: rates[k], ecb: v });
        rates[k] = v;
      }
    }
  }
  return {
    rates,
    src: erOk ? (ecbOk ? "open.er-api.com, checked against the ECB" : "open.er-api.com") : "Frankfurter (ECB)",
    day: erOk ? er.time_last_update_utc || "" : ecb.date || "",
    checked,
  };
}
export async function fxRates() {
  const old = S.rates && Date.now() - S.at < MAX_AGE;
  if (S.rates && Date.now() - S.at < FRESH) return S;
  if (!S.pending)
    S.pending = read()
      .then((t) => Object.assign(S, t, { at: Date.now(), err: "" }))
      .catch((e) => {
        S.err = String(e.message || e).slice(0, 120);
      })
      .finally(() => {
        S.pending = null;
      });
  if (old) return S; // the older table now, the fresh one for the next visitor
  await S.pending;
  return S;
}
