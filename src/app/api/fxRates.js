// The day's exchange rates per US dollar, for the site's currency picker (currency.js). open.er-api.com (160+ currencies,
// updated daily, free, no key), else Frankfurter (the European Central Bank's ~30). Kept 30 minutes; an older table is
// served while a fresh one is read, and kept up to 3 days when both sources are down (never a made-up rate).
const S = (globalThis.__prFx ||= { rates: null, at: 0, src: "", day: "", pending: null, err: "" });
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
async function read() {
  try {
    const d = await json("https://open.er-api.com/v6/latest/USD");
    if (d?.result === "success" && d.rates?.INR > 0) return { rates: clean(d.rates), src: "open.er-api.com", day: d.time_last_update_utc || "" };
    throw new Error(d?.["error-type"] || "no rates");
  } catch (e) {
    S.err = String(e.message || e).slice(0, 120);
  }
  const d = await json("https://api.frankfurter.dev/v1/latest?base=USD");
  if (!d?.rates?.EUR) throw new Error("no rates");
  return { rates: clean(d.rates), src: "Frankfurter (ECB)", day: d.date || "" };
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
