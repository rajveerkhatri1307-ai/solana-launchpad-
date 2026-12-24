// What the site's robots hear while they do their own work (a coin in a trending list, a community takeover, a new
// pair on an exchange…), left here for the world callout robot (worldCalls.js), which checks each coin and prices it
// itself. A small file of its own, so the robots that report don't load the callout robot's code.
const BOX = (globalThis.__prWorldInbox ||= new Map());

const norm = (a) => (/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : a);

/** src: who called it (see SOURCES in worldSources.js) · chain: DexScreener chain id, "" for an exchange coin (addr =
 *  its CoinGecko id) · facts: the source's own figures, shown with the callout · tier: a higher one may call again */
export function heard(src, chain, addr, facts = {}, tier = 0) {
  const a = norm(String(addr || ""));
  if (!src || !a) return;
  const key = `${src}|${chain}:${a}`;
  const old = BOX.get(key);
  BOX.set(key, { src, chain: String(chain || ""), addr: a, f: facts, tier, at: old?.at || Date.now() });
  if (BOX.size > 8000) BOX.delete(BOX.keys().next().value);
}

export const inbox = BOX;
