// A coin's free website: /site/<name> (its ticker in small letters) or /site/<address>; <name>.createcrypto.in once the
// wildcard DNS record exists (next.config.mjs rewrites it here). Made from the coin's launch details and real figures.
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { siteFor } from "../siteData";
import { money, priceText } from "../../c/coinInfo";
import CoinSite from "../CoinSite";

export const dynamic = "force-dynamic";

const load = cache((key) => siteFor(key));

// Where the visitor is: a coin's own subdomain sends its links to the main site; anywhere else they stay relative
function where() {
  const h = headers();
  const host = (h.get("x-forwarded-host") || h.get("host") || "").toLowerCase().split(":")[0];
  const sub = /^([a-z0-9-]+)\.createcrypto\.in$/.exec(host);
  const onSub = Boolean(sub && sub[1] !== "www");
  const env = (process.env.SITE_URL || "").replace(/\/+$/, "");
  const base = env || (host && !/^localhost$|^127\./.test(host) ? `https://${onSub ? "createcrypto.in" : host}` : "https://createcrypto.in");
  return { base, main: onSub ? "https://createcrypto.in" : "", onSub };
}

export async function generateMetadata({ params }) {
  const c = await load(decodeURIComponent(String(params.slug || ""))).catch(() => null);
  const { base } = where();
  if (!c) return { title: "Coin website | CreateCrypto", robots: { index: false } };
  const title = `${c.name} ($${c.symbol}) | Official website`;
  const bits = [];
  if (c.priceUsd > 0) bits.push(`Price ${priceText(c.priceUsd)}`);
  if (c.mcapUsd > 0) bits.push(`Market cap ${money(c.mcapUsd)}`);
  const description = `${c.description.slice(0, 220)}${bits.length ? ` · ${bits.join(" · ")}` : ""}`;
  const path = `/site/${c.slug || c.mint}`;
  return {
    metadataBase: new URL(base),
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: `${c.name} on CreateCrypto`, type: "website", images: [`/c/${c.mint}/opengraph-image`] },
    twitter: { card: "summary_large_image", title, description, images: [`/c/${c.mint}/opengraph-image`] },
    robots: c.hiddenWhy || c.test ? { index: false } : undefined,
  };
}

export default async function CoinWebsite({ params }) {
  const key = decodeURIComponent(String(params.slug || ""));
  const c = await load(key);
  if (!c) notFound();
  const { base, main, onSub } = where();
  // an address in the link: send it on to the coin's readable name
  if (!onSub && c.slug && key !== c.slug && !c.test) redirect(`/site/${c.slug}`);
  return <CoinSite coin={c} main={main} siteUrl={`${base}/site/${c.slug || c.mint}`} />;
}
