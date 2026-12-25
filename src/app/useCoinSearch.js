"use client";

// The site's coin search for every picker (Spot, Chart Lab, the Pro Hub's charts and comparisons): the coins already
// in the page answer at once, then /api/search adds any coin on any chain or exchange. Coins that fail the scam
// check never show up.
import { useEffect, useMemo, useState } from "react";
import { coinChain } from "./chains";
import { useSafeCoins } from "./coinSafety";

export const keyOf = (c) => `${coinChain(c) || "cex"}:${c?.baseToken?.address || ""}`;

export function useCoinSearch(q, coins) {
  const [remote, setRemote] = useState({ q: "", list: [] });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) {
      setBusy(false);
      return setRemote({ q: "", list: [] });
    }
    let off = false;
    setBusy(true);
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(s)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => !off && setRemote({ q: s, list: Array.isArray(d?.coins) ? d.coins : [] }))
        .catch(() => {})
        .finally(() => !off && setBusy(false));
    }, 350);
    return () => {
      off = true;
      clearTimeout(t);
      setBusy(false);
    };
  }, [q]);
  const remoteSafe = useSafeCoins(remote.list);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const local = coins.filter((c) => {
      const b = c.baseToken || {};
      return (b.symbol || "").toLowerCase().startsWith(s) || (b.name || "").toLowerCase().includes(s) || (b.address || "").toLowerCase() === s;
    });
    const seen = new Set();
    const all = [];
    for (const c of [...local, ...(remote.q === q.trim() ? remoteSafe : [])]) {
      const k = keyOf(c);
      if (!c?.baseToken?.address || seen.has(k)) continue;
      seen.add(k);
      all.push(c);
    }
    // Exact ticker/name/address first, then ticker or name starting with the search; bigger coins first
    const rank = (c) => {
      const b = c.baseToken || {};
      const sy = (b.symbol || "").toLowerCase(), nm = (b.name || "").toLowerCase(), ad = (b.address || "").toLowerCase();
      return sy === s || nm === s || ad === s ? 3 : sy.startsWith(s) || nm.startsWith(s) ? 2 : 1;
    };
    const size = (c) => Number(c.marketCap || c.fdv || 0) + Number(c.volume?.h24 || 0);
    return all.sort((a, b) => rank(b) - rank(a) || Boolean(a.suspect) - Boolean(b.suspect) || size(b) - size(a)).slice(0, 10);
  }, [q, coins, remote, remoteSafe]);
  return { results, busy };
}
