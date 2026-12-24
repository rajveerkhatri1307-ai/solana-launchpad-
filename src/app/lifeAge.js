// A coin younger than a window (24h, 1h): its % for that window is its real change since its first
// trade (it had no price before), so the figure is shown with the coin's age ("19h"), like the table's
// tag. Returns that short age, or null for a coin older than the window or of unknown age.
export function lifeAge(c, winMs = 864e5, now = Date.now()) {
  const v = c?.createdAt;
  const t = typeof v === "number" ? v : Date.parse(v || "");
  if (!(t > 0) || now - t >= winMs) return null;
  const s = Math.max(1, Math.floor((now - t) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h`;
}
