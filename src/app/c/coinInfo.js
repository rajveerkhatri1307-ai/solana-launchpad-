// Real figures for a shared coin link (/c/<mint>): the coin's most-liquid DexScreener pool, else (coins
// launched here that DexScreener hasn't listed yet) its on-chain bonding curve and Metaplex name/logo.
// Nothing is estimated: a missing figure is left out of the preview.
import { PublicKey } from "@solana/web3.js";
import { priceSound } from "../pickPool";
import { DynamicBondingCurveClient } from "@meteora-ag/dynamic-bonding-curve-sdk";
import { withRpc } from "../api/solanaRpc";
import { getSolUsd } from "../api/solUsd";
import { addMeta, findConfig, poolView } from "../api/curveData";

const isAddr = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(s || "")) || /^0x[0-9a-fA-F]{40}$/.test(String(s || ""));

export async function coinInfo(mint, chain = "solana") {
  if (!isAddr(mint)) return null;
  const ch = /^[a-z0-9-]{2,30}$/.test(chain || "") ? chain : "solana";
  try {
    const get = async (u) => {
      const r = await fetch(u, { next: { revalidate: 60 }, signal: AbortSignal.timeout(5000) });
      return r.ok ? r.json() : null;
    };
    let pairs = await get(`https://api.dexscreener.com/token-pairs/v1/${ch}/${mint}`);
    // token-pairs answers [] for a few big coins; the older endpoint still lists them
    if (!Array.isArray(pairs) || !pairs.length) pairs = (await get(`https://api.dexscreener.com/latest/dex/tokens/${mint}`))?.pairs || [];
    pairs = pairs.filter((p) => !p.chainId || p.chainId === ch);
    const own = (Array.isArray(pairs) ? pairs : []).filter((p) => p?.baseToken?.address === mint && Number(p.priceUsd) > 0);
    own.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
    const p = own.find((x) => priceSound(x, own, mint)); // never a pool priced through a wrongly priced token (pickPool.js)
    if (p) {
      return {
        name: p.baseToken.name,
        symbol: p.baseToken.symbol,
        image: p.info?.imageUrl || "",
        priceUsd: Number(p.priceUsd),
        mcapUsd: Number(p.marketCap || p.fdv) || 0,
        change24: Number.isFinite(Number(p.priceChange?.h24)) ? Number(p.priceChange.h24) : null,
      };
    }
  } catch {}
  if (ch !== "solana") return null;
  try {
    const found = await findConfig();
    if (!found) return null;
    const [solUsd, view] = await Promise.all([
      getSolUsd().catch(() => 0),
      withRpc(async (connection) => {
        const client = new DynamicBondingCurveClient(connection, "confirmed");
        const pool = await client.state.getPoolByBaseMint(new PublicKey(mint));
        if (!pool) return null;
        const [v] = await addMeta(connection, [poolView(pool, found.account)]);
        return v;
      }, { skip: ["publicnode"] }),
    ]);
    if (!view?.symbol) return null;
    return {
      name: view.name || view.symbol,
      symbol: view.symbol,
      image: view.image || "",
      priceUsd: solUsd > 0 ? view.priceSol * solUsd : 0,
      mcapUsd: solUsd > 0 ? view.mcapSol * solUsd : 0,
      change24: null,
      progress: view.graduated ? 1 : view.progress,
    };
  } catch {
    return null;
  }
}

export const money = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${Math.round(v)}`);

// 4 significant digits, tiny prices as $0.0₅3926
export function priceText(v) {
  if (!(v > 0)) return "";
  if (v >= 1) return `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const z = Math.floor(-Math.log10(v));
  if (z < 4) return `$${v.toPrecision(4)}`;
  const sub = String(z).split("").map((d) => "₀₁₂₃₄₅₆₇₈₉"[d]).join("");
  return `$0.0${sub}${Math.round(v * 10 ** (z + 4)).toString().replace(/0+$/, "")}`;
}

// Rupees for text the server writes (link previews, page descriptions): the site's visitors are mostly in India, and the
// app that fetches a preview (WhatsApp, Telegram, X) can't say where the person reading it is. Same live rate as the site's.
export async function inrRate() {
  try {
    const { fxRates } = await import("../api/fxRates");
    const r = Number((await fxRates())?.rates?.INR);
    return r > 0 ? r : null;
  } catch {
    return null;
  }
}
const IN = (v, d) => v.toLocaleString("en-IN", { maximumFractionDigits: d });
/** ₹ short form with Indian units: ₹45.08 Cr, ₹9.35 L, ₹45,960. */
export function inrShort(usd, rate) {
  const v = usd * rate;
  if (!(v > 0)) return "";
  if (v >= 1e12) return `₹${(v / 1e12).toFixed(2)} L Cr`;
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`;
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(2)} L`;
  return `₹${IN(v, v >= 100 ? 0 : 2)}`;
}
/** ₹ price, 4 significant digits; tiny prices as ₹0.0₅3926 unless `plain` (fonts without subscript digits). */
export function inrPrice(usd, rate, plain = false) {
  const v = usd * rate;
  if (!(v > 0)) return "";
  if (v >= 1) return `₹${IN(v, 2)}`;
  const z = Math.floor(-Math.log10(v));
  if (z < 4 || plain) return `₹${v.toFixed(Math.min(z + 4, 14)).replace(/(\.\d*?)0+$/, "$1")}`;
  const sub = String(z).split("").map((d) => "₀₁₂₃₄₅₆₇₈₉"[d]).join("");
  return `₹0.0${sub}${Math.round(v * 10 ** (z + 4)).toString().replace(/0+$/, "")}`;
}
