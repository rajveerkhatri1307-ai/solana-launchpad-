"use client";

// The picture a card shows the moment the page opens: the coin a reel became (its own logo and live figures are real), or
// the account it belongs to. Drawn by this site, so it needs nobody's answer.
import React from "react";
import { Play, ImageIcon } from "lucide-react";
import TokenLogo from "../TokenLogo";

export const KIND_NAME = { memes: "Crypto memes", memecoins: "Meme coin", news: "Crypto news", india: "Crypto in India", learn: "People & learning", exchanges: "Exchange or wallet", chains: "Crypto project", viral: "Viral memes" };
const TONE = {
  memes: ["#f59e0b", "#db2777"],
  memecoins: ["#22c55e", "#7c3aed"],
  news: ["#0ea5e9", "#6d28d9"],
  india: ["#fb923c", "#15803d"],
  learn: ["#a855f7", "#2563eb"],
  exchanges: ["#eab308", "#b45309"],
  chains: ["#14b8a6", "#7c3aed"],
  viral: ["#f43f5e", "#f59e0b"],
};
// accounts whose own coin's logo this site holds
const COIN = { solana: "SOL", solanaconf: "SOL", ethereum: "ETH", binance: "BNB", bnbchain: "BNB", dogecoin: "DOGE", cardano: "ADA", polkadotnetwork: "DOT", polkadot: "DOT", litecoin: "LTC", avalancheavax: "AVAX", trondao: "TRX", tezos: "XTZ", algorand: "ALGO", chainlink: "LINK", chainlinklabs: "LINK", hedera: "HBAR", stellarorg: "XLM", cosmos: "ATOM", nearprotocol: "NEAR", suinetwork: "SUI", aptos: "APT", arbitrum: "ARB", optimism: "OP", ripple: "XRP", bitcoin: "BTC", cryptocomofficial: "CRO", okx: "OKB", okx_official: "OKB", kucoinexchange: "KCS", bitgetglobal: "BGB", bitget_official: "BGB", pudgypenguins: "PENGU", decentraland: "MANA", thesandboxgame: "SAND", axieinfinity: "AXS", vechainofficial: "VET", uniswaplabs: "UNI", tether: "USDT", circle: "USDC", shibarmy_official: "SHIB", worldcoin: "WLD" };

const letters = (n) => {
  const w = String(n || "?").replace(/[^\p{L}\p{N} ]+/gu, " ").trim().split(/\s+/);
  return ((w[0]?.[0] || "?") + (w[1]?.[0] || w[0]?.[1] || "")).toUpperCase();
};
export function Face({ acc, size = 64 }) {
  const [a, b] = TONE[acc.k] || TONE.chains;
  const y = COIN[acc.u];
  return (
    <span className="shrink-0 grid place-items-center rounded-full" style={{ width: size, height: size, background: `linear-gradient(135deg, ${a}, ${b})`, padding: size > 80 ? 4 : 2.5 }}>
      <span className="soc-face grid place-items-center w-full h-full rounded-full overflow-hidden">
        {y ? <TokenLogo symbol={y} sizeClass="w-full h-full rounded-full text-[10px]" /> : <span className="grid place-items-center w-full h-full rounded-full font-black" style={{ fontSize: size * 0.32, color: "#fff", background: `linear-gradient(135deg, ${a}66, ${b}cc)` }}>{letters(acc.n)}</span>}
      </span>
    </span>
  );
}

export default function Poster({ post, acc, loading, onOpen }) {
  const coin = post?.cs?.[0];
  const [a, b] = TONE[acc?.k || (coin ? "memecoins" : "memes")];
  const label = acc ? KIND_NAME[acc.k] : post.reel ? "Reel" : "Post";
  return (
    <button type="button" onClick={onOpen} disabled={!onOpen} aria-label={acc ? `See the newest posts of ${acc.n}` : `Open this ${post.reel ? "reel" : "post"}`} className="soc-poster absolute inset-0 w-full overflow-hidden text-center" style={{ background: `radial-gradient(120% 80% at 20% 0%, ${a}55, transparent 60%), radial-gradient(120% 90% at 90% 100%, ${b}77, transparent 62%), #12081f` }}>
      {loading && <span aria-hidden="true" className="soc-shine" />}
      <span className="relative h-full flex flex-col items-center justify-center gap-3 px-5">
        {acc ? <Face acc={acc} size={92} /> : coin ? <TokenLogo src={coin.i} mint={coin.a} symbol={coin.y} hd sizeClass="w-32 h-32 rounded-3xl text-3xl" /> : <span className="grid place-items-center w-20 h-20 rounded-3xl" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}>{post.reel ? <Play className="w-9 h-9" style={{ color: "#fff", fill: "#fff" }} /> : <ImageIcon className="w-9 h-9" style={{ color: "#fff" }} />}</span>}
        <span className="block min-w-0 max-w-full">
          <span className="block font-black text-lg leading-tight truncate" style={{ color: "#fff" }}>{acc ? acc.n : coin ? `$${coin.y}` : post.w ? "Shared by the crypto press" : post.n > 1 ? `Behind ${post.n} coins` : "Became a coin"}</span>
          <span className="block text-[12.5px] mt-0.5 truncate" style={{ color: "rgba(255,255,255,0.72)" }}>{acc ? `@${acc.u}` : coin ? coin.n : label}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-black" style={{ background: "rgba(255,255,255,0.16)", color: "#fff" }}>
          {acc ? label : <><Play className="w-3 h-3" style={{ fill: "currentColor" }} /> {label}</>}
        </span>
      </span>
    </button>
  );
}
