// number writers made once (toLocaleString with options builds a new one on every call: thousands a second here)
const INT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const ONE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

// One way to write a % change everywhere on the site. Under 100%: 2 decimals; under 1,000%: 1 decimal; then
// whole numbers up to 100,000% ("+73,884%"), then thousands and millions ("+682.9K%", "+1.2M%"), so a coin's
// huge rise since launch fits its cell instead of being cut off. The exact figure goes in a title (pctTitle).
export function fmtPct(v, { sign = true } = {}) {
  const n = Number(v);
  if (v == null || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  // each step's limit is where its rounding would reach the next step (99.996 → "+100.0%", not "+100.00%")
  let body;
  if (a < 99.995) body = a.toFixed(2);
  else if (a < 999.95) body = a.toFixed(1);
  else if (a < 99999.5) body = INT.format(Math.round(a));
  else if (a < 999950) body = `${(a / 1e3).toFixed(1)}K`;
  else if (a < 999950e3) body = `${(a / 1e6).toFixed(1)}M`;
  else body = `${INT.format(Math.round(a / 1e6))}M`;
  // a change that rounds to zero carries no sign
  const zero = !/[1-9]/.test(body);
  const s = zero ? "" : n < 0 ? "-" : sign && n > 0 ? "+" : "";
  return `${s}${body}%`;
}

// The full figure of a big rise (a cell's tooltip), never as a multiple; null under 1,000%
export function pctTitle(v, span = "24h") {
  const n = Number(v);
  if (v == null || !Number.isFinite(n) || Math.abs(n) < 1000) return undefined;
  return `${n > 0 ? "+" : ""}${ONE.format(n)}% in ${span}`;
}
