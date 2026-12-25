// Links to single public posts on X and Instagram: read from what a coin's makers put in its profile, or pasted by a
// visitor. Used by the server's post robot (api/socialBot.js) and the browser. No React in here.
const X_RE = /https?:\/\/(?:www\.|mobile\.|m\.)?(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com\/(i\/web|[A-Za-z0-9_]{1,20})\/status(?:es)?\/(\d{2,25})/i;
const I_RE = /https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:([A-Za-z0-9_.]{1,30})\/)?(p|reels?|tv)\/([A-Za-z0-9_-]{6,40})/i;

/** A post's link → { key: "x:123" | "i:AbC", k, id, by, reel } or null when it isn't a link to one post */
export function parsePost(link) {
  const s = String(link || "");
  const x = X_RE.exec(s);
  if (x) return { key: `x:${x[2]}`, k: "x", id: x[2], by: /^i(\/web)?$/i.test(x[1]) ? "" : x[1] };
  const i = I_RE.exec(s);
  if (i && i[1] !== "share") return { key: `i:${i[3]}`, k: "i", id: i[3], by: i[1] && !/^(reels?|p|tv)$/i.test(i[1]) ? i[1] : "", reel: i[2].toLowerCase() !== "p" };
  return null;
}

export const postLink = (p) => (p.k === "x" ? `https://x.com/${p.by || "i"}/status/${p.id}` : `https://www.instagram.com/${p.reel ? "reel" : "p"}/${p.id}/`);

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** When a post was made: both sites write the moment into the post's own number (ms, 0 when it can't be read) */
export function postTime(k, id) {
  try {
    let t = 0;
    if (k === "x") {
      if (id.length < 14) return 0; // before November 2010 the numbers were a plain count
      t = Number(BigInt(id) >> 22n) + 1288834974657;
    } else {
      let n = 0n;
      for (const ch of id.slice(0, 11)) n = n * 64n + BigInt(ALPHABET.indexOf(ch));
      t = Number(n >> 23n) + 1314220021721;
    }
    return t > 1.28e12 && t < Date.now() + 864e5 ? t : 0;
  } catch {
    return 0;
  }
}

// People and projects whose posts move the crypto world: their posts have a tab of their own (X handles, lower case)
export const BIG_NAMES = new Set(
  (
    "elonmusk cz_binance heyibinance binance vitalikbuterin ethereum solana aeyakovenko rajgokal mert superteam superteamin a1lon9 pumpdotfun saylor strategy brian_armstrong coinbase base jessepollak " +
    "justinsuntron trondao tether paoloardoino cameron tyler winklevoss gemini krakenfx okx star_okx bybit_official kucoincom mexc_official bitgetglobal gracybitget cryptocom kris realdonaldtrump potus whitehouse " +
    "nayibbukele mrbeast garyvee snoopdogg kanyewest ye jack sama openai xai grok gork x xmoney andyayrey truth_terminal shawmakesmagic elizaos virtuals_io clankerdotworld bankrbot dwr farcaster_xyz zora " +
    "dogecoin billym2k shibtoken pepecoineth bonk_inu floki pudgypenguins lucanetz dogwifcoin popcatsolana fartcoinofsol muststopmurad blknoiz06 theunipcs cobie gcrclassic cryptohayes notthreadguy cryptocobain " +
    "lookonchain whale_alert watcherguru cointelegraph coindesk decryptmedia theblock__ unusual_whales tier10k zachxbt arkham arkhamintel coingecko coinmarketcap dexscreener jupiterexchange weremeow raydium meteoraag " +
    "phantom hyperliquidx chameleon_jeff lighter_xyz polymarket kalshi ansem gainzy222 rasmr_eth orangie frankdegods sartoshi_nft beeple boredapeyc opensea magiceden avax el33th4xor polkadot chainlink sergeynazarov " +
    "ripple bgarlinghouse joelkatz cardano iohk_charles suinetwork aptos monad berachain worldcoin bitcoin bitcoinmagazine michaeldell davidsacks47 cynthialummis gensler secgov coindcx smtgpt coinswitch wazirxindia nischalshetty sandeepnailwal polygon"
  ).split(" ")
);
