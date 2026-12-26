// The AI X kit's words without AI: username ideas, the display name, a bio and first posts, all within X's limits.
// Shared by the browser (a first draft at once) and api/xKit.js (the AI's words are checked against the same limits).
// Only the launch rules' real figures are used; nothing promises a price.
import { CURVE_SUPPLY, START_MCAP_USD, GRADUATION_MCAP_USD } from "../curveFacts";

export const BIO_MAX = 160;
export const NAME_MAX = 50;
export const POST_MAX = 280;
const URL_LEN = 23; // X counts every link as 23 characters

const plainWords = (s) =>
  String(s || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
const tickerOf = (sym) => String(sym || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");

/** Length the way X counts it: links as 23, emoji and most non-Latin scripts as 2 (Hindi letters count 1). */
export function xLength(text) {
  const t = String(text || "").replace(/https?:\/\/\S+/g, "x".repeat(URL_LEN));
  let n = 0;
  for (const ch of t) {
    const c = ch.codePointAt(0);
    n += c <= 0x10ff || (c >= 0x2000 && c <= 0x200d) || (c >= 0x2010 && c <= 0x201f) || (c >= 0x2032 && c <= 0x2037) ? 1 : 2;
  }
  return n;
}

/** Usernames to try on X, best first: 4-15 letters, digits or _, never "twitter" or "admin" (X refuses those). */
export function handles(name, sym) {
  const words = plainWords(name);
  const t = tickerOf(sym);
  const cap = (w) => w[0].toUpperCase() + w.slice(1).toLowerCase();
  // whole words only: up to 15 letters for the name alone, 11 when "Sol", "Coin" or "CTO" follows
  const join = (max) => {
    let out = "";
    for (const w of words) if ((out + cap(w)).length <= max) out += cap(w);
    return out || (words[0] ? cap(words[0]).slice(0, max) : "");
  };
  const camel = join(15);
  const short = join(11);
  const list = [camel, t && `${t}coin`, short && `${short}Sol`, t && `${t}onSol`, short && `${short}Coin`, t && `Get${t}`, t && `${t}_sol`, short && `${short}CTO`];
  const seen = new Set();
  return list.filter((h) => {
    if (!h || h.length < 4 || h.length > 15 || !/^[A-Za-z0-9_]+$/.test(h) || /twitter|admin/i.test(h)) return false;
    const k = h.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 6);
}

/** The name shown on the profile, e.g. "Blasted Cash ($BLASTED)". */
export function displayName(name, sym) {
  const n = String(name || "").trim();
  const t = tickerOf(sym);
  const full = t ? `${n} ($${t})` : n;
  return (xLength(full) <= NAME_MAX ? full : n).slice(0, NAME_MAX);
}

const cut = (s, max) => {
  let out = String(s || "").replace(/\s+/g, " ").trim();
  while (out && xLength(out) > max) out = out.replace(/\s*\S+$/, "");
  return out;
};

/** The first draft, ready before any AI answers. `link` = the coin's page once it is launched (else left out). */
export function draft({ name, sym, about = "", link = "" }) {
  const n = String(name || "").trim() || "Your Coin";
  const t = tickerOf(sym) || "TICKER";
  const line1 = String(about || "").split(/(?<=[.!?])\s/)[0] || "";
  const bio = cut(`${n} ($${t}) on Solana. ${line1 ? line1 + " " : ""}Launched on CreateCrypto. Fixed supply, no more can ever be minted.`, BIO_MAX);
  const where = link || "CreateCrypto";
  const posts = [
    `$${t} is live on Solana 🚀\n\n${n} launched on CreateCrypto at a ~${usd(START_MCAP_USD)} market cap. At ~${usd(GRADUATION_MCAP_USD)} it graduates to a Meteora pool.${link ? `\n\n${link}` : ""}`,
    `How to buy $${t}:\n1. Open ${where}\n2. Connect your Solana wallet\n3. Tap Buy\n\nNo exchange account needed.`,
    `$${t} is on its bonding curve. Every buy moves it closer to graduation at a ~${usd(GRADUATION_MCAP_USD)} market cap, when it moves to a Meteora pool with its liquidity locked for good.`,
    `Holding $${t}? Say hi below 👇\n\nShare your best ${n} meme and tag a friend who should see it.`,
    `$${t} facts:\n• Supply: ${CURVE_SUPPLY.toLocaleString("en-US")}, fixed\n• Nobody can mint more\n• Liquidity locked forever after graduation\n• Launched on CreateCrypto`,
  ].map((p) => (xLength(p) <= POST_MAX ? p : cut(p, POST_MAX)));
  return { bio, posts };
}

/** "x.com/name", "https://twitter.com/name/" or "@name" → "https://x.com/name"; null when it isn't a profile. */
export function profileUrl(text) {
  const s = String(text || "").trim();
  const m = s.match(/^@?([A-Za-z0-9_]{1,15})$/) || s.match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/?(?:[?#].*)?$/i);
  if (!m || /^(home|explore|i|search|settings|messages|notifications|intent|share)$/i.test(m[1])) return null;
  return `https://x.com/${m[1]}`;
}
