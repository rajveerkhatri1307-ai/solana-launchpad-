// The AI X kit's writer (route /api/x-kit): a coin's X bio and first five posts, written by the free AIs (Groq, then Gemini;
// Hindi and Hinglish Gemini first) from the facts the creator typed and the launch rules' real figures. Every answer is checked
// against X's limits (xText.js); anything promising a price, a link of the AI's own or too long is dropped, and the browser
// keeps its own first draft (draft() in xText.js) when no AI answers. No X account is ever created or touched here.
import { askJson, hasJsonAi, jsonIn, mayCount } from "./jsonAi";
import { BIO_MAX, POST_MAX, xLength } from "../xkit/xText";
import { CURVE_SUPPLY, START_MCAP_USD, GRADUATION_MCAP_USD } from "../curveFacts";

const S = (globalThis.__prXKit ||= { ips: new Map(), day: "", asks: 0, done: 0, failed: 0, last: null, lastErr: null });
const DAILY = Number(process.env.XKIT_AI_DAILY_LIMIT || 600);
const PER_HOUR = 20;
const roll = () => {
  const d = new Date().toISOString().slice(0, 10);
  if (S.day !== d) (Object.assign(S, { day: d, asks: 0 }), S.ips.clear());
};
export const xKitOn = () => hasJsonAi();

/** null when this visitor may ask, else the sentence to show (the first draft stays on screen either way). */
export function mayAskXKit(ip) {
  roll();
  if (S.asks >= DAILY) return "The AI writer is resting until tomorrow. The draft below is ready to use.";
  if (!mayCount(S.ips, ip, PER_HOUR)) return "The AI writer needs a short break. The draft below is ready to use.";
  S.asks++;
  return null;
}

const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
const LANG = {
  en: "Write in simple, punchy English.",
  hi: "Write in Hindi (Devanagari). Keep the ticker, Solana, CreateCrypto and Meteora in English letters.",
  hg: 'Write in Hinglish: everyday Hindi in English letters, like "Ab $TICKER Solana pe live hai". Keep the ticker and names as they are.',
};
const RULES = `You write the X (Twitter) profile bio and first five posts for a new memecoin, for its creator to post from their own account.
Answer with JSON only: {"bio":"...","posts":["...","...","...","...","..."]}.
Facts you may use, and no others: the coin's name, ticker and the creator's own description; it launched on CreateCrypto, a Solana launchpad;
it starts at a ~${usd(START_MCAP_USD)} market cap on a bonding curve; at ~${usd(GRADUATION_MCAP_USD)} it graduates to a Meteora pool whose liquidity is locked forever;
supply ${CURVE_SUPPLY.toLocaleString("en-US")}, fixed, nobody can mint more.
Rules: never promise or hint at a price, profit, gains or "x" multiples; no "to the moon", "guaranteed", "100x", "next 1000x", "financial advice" or "not financial advice";
never invent partners, listings, team members, events or numbers; no links and no @mentions of your own; at most 2 hashtags in a post; a few emojis are fine.
Write the ticker as $TICKER. The bio is at most 150 characters. Each post is at most 240 characters; where a post should carry the coin's page, write {link} once.
The five posts, in order: 1 the launch announcement (with {link}), 2 how to buy in three steps (open {link}, connect a Solana wallet, tap Buy), 3 the bonding curve and graduation,
4 a call to the community (memes, say hi), 5 the facts (fixed supply, locked liquidity after graduation).`;

const BAD = /guarantee|\b\d+\s*x\b|\bmoon\b|financial advice|risk[- ]free|get rich|profit|lambo|गारंटी/i;
const tidy = (s) => String(s || "").replace(/[<>]/g, "").replace(/https?:\/\/\S+/g, "").replace(/(^|\s)@\w+/g, "$1").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

/** { bio, posts, by } from the AI, or throws when none answered usefully. */
export async function writeXKit({ name, sym, about, lang = "en", link = "" }) {
  const prompt = `Coin name: ${name}\nTicker: $${sym}\nCreator's description: ${about || "(none)"}\n${LANG[lang] || LANG.en}`;
  try {
    const got = await askJson(
      { system: RULES, prompt, temperature: 0.8, maxTokens: 2500, groqTokens: 1200, eachMs: 12000, totalMs: 26000, first: lang === "en" ? "Groq" : "Gemini", onFail: (model, why) => (S.lastErr = { at: Date.now(), model, why }) },
      (text) => {
        const j = jsonIn(text);
        const bio = tidy(j?.bio);
        const posts = (Array.isArray(j?.posts) ? j.posts : [])
          .map((p) => tidy(p))
          .map((p) => (link ? p.replace("{link}", link) : p.replace(/\s*\{link\}\s*/g, " ").trim()).replace(/\{link\}/g, ""))
          .filter((p) => p && !BAD.test(p) && xLength(p) <= POST_MAX)
          .slice(0, 5);
        const okBio = bio && !BAD.test(bio) && xLength(bio) <= BIO_MAX;
        return okBio && posts.length >= 3 ? { bio, posts } : null;
      }
    );
    S.done++;
    S.last = { at: Date.now(), by: got.by, ms: got.ms, lang };
    return { bio: got.bio, posts: got.posts, by: got.by };
  } catch (e) {
    S.failed++;
    throw e;
  }
}

export const xKitStatus = () => {
  roll();
  return { on: xKitOn(), today: S.asks, of: DAILY, done: S.done, failed: S.failed, last: S.last, lastError: S.lastErr };
};
