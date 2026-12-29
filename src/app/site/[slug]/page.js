// A coin's free website: createcrypto.in/<name> (its ticker in small letters; next.config.mjs sends a one-word address here),
// /site/<name> or /site/<address>. Made from the coin's launch details and real figures. /example shows a real coin's logo,
// description and live figures as an example of it.
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { siteFor } from "../siteData";
import { inrPrice, inrRate, inrShort, money, priceText } from "../../c/coinInfo";
import CoinSite from "../CoinSite";
import SiteHeld from "../SiteHeld";

export const dynamic = "force-dynamic";

const load = cache((key) => siteFor(key));

// The site's own address, for links that leave the page (share links, previews)
function where() {
  const h = headers();
  const host = (h.get("x-forwarded-host") || h.get("host") || "").toLowerCase().split(":")[0];
  const env = (process.env.SITE_URL || "").replace(/\/+$/, "");
  return { base: env || (host && !/^localhost$|^127\./.test(host) ? `https://${host}` : "https://createcrypto.in") };
}
const pathOf = (c) => (c.example ? "/example" : c.slug && !c.test ? `/${c.slug}` : `/site/${c.mint}`);

export async function generateMetadata({ params }) {
  const c = await load(decodeURIComponent(String(params.slug || ""))).catch(() => null);
  const { base } = where();
  if (!c) return { title: "Coin website | CreateCrypto", robots: { index: false } };
  if (c.check?.v !== "ok") return { title: "Coin website | CreateCrypto", robots: { index: false, follow: false } };
  if (c.example) {
    const t = "Example coin website | CreateCrypto";
    const d = "Every coin launched on CreateCrypto gets a free website like this one: its logo as a video, live price and a Buy button.";
    return { metadataBase: new URL(base), title: t, description: d, alternates: { canonical: "/example" }, robots: { index: false }, openGraph: { title: t, description: d, url: "/example" } };
  }
  const title = `${c.name} ($${c.symbol}) | Official website`;
  // rupees first (most visitors are in India; the app showing the preview can't tell where its reader is), dollars beside
  const inr = await inrRate();
  const bits = [];
  if (c.priceUsd > 0) bits.push(`Price ${inr ? `${inrPrice(c.priceUsd, inr)} (${priceText(c.priceUsd)})` : priceText(c.priceUsd)}`);
  if (c.mcapUsd > 0) bits.push(`Market cap ${inr ? `${inrShort(c.mcapUsd, inr)} (${money(c.mcapUsd)})` : money(c.mcapUsd)}`);
  const description = `${c.description.slice(0, 220)}${bits.length ? ` · ${bits.join(" · ")}` : ""}`;
  const path = pathOf(c);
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

export default async function CoinWebsite({ params, searchParams }) {
  const key = decodeURIComponent(String(params.slug || ""));
  const c = await load(key);
  if (!c) notFound();
  const { base } = where();
  // an address in the link: send it on to the coin's short, readable address
  if (c.slug && key !== c.slug && !c.test && !c.example) redirect(`/${c.slug}`);
  // flagged by the content check (no name, logo or text of the coin is shown), or still being checked
  if (c.check?.v !== "ok") return <SiteHeld state={c.check?.v === "no" ? "no" : "wait"} />;
  return <CoinSite coin={c} siteUrl={`${base}${pathOf(c)}`} want={c.example ? Number(searchParams?.design) || undefined : undefined} />;
}
