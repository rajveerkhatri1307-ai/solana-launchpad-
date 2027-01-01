// Launch robot ("launchcheck"): every coin launched on CreateCrypto's own launch settings, checked end to end the way a
// wallet, a trading app and a visitor meet it, again and again, and repaired where the site can:
//   ticker   letters and numbers only (an emoji ticker shows blank in some wallets and can't be searched)
//   details  the details file its on-chain record names loads (through its own gateway), is valid and names a logo
//   logo     the logo loads, how fast and how big (wallets give up on slow pictures)
//   jupiter  Jupiter lists it with its logo (trading apps and wallets read Jupiter), its audit: not flagged, no mint / freeze authority
//   scanners RugCheck's report: score and risks (what wallets' scam warnings are built from)
//   safety   CreateCrypto's own scam check passes (else the coin is hidden here)
//   website  its free website has a name and passed the content check
//   logoBot  the logo robot holds its picture (tables show it at once)
//   price    the price robot prices it (curve read on-chain)
//   search   the site's search finds it
// Repairs: reading the details file and the logo through the coin's own (dedicated) gateway warms that gateway for the first
// wallet; the logo robot is handed the picture; the website's content check is started; the scam check is asked again.
// The coins' on-chain details can't be changed (the launch settings make them immutable), so a wrong ticker is reported, not fixed.
// A coin under an hour old is checked every minute, under a day every 10 minutes, older every 6 hours; a new one at once.
// Status: /api/launch-bot (?mint= one coin), the robots panel, the site doctor.
import { registerRobot, beat, easeLevel } from "./robots";
import { askSelf } from "./speedGuard";
import { logoNow, noteLogos } from "./logoBot";
import { checkCoins } from "./coinSafety";
import { quotesFor } from "./priceBot";
import { launchJson, launchImageBytes, ownGateway, cidOf } from "./launchFiles";
import { slugOf } from "../site/siteData";
import { siteVerdict, checkSite } from "../site/siteCheck";

const S = (globalThis.__prLaunchBot ||= { coins: new Map(), turns: 0, lastList: 0, list: [], started: 0, lastErr: "", rug: new Map(), timer: null });
const TICKER_OK = /^[A-Za-z0-9]{1,10}$/;
const MIN = 60_000;

const every = (c, now) => {
  const age = now - (c.launchedAt || 0) * (c.launchedAt > 1e12 ? 1 : 1000);
  return age < 3600e3 ? MIN : age < 86400e3 ? 10 * MIN : 360 * MIN;
};

async function timed(url, { json = false, max = 4e6, timeoutMs = 9000 } = {}) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs), headers: { "User-Agent": "Mozilla/5.0 (compatible; createcrypto-launch-check/1.0)" } });
    const type = (r.headers.get("content-type") || "").split(";")[0].trim();
    if (!r.ok) return { ok: false, status: r.status, ms: Date.now() - t0 };
    const buf = Buffer.from(await r.arrayBuffer());
    const out = { ok: buf.length > 0 && buf.length <= max, status: r.status, ms: Date.now() - t0, bytes: buf.length, type };
    if (json) {
      try {
        out.json = JSON.parse(buf.toString("utf8"));
      } catch {
        out.ok = false;
        out.bad = "not JSON";
      }
    }
    return out;
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - t0, error: String(e?.message || e).slice(0, 80) };
  }
}

const publicGateway = (u) => /gateway\.pinata\.cloud|ipfs\.io|dweb\.link|cloudflare-ipfs/i.test(String(u || ""));

// Jupiter refuses Hostinger's address now and then: its last answer for the coin (up to 30 min) stands in, so the line isn't dropped
const JUP_LAST = globalThis.__prLaunchJup || (globalThis.__prLaunchJup = new Map());
async function jupRecord(mint) {
  const last = () => {
    const h = JUP_LAST.get(mint);
    return h && Date.now() - h.at < 30 * 60000 ? { ...h.v, oldMin: Math.max(1, Math.round((Date.now() - h.at) / 60000)) } : { asked: false };
  };
  const keep = (v) => {
    JUP_LAST.set(mint, { at: Date.now(), v });
    if (JUP_LAST.size > 500) JUP_LAST.delete(JUP_LAST.keys().next().value);
    return v;
  };
  try {
    const r = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${mint}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return last();
    const list = await r.json();
    const t = (Array.isArray(list) ? list : []).find((x) => x?.id === mint);
    if (!t) return keep({ asked: true, found: false });
    return keep({
      asked: true,
      found: true,
      icon: Boolean(t.icon),
      symbol: t.symbol || "",
      sus: Boolean(t.audit?.isSus),
      mintOff: t.audit?.mintAuthorityDisabled !== false,
      freezeOff: t.audit?.freezeAuthorityDisabled !== false,
      organic: t.organicScoreLabel || "",
      holders: t.holderCount ?? null,
      verified: Boolean(t.isVerified),
    });
  } catch {
    return last();
  }
}

// RugCheck's summary, at most once per coin every 3 hours (its report hardly changes)
async function rugcheck(mint, now) {
  const kept = S.rug.get(mint);
  if (kept && now - kept.at < 3 * 3600e3) return kept;
  try {
    const r = await fetch(`https://api.rugcheck.xyz/v1/tokens/${mint}/report/summary`, { signal: AbortSignal.timeout(9000) });
    if (!r.ok) return kept || { asked: false, status: r.status };
    const j = await r.json();
    const v = {
      asked: true,
      at: now,
      score: j?.score_normalised ?? null,
      risks: (Array.isArray(j?.risks) ? j.risks : []).map((x) => ({ name: String(x?.name || "").slice(0, 60), level: x?.level || "" })).slice(0, 8),
      lpLocked: j?.lpLockedPct ?? null,
    };
    S.rug.set(mint, v);
    return v;
  } catch {
    return kept || { asked: false };
  }
}

async function checkOne(c, now) {
  const mint = c.mint;
  const born = (c.launchedAt || 0) * (c.launchedAt > 1e12 ? 1 : 1000);
  const out = { mint, name: c.name || "", symbol: c.symbol || "", at: now, young: born > 0 && now - born < 86400e3, checks: {} };
  const C = out.checks;
  const issue = (key, ok, detail, fixable = false) => (C[key] = { ok, detail, ...(fixable ? { fixable } : {}) });

  // ticker
  issue("ticker", TICKER_OK.test(c.symbol || ""), TICKER_OK.test(c.symbol || "") ? `$${c.symbol}` : `"${c.symbol}" has characters some wallets show blank; a coin's details can't be changed after launch`);

  // details file + logo, through the coin's own gateway (this also warms a dedicated gateway for the first wallet)
  const uri = c.uri || "";
  let meta = /^https?:\/\//.test(uri) ? await timed(uri, { json: true, max: 200_000 }) : { ok: false, error: "no address" };
  const kept = meta.ok ? null : launchJson(uri);
  if (!meta.ok && kept) meta = { ok: true, ms: null, json: kept, fromCopy: true };
  // Pinata's public gateway refuses Hostinger's address (429): the site's own gateway serves the same file to this server
  const refused = (x) => x && (x.status === 429 || x.status === 403);
  const firstMeta = meta;
  if (!meta.ok && ownGateway() && cidOf(uri)) {
    const alt = await timed(ownGateway() + cidOf(uri), { json: true, max: 200_000 });
    if (alt.ok) meta = { ...alt, viaOwn: true };
  }
  const img = meta.json?.image || c.image || "";
  issue(
    "details",
    Boolean(meta.ok && meta.json?.name && img),
    meta.ok
      ? `${meta.fromCopy ? "read from the site's own copy (its gateway refused this server)" : meta.viaOwn ? `read through the site's own gateway in ${(meta.ms / 1000).toFixed(1)} s (the public one refuses this server; wallets read it themselves)` : `loads in ${(meta.ms / 1000).toFixed(1)} s`}${publicGateway(uri) ? " · on Pinata's slow public gateway (coins launched now use the site's own gateway)" : ""}`
      : `didn't load${meta.status ? ` (HTTP ${meta.status})` : meta.error ? ` (${meta.error})` : ""}`,
    !meta.ok
  );
  // refused everywhere (not missing): the server can't tell, so it isn't counted as the coin's problem
  if (!meta.ok && refused(firstMeta)) C.details = { ok: false, skip: true, detail: `this server couldn't check it: the gateways refused its address (HTTP ${firstMeta.status}); wallets read it from their own` };
  if (img) {
    let pic = await timed(img, { max: 6e6 });
    const firstPic = pic;
    if (!pic.ok && launchImageBytes(img)) pic = { ok: true, fromCopy: true, bytes: launchImageBytes(img).length, ms: null };
    // the site's own gateway serves the site's logos to this server (the public one refuses Hostinger's address)
    if (!pic.ok && ownGateway() && cidOf(img)) {
      const alt = await timed(ownGateway() + cidOf(img), { max: 6e6 });
      if (alt.ok) pic = { ...alt, viaOwn: true };
    }
    if (!pic.ok && refused(firstPic)) C.logo = { ok: false, skip: true, detail: `this server couldn't check it: the gateway refused its address (HTTP ${firstPic.status}); wallets load it themselves` };
    else {
      // speed counts as wallets see it: through the address in the details file (a read through the site's own gateway says nothing about that)
      const slow = pic.ok && !pic.viaOwn && pic.ms != null && pic.ms > 4000;
      const big = pic.ok && pic.bytes > 600_000;
      issue(
        "logo",
        Boolean(pic.ok && !slow && !big),
        pic.ok
          ? `${pic.fromCopy ? "the site's own copy" : pic.viaOwn ? "read through the site's own gateway" : `${(pic.ms / 1000).toFixed(1)} s`} · ${Math.round(pic.bytes / 1024)} KB${slow ? " · slow: wallets may give up" : ""}${big ? " · big for wallets" : ""}`
          : `didn't load${pic.status ? ` (HTTP ${pic.status})` : ""}`,
        !pic.ok
      );
    }
  } else if (C.details?.skip) C.logo = { ok: false, skip: true, detail: "this server couldn't read the details file that names the logo" };
  else issue("logo", false, "the details file names no logo");

  // Jupiter (trading apps and wallets read it)
  const j = await jupRecord(mint);
  if (j.asked)
    issue(
      "jupiter",
      Boolean(j.found && j.icon && !j.sus && j.mintOff && j.freezeOff),
      !j.found
        ? "not listed yet (new pools usually appear within minutes)"
        : `listed${j.icon ? " with its logo" : " without a logo"}${j.sus ? " · flagged by Jupiter's audit (often cleared once its checks finish)" : ""}${!j.mintOff ? " · mint authority on" : ""}${!j.freezeOff ? " · freeze authority on" : ""}${j.holders != null ? ` · ${j.holders} holders` : ""}${j.organic ? ` · organic score ${j.organic}` : ""}${j.oldMin ? ` (Jupiter's answer of ${j.oldMin} min ago)` : ""}`
    );

  // scam scanners
  const rug = await rugcheck(mint, now);
  if (rug.asked) {
    const danger = rug.risks.filter((r) => /danger/i.test(r.level));
    issue(
      "scanners",
      danger.length === 0,
      `RugCheck ${rug.score != null ? `score ${rug.score} (1 = best)` : "checked"}${rug.risks.length ? ` · ${rug.risks.map((r) => r.name).join(", ")}` : " · no risks"}${rug.lpLocked != null ? ` · pool locked ${Math.round(rug.lpLocked)}%` : ""}`
    );
  }

  // CreateCrypto's own scam check (asked again when it isn't passing)
  try {
    const v = (await checkCoins([{ mint }], { fresh: true }))[mint];
    issue("safety", Boolean(v?.ok), v ? (v.ok ? "passes CreateCrypto's scam check" : `hidden: ${v.why || "checking"}`) : "checking", !v?.ok);
  } catch {}

  // free website
  try {
    const slug = await slugOf(mint);
    let v = siteVerdict(mint);
    if (!v && slug) v = (await checkSite({ mint, name: c.name, symbol: c.symbol, description: meta.json?.description || "", image: img }, 2000))?.v || null;
    issue("website", Boolean(slug && v === "ok"), slug ? (v === "ok" ? `createcrypto.in/${slug}` : v === "no" ? "no website (content check)" : "content check running") : "no site name yet", !slug || !v);
  } catch {}

  // logo robot
  const have = Boolean(logoNow(mint));
  if (!have && img) noteLogos([{ baseToken: { address: mint }, info: { imageUrl: img } }], 5);
  issue("logoBot", have, have ? "tables show its logo at once" : "logo robot is fetching it", !have);

  // price
  try {
    const q = (await quotesFor([mint], { waitMs: 3000 }))[mint];
    issue("price", Boolean(q?.price > 0), q?.price > 0 ? `priced (${q.status || "single"})` : "no price yet");
  } catch {}

  // search
  const idx = globalThis.__prSearchSite?.coins || [];
  issue("search", idx.some((x) => x?.mint === mint), idx.length ? "found by the site's search" : "search index not loaded yet");

  const bad = Object.entries(C).filter(([, x]) => !x.ok && !x.skip);
  out.ok = bad.length === 0;
  out.problems = bad.map(([k, x]) => `${k}: ${x.detail}`);
  return out;
}

async function turn() {
  if (S.busy) return;
  S.busy = true;
  const now = Date.now();
  try {
    if (easeLevel() >= 2) return;
    // the launch list, from the site's own (cached) route
    if (now - S.lastList > 60_000 || !S.list.length) {
      const r = await askSelf("/api/curve?all=1", { timeoutMs: 45000 });
      if (Array.isArray(r?.json?.coins)) {
        S.list = r.json.coins;
        S.lastList = now;
      } else if (r?.error || r?.status >= 500) S.lastErr = `launch list: ${r.error || `HTTP ${r.status}`}`;
    }
    const due = S.list
      .filter((c) => c?.mint)
      .filter((c) => {
        const seen = S.coins.get(c.mint);
        return !seen || now - seen.at > every(c, now) || (!seen.ok && now - seen.at > 2 * MIN);
      })
      .sort((a, b) => (b.launchedAt || 0) - (a.launchedAt || 0))
      .slice(0, 4); // at most 4 coins a turn
    for (const c of due) {
      try {
        S.coins.set(c.mint, await checkOne(c, Date.now()));
      } catch (e) {
        S.lastErr = String(e?.message || e).slice(0, 140);
      }
    }
    S.turns++;
    beat("launchcheck");
  } catch (e) {
    S.lastErr = String(e?.message || e).slice(0, 140);
    beat("launchcheck", S.lastErr);
  } finally {
    S.busy = false;
  }
}

export function startLaunchBot() {
  if (S.timer) return;
  S.started = Date.now();
  registerRobot({ id: "launchcheck", name: "Launch robot", job: "Checks every coin launched on CreateCrypto end to end (ticker, details file, logo speed, Jupiter, RugCheck, scam check, website, price, search) and repairs what it can", everyMs: 30_000, restart: startLaunchBot });
  S.timer = setInterval(() => turn().catch(() => {}), 30_000);
  S.timer.unref?.();
  setTimeout(() => turn().catch(() => {}), 20_000);
}

/** Check one coin now (the launch form and My Coins ask right after a launch). */
export async function checkLaunchNow(mint) {
  let c = S.list.find((x) => x.mint === mint);
  if (!c) {
    S.lastList = 0;
    await turn().catch(() => {});
    c = S.list.find((x) => x.mint === mint);
  }
  if (!c) return null;
  const v = await checkOne(c, Date.now());
  S.coins.set(mint, v);
  return v;
}

export function launchBotStatus(mint = "") {
  if (mint) return S.coins.get(mint) || null;
  const all = [...S.coins.values()].sort((a, b) => b.at - a.at);
  return {
    running: Boolean(S.timer),
    turns: S.turns,
    launches: S.list.length,
    checked: all.length,
    passing: all.filter((x) => x.ok).length,
    lastErr: S.lastErr || null,
    coins: all.slice(0, 50).map(({ mint: m, symbol, name, at, ok, young, problems }) => ({ mint: m, symbol, name, at, ok, young, problems })),
  };
}
