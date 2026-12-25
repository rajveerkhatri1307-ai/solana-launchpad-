// Real news headlines from Google News (free, no key), for the Copilot, the AI Analyst and Chart Lab's "why did it move?".
export const unxml = (t) =>
  String(t || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

export async function newsHeadlines(q, n = 8) {
  const xml = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`, {
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; createcrypto-copilot/1.0)" },
  })
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "");
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
    .map((m) => {
      const x = m[1];
      return {
        title: unxml(x.match(/<title>([\s\S]*?)<\/title>/)?.[1]),
        source: unxml(x.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1]),
        date: unxml(x.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]),
      };
    })
    // real stories only: drop price pages, converters and product pages ("Solana Price - …", "1 WORK to SOL - …")
    .filter((i) => {
      const head = i.title.replace(/\s+-\s+[^-]+$/, "");
      return head.split(/\s+/).length >= 5 && !/\b(converter|convert|live price|price today|price chart|price prediction)\b/i.test(head);
    })
    .slice(0, n);
}

/** Headlines about something from the days around a moment (unix seconds): [{ title, source, date }], nearest first. */
export async function newsAround(q, t0, t1 = t0, n = 8) {
  const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
  // Google's "before" day is not included
  const list = await newsHeadlines(`${q} after:${day(t0 - 86400)} before:${day(t1 + 2 * 86400)}`, 30);
  const at = (x) => Date.parse(x.date) / 1000;
  const gap = (x) => Math.max(0, t0 - at(x), at(x) - t1);
  return list.filter((x) => at(x) > 0 && gap(x) <= 2 * 86400).sort((x, y) => gap(x) - gap(y)).slice(0, n);
}
