// Exact USD price for charts and trade lists: tiny memecoin prices keep 4 significant digits
export function formatExactPrice(val) {
  const n = Number(val || 0);
  if (!n || !Number.isFinite(n)) return "$0.00";
  if (n >= 1000) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n >= 1) return "$" + n.toFixed(4);
  if (n >= 0.0001) return "$" + n.toFixed(6);
  const digits = Math.min(20, Math.ceil(-Math.log10(n)) + 3);
  return "$" + n.toFixed(digits);
}
