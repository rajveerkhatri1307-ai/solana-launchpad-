// Bluesky robot (started in instrumentation.js, a turn every 5 s): real Bluesky posts about crypto, futures, gold and
// commodities of the last 48 hours, for the Community page's Bluesky category.
//   Reading: Bluesky is an open network; its public API (public.api.bsky.app, no key) serves the crypto feeds people
//   built there. Each feed's newest page is read in turn (about every 50 seconds), and every 30 minutes a feed is read
//   back to 48 hours. Nothing is invented: every post, writer, picture and like count is Bluesky's own.
//   Filtering: only posts whose own words (or the article they share) are about crypto, futures, gold or commodities
//   (socialWords.js isMarket), no replies, no slurs / sexual content / "free money" (badWords), nothing that carries a
//   label (adult content, spam, a writer who asked not to be shown to logged-out visitors: "!no-unauthenticated"),
//   English or Hindi. The same words from one writer count once, and one writer shows at most WRITER posts per list.
//   Bluesky's developer guidelines (bsky.network/docs/developer-guidelines): a way to report posts (3 visitors hide one),
//   a way to block abusive writers (two of their posts hidden = all of them), and a post its writer deleted disappears:
//   every kept post is asked for again about every 10 minutes (getPosts) and dropped when Bluesky no longer serves it.
// Shown by the site's own cards (social/BskyPost.js); nothing on them leads out of the site. Kept in a temp file.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { registerRobot, beat, easeLevel, onMemoryShort } from "./robots";
import { badWords, isCrypto, topicsOf, hiGold, hiFut } from "./socialWords";

const API = "https://public.api.bsky.app/xrpc";
const FILE = path.join(os.tmpdir(), "createcrypto-bsky-v1.json");
const HOUR = 3600000;
const FRESH = 48 * HOUR;
const MAX = 7000;
const WRITER = 4; // posts of one writer in one list
const LANGS = new Set(["en", "hi"]);
// Bluesky's market feeds carry shop deals and tier names too ("Platinum" laptops, "Gold" badges): gold and the other
// commodities count only as markets (prices, ounces, barrels, futures…), futures only as trading words
const COMMOD = /\b(xau|xag|bullion|commodit(?:y|ies)|opec|troy ounces?|ounces? of (?:gold|silver)|barrels?|comex|lbma)\b|\b(?:gold|silver|oil|crude|brent|wti|copper|platinum|palladium|uranium|natural gas)\s+(?:price|prices|futures|market|markets|rall(?:y|ies|ied)|surge[sd]?|jump(?:s|ed)?|slide[sd]?|drop(?:s|ped)?|fell|falls|rose|rises|hits?|record|demand|reserves|etfs?|miners?|output|holdings)\b|\b(?:price|prices|futures) (?:of|for) (?:gold|silver|oil|crude|copper)\b/i;
const FUT = /\b(futures|perps?|perpetuals?|liquidat(?:ed|ion|ions)|open interest|funding rates?|options expiry)\b/i;
const topical = (s) => isCrypto(s) || COMMOD.test(s) || FUT.test(s) || hiGold(s) || hiFut(s);
// public crypto, markets and macro feeds on Bluesky (every post still has to pass the filters above)
const FEEDS = [
  ["crypto", "did:plc:3awqkacz33aitph7ojbzv24l/app.bsky.feed.generator/aaacg5mlmmibi"],
  ["h-crypto", "did:plc:tenurhgjptubkk5zf5qhi3og/app.bsky.feed.generator/h-crypto"],
  ["h-bitcoin", "did:plc:tenurhgjptubkk5zf5qhi3og/app.bsky.feed.generator/h-bitcoin"],
  ["btc-alts", "did:plc:rpvuwy2qhgrphmhu6uyuv36p/app.bsky.feed.generator/btc-eth-alts"],
  ["alts", "did:plc:rpvuwy2qhgrphmhu6uyuv36p/app.bsky.feed.generator/aaamb2jy7ohza"],
  ["news", "did:plc:ef3pb4ayru3qffqsovyl3kb5/app.bsky.feed.generator/crypto"],
  ["hot", "did:plc:ef6dpcrg7l3bac6mf7f2jcam/app.bsky.feed.generator/aaaltsdb6p62e"],
  ["gems", "did:plc:cithdmdkcyskaa5h4uutcvr4/app.bsky.feed.generator/aaadyyesx2tr4"],
  ["crypto2", "did:plc:ul4vzyf76je4t2evokp2ehby/app.bsky.feed.generator/aaagvdemucfda"],
  ["btc-only", "did:plc:sdefekbwuh2os7a47a44suuo/app.bsky.feed.generator/aaamihufnqrpc"],
  ["btc-talk", "did:plc:gwm7744bixjwwyntqobkulbq/app.bsky.feed.generator/aaadxqzct3n4o"],
  ["btc-xrp", "did:plc:sk77nhgequre3b2hz5pq76ut/app.bsky.feed.generator/aaanvp3fynyaw"],
  ["eth", "did:plc:t26pw5zbvjkx5z5eo3axomoc/app.bsky.feed.generator/crypto-eth"],
  ["xrp", "did:plc:t26pw5zbvjkx5z5eo3axomoc/app.bsky.feed.generator/crypto-xrp"],
  ["memes", "did:plc:evs3r7x66yqpvlqkwfzku2dw/app.bsky.feed.generator/aaalxpmuzsgw6"],
  ["base", "did:plc:hyckc5a4scdii4oijbouaiug/app.bsky.feed.generator/aaapudp6shqmc"],
  ["trading", "did:plc:vo7tbj7e6pzsvjf2ghihkjun/app.bsky.feed.generator/aaafqx3dmqud2"],
  ["markets", "did:plc:rpvuwy2qhgrphmhu6uyuv36p/app.bsky.feed.generator/market-stock-et"],
  ["stocks", "did:plc:bdooipvlxsllpljot2mdukkp/app.bsky.feed.generator/stockmrkt"],
  ["emini", "did:plc:oyrf4ru27pk44uc5rtckcmw6/app.bsky.feed.generator/eMini-Futures"],
  ["macro", "did:plc:qseyrr6mycnpjfnktvqudkl7/app.bsky.feed.generator/aaalyo62kz6hi"],
  // added Dec 2026 (each had fresh posts when checked): crypto traders, Solana and memecoins, trading and investing
  ["ct", "did:plc:5cgr3vgieoz4dh5nkhofpn33/app.bsky.feed.generator/aaaekwiqyodf4"], // "Crypto Twitter" on Bluesky
  ["sol", "did:plc:t26pw5zbvjkx5z5eo3axomoc/app.bsky.feed.generator/crypto-sol"],
  ["solana2", "did:plc:xe6cc2x7lz42hkkt3gdep4ek/app.bsky.feed.generator/aaaiawdreymww"],
  ["memecoin", "did:plc:t26pw5zbvjkx5z5eo3axomoc/app.bsky.feed.generator/crypto-meme"],
  ["doge", "did:plc:t26pw5zbvjkx5z5eo3axomoc/app.bsky.feed.generator/crypto-doge"],
  ["syndicate", "did:plc:fekomo3xzzblkcnj3c4k3zob/app.bsky.feed.generator/kizjixsrq2bqwin"], // daily crypto market talk
  ["chippr", "did:plc:hyckc5a4scdii4oijbouaiug/app.bsky.feed.generator/aaapun77bak6i"], // price moves, trading signals, exchanges
  ["investing", "did:plc:3zcfgju5ni2lb6ubwli4xdyq/app.bsky.feed.generator/aaaiad52tuzvo"],
  ["finance", "did:plc:mp33qrwuvsxucbzoh7kykslu/app.bsky.feed.generator/pure-finance"],
  ["quant", "did:plc:i3uimbnfm6bnebgql53rkl4i/app.bsky.feed.generator/aaai6qnetxe2y"],
];

const S = (globalThis.__prBsky ||= {
  posts: new Map(), // "b:<did>/<rkey>" -> post
  blocked: new Set(), // writers (did) hidden after reports
  reports: new Map(), // post key -> Set of visitors
  feeds: new Map(), // feed id -> { cur, deep, front }
  lists: null,
  builtAt: 0,
  turn: 0,
  loaded: false,
  busy: false,
  dirty: false,
  savedAt: 0,
  checkAt: 0,
  hides: [],
  asks: new Map(),
  stats: { turns: 0, calls: 0, failed: 0, read: 0, kept: 0, skipped: 0, deleted: 0, reported: 0, hidden: 0 },
});

const clean = (s, n) => String(s || "").replace(/[\u0000-\u0008\u000b-\u001f]+/g, " ").trim().slice(0, n);
const keyOf = (uri) => {
  const m = /^at:\/\/(did:[a-z0-9:._-]+)\/app\.bsky\.feed\.post\/([a-z0-9]+)$/i.exec(uri || "");
  return m ? `b:${m[1]}/${m[2]}` : null;
};
const uriOf = (key) => {
  const [did, rkey] = key.slice(2).split("/");
  return `at://${did}/app.bsky.feed.post/${rkey}`;
};
const cdn = (u) => (/^https:\/\/(cdn|video)\.bsky\.app\//.test(u || "") ? String(u).slice(0, 300) : null);
const ratio = (a) => (a?.width > 0 && a?.height > 0 ? Math.round((a.height / a.width) * 1000) / 1000 : null);
const host = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "").slice(0, 60);
  } catch {
    return "";
  }
};

async function call(method, qs) {
  S.stats.calls++;
  const r = await fetch(`${API}/${method}?${qs}`, { cache: "no-store", signal: AbortSignal.timeout(12000), headers: { Accept: "application/json", "User-Agent": "CreateCrypto community reader" } });
  if (!r.ok) throw new Error(`${method} ${r.status}`);
  return r.json();
}

/* ---------- reading one post ---------- */
function media(e, p) {
  if (!e) return;
  const t = e.$type || "";
  if (t.startsWith("app.bsky.embed.images")) p.im = (e.images || []).slice(0, 4).map((i) => [cdn(i.thumb), cdn(i.fullsize), clean(i.alt, 300), ratio(i.aspectRatio)]).filter((i) => i[0]);
  else if (t.startsWith("app.bsky.embed.gallery")) p.im = (e.items || []).slice(0, 4).map((i) => [cdn(i.thumbnail || i.thumb), cdn(i.fullsize), clean(i.alt, 300), ratio(i.aspectRatio)]).filter((i) => i[0]);
  else if (t.startsWith("app.bsky.embed.video")) {
    const v = { p: cdn(e.playlist), t: cdn(e.thumbnail), r: ratio(e.aspectRatio), a: clean(e.alt, 300) };
    if (v.p) p.vd = v;
  } else if (t.startsWith("app.bsky.embed.external")) {
    const x = e.external || {};
    if (x.title || x.description) p.ex = { t: clean(x.title, 160), d: clean(x.description, 200), i: cdn(x.thumb), h: host(x.uri) };
  } else if (t.startsWith("app.bsky.embed.recordWithMedia")) {
    media(e.media, p);
    quote(e.record?.record, p);
  } else if (t.startsWith("app.bsky.embed.record")) quote(e.record, p);
}
function quote(r, p) {
  if (!r || !/viewRecord$/.test(r.$type || "") || !r.value?.text) return;
  if ((r.labels || []).length || (r.author?.labels || []).length) return;
  p.qt = { nm: clean(r.author?.displayName || r.author?.handle, 64), by: clean(r.author?.handle, 80), tx: clean(r.value.text, 600) };
}
/** Bluesky's view of a post → what the page shows, or null when it can't be shown */
function readPost(v, feed) {
  const key = keyOf(v?.uri);
  const rec = v?.record;
  if (!key || !rec || rec.$type !== "app.bsky.feed.post") return null;
  if (rec.reply) return null; // a reply needs its conversation
  if ((v.labels || []).length || (v.author?.labels || []).length) return null; // adult, spam, or "not to logged-out visitors"
  const langs = Array.isArray(rec.langs) ? rec.langs.map((l) => String(l).slice(0, 2).toLowerCase()) : [];
  if (langs.length && !langs.some((l) => LANGS.has(l))) return null;
  const seen = Date.parse(v.indexedAt);
  const made = Date.parse(rec.createdAt);
  const at = Number.isFinite(made) && Number.isFinite(seen) && Math.abs(made - seen) < 30 * 60000 ? Math.min(made, seen) : seen;
  if (!Number.isFinite(at) || Date.now() - at > FRESH) return null;
  const p = { key, k: "b", id: key.slice(key.lastIndexOf("/") + 1), did: v.author.did, by: clean(v.author.handle, 80), nm: clean(v.author.displayName, 64) || undefined, tx: clean(rec.text, 3000), lg: langs[0] || undefined, at, lk: v.likeCount || 0, rp: v.repostCount || 0, rc: v.replyCount || 0, qc: v.quoteCount || 0, ck: Date.now(), fd: feed ? [feed] : [] };
  media(v.embed, p);
  // what the post says: its words without the web addresses in them ("…/nfts/ethereum…" isn't a post about Ethereum)
  const own = p.tx.replace(/(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?/gi, " ");
  const words = `${own} ${p.ex?.t || ""} ${p.ex?.d || ""}`;
  const all = `${words} ${p.nm || ""} ${p.by} ${p.qt?.tx || ""} ${p.qt?.nm || ""} ${(p.im || []).map((i) => i[2]).join(" ")} ${p.vd?.a || ""}`;
  // about crypto in its own words, or in a few hashtags (a picture with 15 tags, one of them #crypto, is not)
  const tags = (own.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  const body = own.replace(/#[\p{L}\p{N}_]+/gu, " ");
  if (!(topical(`${body} ${p.ex?.t || ""}`) || (tags <= 4 && topical(own))) || badWords(all)) return null;
  if (!p.tx && !p.im && !p.vd && !p.ex) return null;
  p.cr = isCrypto(words) || undefined;
  p.tp = tpFor(p);
  return p;
}
// its topics; gold & commodities and futures only by the stricter words above
function tpFor(p) {
  const own = String(p.tx || "").replace(/(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?/gi, " ");
  const words = `${own} ${p.ex?.t || ""} ${p.ex?.d || ""}`;
  return (topicsOf(words).replace(/[gf]/g, "") + (COMMOD.test(words) || hiGold(words) ? "g" : "") + (FUT.test(words) || hiFut(words) ? "f" : "")) || undefined;
}
function keep(p) {
  if (S.blocked.has(p.did)) return;
  const had = S.posts.get(p.key);
  if (had) {
    Object.assign(had, { lk: p.lk, rp: p.rp, rc: p.rc, qc: p.qc, ck: p.ck, nm: p.nm, by: p.by });
    if (p.fd[0] && !had.fd.includes(p.fd[0])) had.fd = [...had.fd, p.fd[0]].slice(-4);
  } else {
    S.posts.set(p.key, p);
    S.stats.kept++;
  }
  S.dirty = true;
}

/* ---------- the feeds ---------- */
async function readFeed(id, uri, cursor) {
  const j = await call("app.bsky.feed.getFeed", `feed=${encodeURIComponent(`at://${uri}`)}&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
  let oldest = Date.now();
  for (const it of j.feed || []) {
    S.stats.read++;
    const t = Date.parse(it.post?.indexedAt);
    if (t < oldest) oldest = t;
    if (it.reason) continue; // a repost: the post itself comes in its own right
    const p = readPost(it.post, id);
    if (p) keep(p);
    else S.stats.skipped++;
  }
  return { next: j.cursor && (j.feed || []).length && Date.now() - oldest < FRESH ? j.cursor : null };
}
async function readSome(ease) {
  const jobs = [];
  // the newest page of the next two feeds in turn (each feed about every 50 s)
  for (let k = 0; k < (ease ? 1 : 2); k++) {
  const [id, uri] = FEEDS[S.turn++ % FEEDS.length];
  const f = S.feeds.get(id) || {};
  S.feeds.set(id, f);
  if (Date.now() - (f.front || 0) > 45000) {
    f.front = Date.now();
    jobs.push(
      readFeed(id, uri).then((r) => {
        // back to 48 hours every half hour (not while the server is busy)
        if (!ease && r.next && !f.cur && Date.now() - (f.deep || 0) > 30 * 60000) {
          f.deep = Date.now();
          f.cur = r.next;
          f.pages = 0;
        }
      })
    );
  }
  }
  // one older page of a feed being read back
  if (!ease) {
    const back = FEEDS.find(([i]) => S.feeds.get(i)?.cur);
    if (back) {
      const g = S.feeds.get(back[0]);
      const cur = g.cur;
      g.cur = null;
      jobs.push(readFeed(back[0], back[1], cur).then((r) => (g.cur = r.next && ++g.pages < 30 ? r.next : null)));
    }
  }
  const done = await Promise.allSettled(jobs);
  S.stats.failed += done.filter((d) => d.status === "rejected").length;
}
/** Every kept post asked for again: deleted ones (and writers who left or were taken down) go, figures are refreshed */
async function recheck() {
  const now = Date.now();
  const due = [...S.posts.values()].filter((p) => now - (p.ck || 0) > 10 * 60000).sort((a, b) => a.ck - b.ck).slice(0, 50);
  for (let i = 0; i < due.length; i += 25) {
    const part = due.slice(i, i + 25);
    let j;
    try {
      j = await call("app.bsky.feed.getPosts", part.map((p) => `uris=${encodeURIComponent(uriOf(p.key))}`).join("&"));
    } catch {
      S.stats.failed++;
      continue;
    }
    const got = new Map((j.posts || []).map((v) => [keyOf(v.uri), v]));
    for (const p of part) {
      const v = got.get(p.key);
      if (!v) {
        S.posts.delete(p.key);
        S.stats.deleted++;
      } else if ((v.labels || []).length || (v.author?.labels || []).length) S.posts.delete(p.key);
      else Object.assign(p, { lk: v.likeCount || 0, rp: v.repostCount || 0, rc: v.replyCount || 0, qc: v.quoteCount || 0, ck: now, nm: clean(v.author?.displayName, 64) || undefined, by: clean(v.author?.handle, 80) || p.by });
      S.dirty = true;
    }
  }
}

/* ---------- the lists ---------- */
// one writer's same words (prices and dates aside) count once: bots that post "X is trading at $1.23" every hour
const twinKey = (p) => {
  const t = `${p.tx} ${p.ex?.t || ""}`.toLowerCase().replace(/https?:\S+/g, "").replace(/[\d.,:%$₹+-]+/g, "#").replace(/\s+/g, " ").trim().slice(0, 120);
  return t.length >= 16 ? `${p.did}|${t}` : "";
};
// India's posts count a little more (most visitors are in India)
const heat = (p, now) => (Math.pow(1 + p.lk + 2 * p.rp + p.rc + p.qc, 0.85) * (p.tp?.includes("i") ? 1.5 : 1)) / Math.pow(1 + (now - p.at) / (4 * HOUR), 1.25) + (p.im || p.vd ? 0.15 : 0);
function build() {
  const now = Date.now();
  for (const [k, p] of S.posts) if (now - p.at > FRESH) S.posts.delete(k);
  const twin = new Map();
  for (const p of S.posts.values()) {
    if (p.hid || S.blocked.has(p.did)) continue;
    const k = twinKey(p);
    const had = k && twin.get(k);
    if (!k) twin.set(p.key, p);
    else if (!had || p.lk + p.rp > had.lk + had.rp) twin.set(k, p);
  }
  const shown = [...twin.values()];
  const cap = (l) => {
    const n = new Map();
    return l.filter((p) => {
      const c = (n.get(p.did) || 0) + 1;
      n.set(p.did, c);
      return c <= WRITER;
    });
  };
  const by = (f) => cap([...shown].sort((a, b) => f(b) - f(a) || b.at - a.at));
  const hot = by((p) => heat(p, now));
  const newest = by((p) => p.at);
  S.lists = {
    hot,
    new: newest,
    top: by((p) => p.lk + 2 * p.rp + p.qc),
    talk: by((p) => (p.rc + p.qc * 2) / Math.pow(1 + (now - p.at) / (8 * HOUR), 1)),
    day: newest.filter((p) => now - p.at < 24 * HOUR).length,
    writers: new Set(newest.map((p) => p.did)).size,
    topics: hot.reduce((o, p) => ([...(p.tp || "")].forEach((t) => (o[t] = (o[t] || 0) + 1)), o), {}),
  };
  S.builtAt = now;
}
const view = (p) => ({ key: p.key, k: "b", id: p.id, by: p.by, nm: p.nm, tx: p.tx, lg: p.lg, at: p.at, f: p.at, l: p.at, n: 0, lk: p.lk, rp: p.rp, rc: p.rc, im: p.im, vd: p.vd, ex: p.ex, qt: p.qt, med: p.im || p.vd ? 1 : undefined });

export function bskyFeed({ sort = "hot", cat = "", q = "", from = 0, n = 24 } = {}) {
  load();
  if (!S.lists || Date.now() - S.builtAt > 30000) build();
  let list = S.lists[["hot", "new", "top", "talk"].includes(sort) ? sort : "hot"] || [];
  if (cat === "memes") list = list.filter((p) => p.tp?.includes("m"));
  else if (cat === "gold") list = list.filter((p) => p.tp?.includes("g"));
  else if (cat === "futures") list = list.filter((p) => p.tp?.includes("f"));
  else if (cat === "media") list = list.filter((p) => p.im || p.vd);
  else if (/^t:[a-z]$/.test(cat)) list = list.filter((p) => p.tp?.includes(cat[2]));
  const s = q.trim().toLowerCase().replace(/^[@]/, "");
  if (s) list = list.filter((p) => p.tx.toLowerCase().includes(s) || p.by.toLowerCase().includes(s) || (p.nm || "").toLowerCase().includes(s) || (p.ex?.t || "").toLowerCase().includes(s));
  return { at: S.builtAt, all: list.length, posts: list.slice(from, from + n).map(view), more: from + n < list.length };
}
export function bskySums() {
  load();
  if (!S.lists || Date.now() - S.builtAt > 30000) build();
  return { posts: S.lists.new.length, day: S.lists.day, writers: S.lists.writers, topics: S.lists.topics };
}

/* ---------- visitors ---------- */
const who = (ip) => createHash("sha256").update(`bsky|${ip}`).digest("hex").slice(0, 16);
function often(ip, max) {
  const k = who(ip);
  const l = (S.asks.get(k) || []).filter((t) => Date.now() - t < HOUR);
  l.push(Date.now());
  S.asks.set(k, l);
  if (S.asks.size > 5000) S.asks.delete(S.asks.keys().next().value);
  return l.length > max;
}
/** Three visitors report a post: it is hidden; two of a writer's posts hidden: the writer is (Bluesky's guidelines) */
export function bskyReport(key, ip) {
  load();
  const p = S.posts.get(String(key || ""));
  if (!p || often(ip, 20)) return { ok: true };
  const l = S.reports.get(p.key) || new Set();
  l.add(who(ip));
  S.reports.set(p.key, l);
  S.stats.reported++;
  S.hides = S.hides.filter((t) => Date.now() - t < HOUR);
  if (!p.hid && l.size >= 3 && S.hides.length < 40) {
    S.hides.push(Date.now());
    p.hid = 1;
    S.stats.hidden++;
    const mine = [...S.posts.values()].filter((x) => x.did === p.did && x.hid).length;
    if (mine >= 2) S.blocked.add(p.did);
    S.dirty = true;
    S.builtAt = 0;
  }
  return { ok: true };
}

/* ---------- keeping ---------- */
function load() {
  if (S.loaded) return;
  S.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const p of j.posts || []) {
      if (Date.now() - p.at >= FRESH) continue;
      p.tp = tpFor(p); // topics again with today's words (Hindi, the wider India list)
      S.posts.set(p.key, p);
    }
    for (const d of j.blocked || []) S.blocked.add(d);
  } catch {}
}
function prune(max = MAX) {
  if (S.posts.size <= max) return;
  const now = Date.now();
  const l = [...S.posts.values()].sort((a, b) => heat(a, now) - heat(b, now));
  for (const p of l.slice(0, S.posts.size - max)) S.posts.delete(p.key);
}
function save() {
  if (!S.dirty || Date.now() - S.savedAt < 4 * 60000) return;
  S.savedAt = Date.now();
  S.dirty = false;
  fs.promises.writeFile(FILE, JSON.stringify({ ts: Date.now(), posts: [...S.posts.values()], blocked: [...S.blocked] })).catch(() => {});
}

/* ---------- the robot ---------- */
async function turn() {
  if (S.busy) return;
  S.busy = true;
  try {
    load();
    const ease = easeLevel();
    if (ease < 2 || S.stats.turns % 3 === 0) await readSome(ease);
    if (Date.now() - S.checkAt > (ease ? 20000 : 6000)) {
      S.checkAt = Date.now();
      await recheck();
    }
    if (Date.now() - S.builtAt > 10000) build();
    if (S.stats.turns++ % 60 === 30) prune();
    save();
    beat("bluesky");
  } catch (e) {
    beat("bluesky", e);
  } finally {
    S.busy = false;
  }
}
function start(again) {
  if (S.on && !again) return;
  S.on = true;
  clearInterval(S.timer);
  S.busy = false;
  onMemoryShort("bluesky", () => (prune(2000), (S.lists = null)));
  S.timer = setInterval(turn, 5000);
  S.timer.unref?.();
}
export function startBlueskyBot() {
  registerRobot({ id: "bluesky", name: "Bluesky robot", job: "Reads Bluesky's public crypto feeds and keeps the posts of the last 48 hours about crypto, futures, gold and commodities", everyMs: 10000, restart: () => start(true) });
  start(false);
}
export function bskyStatus() {
  return { running: Boolean(S.on), kept: S.posts.size, shown: S.lists?.new.length || 0, day: S.lists?.day || 0, writers: S.lists?.writers || 0, blockedWriters: S.blocked.size, hiddenByReports: [...S.posts.values()].filter((p) => p.hid).length, feeds: FEEDS.length, ...S.stats };
}
