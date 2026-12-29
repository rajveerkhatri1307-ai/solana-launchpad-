// Shareable coin link: /c/<mint>?ref=<wallet>&chain=<id>
// Telegram, WhatsApp, X and Discord read this page's tags (no JavaScript) and show a preview card with the
// coin's real name, logo, price and market cap. People who open it are sent straight to the coin page.
import { headers } from "next/headers";
import { coinInfo, inrPrice, inrRate, inrShort, money, priceText } from "../coinInfo";
import OpenCoin from "./OpenCoin";

export const revalidate = 60;

function siteBase() {
  const env = (process.env.SITE_URL || "").replace(/\/+$/, "");
  if (env) return env;
  const h = headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "";
  if (host && !/^localhost|^127\./.test(host)) return `https://${host}`;
  return "https://createcrypto.in";
}

export async function generateMetadata({ params, searchParams }) {
  const mint = String(params.mint || "");
  const chain = String(searchParams?.chain || "solana");
  const base = siteBase();
  const c = await coinInfo(mint, chain).catch(() => null);
  const name = c ? `${c.name} ($${c.symbol})` : "A coin on CreateCrypto";
  const bits = [];
  const inr = await inrRate(); // rupees first, dollars beside (see coinInfo.js)
  if (c?.priceUsd > 0) bits.push(`Price ${inr ? `${inrPrice(c.priceUsd, inr)} (${priceText(c.priceUsd)})` : priceText(c.priceUsd)}`);
  if (c?.mcapUsd > 0) bits.push(`Market cap ${inr ? `${inrShort(c.mcapUsd, inr)} (${money(c.mcapUsd)})` : money(c.mcapUsd)}`);
  if (c?.change24 != null) bits.push(`24h ${c.change24 >= 0 ? "+" : ""}${c.change24.toFixed(1)}%`);
  if (c?.progress != null && c.progress < 1) bits.push(`${Math.round(c.progress * 100)}% to graduation`);
  const description = `${bits.join(" · ")}${bits.length ? ". " : ""}Live chart, safety check and buy/sell on CreateCrypto.`;
  const title = `${name} | CreateCrypto`;
  return {
    metadataBase: new URL(base),
    title,
    description,
    alternates: { canonical: `/c/${mint}` },
    openGraph: { title, description, url: `/c/${mint}`, siteName: "CreateCrypto", type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function CoinLink({ params, searchParams }) {
  const mint = String(params.mint || "");
  const q = new URLSearchParams();
  q.set("coin", mint);
  for (const k of ["chain", "ref"]) if (searchParams?.[k]) q.set(k, String(searchParams[k]));
  const target = `/?${q.toString()}`;
  return (
    <main style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#a1a1aa", fontSize: 14 }}>
      <OpenCoin target={target} />
      <a href={target} style={{ color: "#34d399" }}>Opening the coin on CreateCrypto…</a>
    </main>
  );
}
