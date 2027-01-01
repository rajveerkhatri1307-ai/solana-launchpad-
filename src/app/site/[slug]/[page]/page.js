// A coin website's other pages: createcrypto.in/<name>/chart | supply | holders | buy | video (next.config.mjs sends them
// here), also /site/<name>/<page> and /site/<address>/<page>. Same coin, same design, same real live figures as its home page.
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { siteFor } from "../../siteData";
import CoinSite from "../../CoinSite";
import SiteHeld from "../../SiteHeld";

export const dynamic = "force-dynamic";

const SITE_PAGES = { chart: "Chart & trades", supply: "Supply", holders: "Holders", buy: "How to buy", video: "Video" };
const load = cache((key) => siteFor(key));

function base() {
  const h = headers();
  const host = (h.get("x-forwarded-host") || h.get("host") || "").toLowerCase().split(":")[0];
  const env = (process.env.SITE_URL || "").replace(/\/+$/, "");
  return env || (host && !/^localhost$|^127\./.test(host) ? `https://${host}` : "https://createcrypto.in");
}
const home = (c) => (c.example ? "/example" : c.slug && !c.test ? `/${c.slug}` : `/site/${c.mint}`);

export async function generateMetadata({ params }) {
  const page = String(params.page || "");
  if (!SITE_PAGES[page]) return { title: "Coin website | CreateCrypto", robots: { index: false } };
  const c = await load(decodeURIComponent(String(params.slug || ""))).catch(() => null);
  if (!c || c.check?.v !== "ok") return { title: "Coin website | CreateCrypto", robots: { index: false, follow: false } };
  const title = `${c.name} ($${c.symbol}) · ${SITE_PAGES[page]}${c.example ? " · Example website" : ""}`;
  const description = c.description.slice(0, 200);
  const path = `${home(c)}/${page}`;
  return {
    metadataBase: new URL(base()),
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: `${c.name} on CreateCrypto`, type: "website", images: [`/c/${c.mint}/opengraph-image`] },
    twitter: { card: "summary_large_image", title, description, images: [`/c/${c.mint}/opengraph-image`] },
    robots: c.example || c.hiddenWhy || c.test ? { index: false } : undefined,
  };
}

export default async function CoinWebsitePage({ params }) {
  const page = String(params.page || "");
  if (!SITE_PAGES[page]) notFound();
  const key = decodeURIComponent(String(params.slug || ""));
  const c = await load(key);
  if (!c) notFound();
  if (c.slug && key !== c.slug && !c.test && !c.example) redirect(`/${c.slug}/${page}`);
  if (c.check?.v !== "ok") return <SiteHeld state={c.check?.v === "no" ? "no" : "wait"} />;
  return <CoinSite coin={c} siteUrl={`${base()}${home(c)}`} page={page} />;
}
