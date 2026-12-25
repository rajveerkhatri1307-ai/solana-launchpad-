// When a coin began trading (ms), from the lists' own creation times; 0 when none gives one.
export function lifeStart(c) {
  const v = c?.pairCreatedAt || c?.createdAt || 0;
  const n = typeof v === "number" ? v : Number(v) || Date.parse(v) || 0;
  return n > 0 && n < 1e12 ? n * 1000 : n;
}
