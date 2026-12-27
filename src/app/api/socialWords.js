// What the post pages never show: slurs, hate, sexual content and glorified violence, and posts that work like a scam
// (free money, "connect your wallet"). Checked on a post's text and on the names of the coins made from it.
const BAD = new RegExp(
  [
    "n[i1!]+gg+(?:a|er|uh|az|let)", "nigg", "f[a@4]gg?(?:ot)?s?\\b", "\\bkike", "\\bchink", "\\bspic\\b", "\\btrann(?:y|ies)", "retard", "\\bcoon\\b", "\\bgoy(?:im|slop|s|m\\w*)?\\b", "\\bjews?\\b", "jewish", "zionis", "holocaust", "hitler", "adolf", "\\bnazi", "\\bheil\\b", "1488", "\\bkkk\\b", "white power",
    "porn", "\\bsex(?:y|ual)?\\b", "onlyfans", "\\bnudes?\\b", "naked", "\\bnsfw", "\\bxxx\\b", "\\btits?\\b", "titt(?:y|ies)", "\\bboobs?", "puss(?:y|ies)(?!cat)", "\\bdicks?\\b", "\\bcocks?\\b", "\\bcum(?:ming|shot)?\\b", "\\bpenis", "vagina", "\\bwhores?\\b", "\\bsluts?\\b", "\\bbitch", "\\bfuck", "\\bfuk", "motherf", "\\bpedo", "epstein", "diddy", "\\brape", "\\brapist", "hentai", "\\bgoon(?:er|ing)?s?\\b", "blow ?job", "\\banal\\b",
    "\\bsuicid", "\\bmurder", "massacre", "behead", "terroris", "school shoot", "\\bisis\\b", "\\bhamas\\b", "\\bcunt", "\\bkys\\b",
  ].join("|"),
  "i"
);
const SCAM = /\b(claim|get|grab)\s+(your\s+|ur\s+|the\s+)?(free\s+)?(airdrop|rewards?|free (tokens?|sol|eth|crypto|money))\b|connect\s+(your\s+|ur\s+)?wallet|seed\s+phrase|private\s+key|send\s+\d+(\.\d+)?\s*(sol|eth|btc|bnb|usd[ct]?)\b|double\s+your|guaranteed\s+(profit|returns?|\d+x)|\bpre-?sale\b|\bwhitelist\b|\bgiveaway\b|\bgiving away\b|\bdm (me|us)\b|risk[- ]free|t\.me\/\+/i;
// a post that is an advert for a coin: shown only while that coin passes the site's checks
const ADVERT = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b|0x[a-fA-F0-9]{40}|pump\.fun|dexscreener\.com|bonk\.fun|\bCA\s*[:=-]|contract address|\blaunch(ing|ed)? (now|soon|today|on pump)/i;
const CRYPTO = /\b(bitcoin|btc|ethereum|eth|solana|sol|crypto(currency|currencies)?|blockchain|web3|defi|nfts?|altcoins?|memecoins?|meme coins?|shitcoins?|stablecoins?|tokens?|coins?|binance|coinbase|dogecoin|doge|xrp|bnb|satoshi|hodl|bull ?run|bear market|onchain|on-chain|airdrop|wallets?|ledger|dex|cex|trenches|degens?|market ?cap|mcap|usdt|usdc|tether|pumpfun|hyperliquid|staking|validators?|mainnet|testnet)\b|\$[a-z][a-z0-9]{1,9}\b/i;

// sexual, hateful or violent words only (no scam wording): the coin-site check (site/siteCheck.js)
export const harmful = (s) => BAD.test(String(s || ""));
export const badWords = (s) => BAD.test(String(s || "")) || SCAM.test(String(s || ""));
export const isAdvert = (s, tickers = []) => ADVERT.test(String(s || "")) || tickers.some((y) => y && y.length > 1 && String(s || "").toLowerCase().includes(`$${y.toLowerCase()}`));
export const isCrypto = (s) => CRYPTO.test(String(s || ""));

// Gold, metals, oil and other commodities, and futures trading: with crypto, the only subjects of the X page
const GOLD = /\b(gold|silver|xau|xag|bullion|precious metals?|platinum|palladium|copper|commodit(y|ies)|crude|oil|brent|wti|opec|natural gas|uranium)\b/i;
const FUTURES = /\b(futures|perps?|perpetuals?|leveraged?|liquidat\w+|open interest|funding rates?|cme|comex|options expiry|longs|shorts)\b/i;
/** Is a post about crypto, futures, gold or commodities (the X page shows nothing else) */
export const isMarket = (s) => CRYPTO.test(String(s || "")) || GOLD.test(String(s || "")) || FUTURES.test(String(s || ""));

// What a post is about, one letter each: the topics of the X page's Crypto tab
const TOPICS = {
  b: /\b(bitcoin|btc|satoshis?|sats|saylor|halving|lightning network|bitcoincoreorg)\b/i,
  e: /\b(ethereum|eth|ether|vitalik\w*|layer ?2|l2s?|arbitrum|optimism|uniswap|base chain|erc-?\d+)\b/i,
  s: /\b(solana|sol|jupiter|raydium|meteora|pump\.?fun|pumpdotfun|phantom|jito)\b/i,
  x: /\b(xrp|xrpl|ripple|rlusd|garlinghouse|bgarlinghouse)\b/i,
  m: /\b(meme ?coins?|doge(coin)?|shib(a|token)?|pepe\w*|bonk|wif|dogwifhat|floki|fartcoin|pengu|pudgy ?penguins|trump ?coin|\$?melania|degens?|trenches)\b/i,
  r: /\b(etfs?|sec|cftc|regulat\w+|lawsuit|court|senate|congress|bill|act|law|tax(es)?|ban(ned)?|approv\w+|federal reserve|fed|treasury)\b/i,
  h: /\b(hack(ed|er|ers|ing)?|exploit\w*|drain(ed|er)?|phish\w*|scam\w*|rug ?pull\w*|stolen|vulnerab\w+|attack\w*|laundering|breach)\b/i,
  i: /\b(india|indian|inr|rupees?|rbi|sebi|coindcx|coinswitch|wazirx|zebpay|mudrex|polygon|sandeep)\b/i,
  d: /\b(stablecoins?|usdt|usdc|tether|circle|defi|yield|staking|lending|aave|perps?|hyperliquid|dex(es)?|liquidat\w+|tokeni[sz]\w+|rwa)\b/i,
  g: GOLD,
  f: FUTURES,
};
export const topicsOf = (s) => Object.keys(TOPICS).filter((k) => TOPICS[k].test(String(s || ""))).join("");
