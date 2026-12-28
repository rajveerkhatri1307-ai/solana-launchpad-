import { noteLinks } from "./coinLinks";
// Links to posts on X and Instagram that the site's robots see in coins' own profiles while they do their work, left
// here for the post robot (socialBot.js). A small file of its own, so the robots that report don't load that code.
import { parsePost } from "../socialLinks";

const BOX = (globalThis.__prSocialInbox ||= new Map()); // "x:123" -> { p: post, c: Map("chain:addr" -> coin) }

/** chain: DexScreener chain id · coin: { y: ticker, n: name, i: logo, m: market cap, b: born (ms), k: its best market cap } · links: any texts holding links */
export function heardLinks(chain, addr, coin, links) {
  if (!chain || !addr) return;
  noteLinks(chain, addr, links); // the coin's own website / X / Telegram for the table's link icons
  for (const l of links || []) {
    const s = String(l || "");
    if (s.length < 20 || !(s.includes("/status") || s.includes("instagram.com/"))) continue;
    const p = parsePost(s);
    if (!p) continue;
    let e = BOX.get(p.key);
    if (!e) {
      if (BOX.size > 6000) BOX.delete(BOX.keys().next().value);
      BOX.set(p.key, (e = { p, c: new Map(), at: Date.now() }));
    }
    if (e.c.size < 60) e.c.set(`${chain}:${/^0x[0-9a-fA-F]{40}$/.test(addr) ? addr.toLowerCase() : addr}`, coin || {});
  }
}
export const socialInbox = BOX;
