export async function fetchSolanaCoins(page = 1) {
  try {
    const res = await fetch(`/api/coins?page=${page}`, { cache: "no-store" });
    if (!res.ok) return new Array();
    const json = await res.json();
    return Array.isArray(json?.coins) ? json.coins : new Array();
  } catch {
    return new Array();
  }
}
