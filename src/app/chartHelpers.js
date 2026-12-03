export const TIMEFRAMES = [
  { id: "15m", label: "15M" },
  { id: "1h", label: "1H" },
  { id: "1d", label: "1D" },
];

export function formatExactPrice(val) {
  const n = Number(val || 0);
  if (!n || !Number.isFinite(n)) return "$0.00";
  if (n >= 1000) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n >= 1) return "$" + n.toFixed(4);
  if (n >= 0.0001) return "$" + n.toFixed(6);
  return "$" + n.toFixed(9);
}

export async function loadCandleBars(coin, tf = "1d") {
  if (!coin) return [];
  const mint = coin.baseToken?.address || "";
  const pair = coin.pairAddress || "";
  const symbol = coin.baseToken?.symbol || "";
  const price = Number(coin.priceUsd || 0);

  try {
    const qs = new URLSearchParams({
      mint,
      pair,
      symbol,
      tf,
      price: String(price),
    });
    const res = await fetch(`/api/candles?${qs.toString()}`, { cache: "no-store" });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.bars) ? json.bars : [];
  } catch {
    return [];
  }
}
