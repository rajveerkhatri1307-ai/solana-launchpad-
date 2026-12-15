// Binance's public market data. api.binance.com is blocked in some countries and on some
// hosts (HTTP 451 or a hanging connection); data-api.binance.vision is Binance's own official
// mirror of the same data.
export const BINANCE_HOSTS = ["https://api.binance.com", "https://data-api.binance.vision"];
export const BINANCE_WS_HOSTS = ["wss://stream.binance.com:9443", "wss://data-stream.binance.vision"];

// Once a host fails, the other is tried first for the next 10 minutes, so a blocked
// network waits for the timeout once, not on every chart and price refresh
let preferMirrorUntil = 0;

// GET a Binance REST path such as "/api/v3/klines?symbol=BTCUSDT&interval=1d"; null if no host answers
export async function binanceJson(pathAndQuery, timeoutMs = 8000) {
  const hosts = Date.now() < preferMirrorUntil ? [...BINANCE_HOSTS].reverse() : BINANCE_HOSTS;
  for (const host of hosts) {
    try {
      const r = await fetch(host + pathAndQuery, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
      if (r.ok) return await r.json();
      // 400 = bad symbol (the pair isn't listed): the mirror has the same data, so don't ask it
      if (r.status === 400) return null;
    } catch {}
    if (host === BINANCE_HOSTS[0]) preferMirrorUntil = Date.now() + 600000;
  }
  return null;
}
