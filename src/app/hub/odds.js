// Reading the betting markets' price ladders (no React): the line closest to a coin flip says the most.
/** The nearest date's "above X" line whose chance is closest to 50%: { k, yes, end }. Null when there is none. */
export function chartKeyOf(rows, coin, now = Date.now()) {
  const l = (rows || []).filter((e) => e.kind === "above" && e.coin === coin && e.end - now > 36 * 3600000).sort((a, b) => a.end - b.end);
  const e = l[0];
  if (!e) return null;
  const r = [...e.rows].sort((a, b) => Math.abs(a.yes - 0.5) - Math.abs(b.yes - 0.5))[0];
  return { ...r, end: e.end };
}
/** The price range bettors think holds 80% of the chance, and the middle, read off an "above X" ladder. */
export function ladderRange(rows) {
  const s = [...rows].sort((a, b) => a.k - b.k);
  const at = (q) => {
    for (let i = 1; i < s.length; i++) {
      if (s[i - 1].yes >= q && s[i].yes <= q) {
        const d = s[i - 1].yes - s[i].yes;
        return d > 0 ? s[i - 1].k + ((s[i - 1].yes - q) / d) * (s[i].k - s[i - 1].k) : s[i].k;
      }
    }
    return null;
  };
  return { lo: at(0.9), mid: at(0.5), hi: at(0.1) };
}
