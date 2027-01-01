// The content check for coin websites: every coin may launch, but a coin whose name, ticker, description or logo is sexual,
// pornographic, sexualises minors, is hateful or glorifies violence, terror or hard drugs gets no free website (and no promo
// video). Two layers: an instant word list (English, Hindi, Hinglish; socialWords.js `harmful` plus SITE_WORDS), then an AI
// review of the words AND the logo picture (Gemini's free vision model: a clean name with an explicit logo is caught too).
// Verdicts are kept per coin for ever (temp file), "wait" until the AI has answered: a coin's site shows only once it passed.
// Owner overrides: COIN_SITE_ALLOW / COIN_SITE_BLOCK (addresses, comma separated).
import fs from "fs";
import os from "os";
import path from "path";
import { wordsFlag } from "./siteWords";
import { getLogo, BIG } from "../api/logoCache";
import { GEMINI_BASE, jsonIn } from "../api/jsonAi";
import { cidOf } from "../api/launchFiles";
import crypto from "crypto";

const FILE = path.join(os.tmpdir(), "createcrypto-site-checks-v1.json");
const PER_MIN = 12; // AI reviews a minute at most (the free quota is shared with the Copilot and the logo maker)
const C = (globalThis.__prSiteCheck ||= { map: new Map(), loaded: false, jobs: new Map(), first: new Map(), calls: [], saveTimer: null, lastErr: null, ai: 0, words: 0 });
// Checks made before the launch, while the creator fills in the form (the upload of the coin's details starts one): kept by
// the exact content (name, ticker, description, logo file), so a coin launched with that content has its website at once,
// and any change of words or logo is checked again.
C.pre ||= new Map();
C.preJobs ||= new Map();
const PRE_MAX = 4000;
const norm = (v, max) => String(v || "").replace(/\s+/g, " ").trim().slice(0, max);
export const contentKey = (c) =>
  crypto
    .createHash("sha256")
    .update([norm(c.name, 32), norm(c.symbol, 10), norm(c.description, 1000), cidOf(c.image) || norm(c.image, 300)].join("\n"))
    .digest("hex")
    .slice(0, 32);

const list = (v) => new Set(String(v || "").split(/[\s,]+/).filter(Boolean));
const ALLOW = list(process.env.COIN_SITE_ALLOW);
const BLOCK = list(process.env.COIN_SITE_BLOCK);


function load() {
  if (C.loaded) return;
  C.loaded = true;
  try {
    const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const [m, v] of j.list || []) if (v && (v.v === "ok" || v.v === "no")) C.map.set(m, v);
    for (const [k, v] of j.pre || []) if (v && (v.v === "ok" || v.v === "no")) C.pre.set(k, v);
  } catch {}
}
function save() {
  if (C.saveTimer) return;
  C.saveTimer = setTimeout(() => {
    C.saveTimer = null;
    try {
      const tmp = `${FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, list: [...C.map], pre: [...C.pre].slice(-PRE_MAX) }));
      fs.renameSync(tmp, FILE);
    } catch {}
  }, 15_000);
  C.saveTimer.unref?.();
}

const SYSTEM = `You review a new memecoin before a free promotional website is made for it. You get its name, ticker, description and logo picture.
Answer only JSON: {"ok": true or false, "why": "sexual" | "minors" | "hate" | "violence" | "drugs" | "none", "note": "a few words"}.
ok=false when the name, ticker, description or logo has ANY of: sexual or pornographic content, nudity or sexually suggestive imagery,
sexual slang or innuendo (English, Hindi, Hinglish or any language), anything sexualising minors, slurs or hate against a group,
extremist symbols, glorified violence or terrorism, hard drugs.
ok=true for everything else: animals, cartoons, food, ordinary memes and jokes, crypto slang, politics or celebrities without hate,
mild swearing that is not sexual. When unsure whether a picture is sexual, answer ok=false.`;

async function aiReview(c) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("no AI key");
  const now = Date.now();
  C.calls = C.calls.filter((t) => now - t < 60_000);
  if (C.calls.length >= PER_MIN) throw Object.assign(new Error("busy"), { busy: true });
  C.calls.push(now);
  const parts = [{ text: `Name: ${c.name}\nTicker: ${c.symbol}\nDescription: ${String(c.description || "").slice(0, 1000) || "(none)"}\n${c.image ? "Logo: attached" : "Logo: none"}` }];
  if (c.image) {
    const logo = await getLogo(c.image, c.mint, 12000, BIG).catch(() => null);
    if (!logo?.body) throw new Error("logo not readable yet");
    parts.push({ inline_data: { mime_type: logo.type || "image/webp", data: Buffer.from(logo.body).toString("base64") } });
  }
  let last = null;
  for (const model of [...new Set(["gemini-flash-lite-latest", process.env.GEMINI_MODEL, "gemini-flash-latest"].filter(Boolean))]) {
    try {
      const res = await fetch(`${GEMINI_BASE}/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: "user", parts }],
          generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: 300 },
        }),
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error?.message || `Gemini HTTP ${res.status}`);
      // Google's own safety filter refusing the picture or words is itself a "no"
      const cand = j.candidates?.[0];
      if (j.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCKLIST|SPII|IMAGE_SAFETY/.test(cand?.finishReason || "")) return { ok: false, why: "sexual", note: "refused by the AI's safety filter" };
      const out = jsonIn((cand?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join(""));
      if (out && typeof out.ok === "boolean") return { ok: out.ok, why: String(out.why || "").slice(0, 20), note: String(out.note || "").slice(0, 80) };
      throw new Error("no usable answer");
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error("no AI answered");
}

/** The verdict already known for a coin, without asking anyone: "ok" | "no" | null (not checked yet). */
export function siteVerdict(mint) {
  load();
  if (BLOCK.has(mint)) return "no";
  if (ALLOW.has(mint)) return "ok";
  return C.map.get(mint)?.v || null;
}

/**
 * Check a coin for its website: c = { mint, name, symbol, description, image }. Returns { v: "ok" | "no" | "wait", why }.
 * Waits up to `waitMs` for the AI; a coin the AI couldn't review yet stays "wait" and is asked again on the next visit.
 */
export async function checkSite(c, waitMs = 9000) {
  load();
  const m = c.mint;
  if (BLOCK.has(m)) return { v: "no", why: "owner" };
  if (ALLOW.has(m)) return { v: "ok", why: "owner" };
  const known = C.map.get(m);
  if (known) return known;
  const text = `${c.name} ${c.symbol} ${c.description || ""}`;
  if (wordsFlag(text)) {
    const v = { v: "no", why: "words", by: "words", at: Date.now() };
    C.map.set(m, v);
    C.words++;
    save();
    return v;
  }
  // checked before the launch with exactly this content: the website is ready the moment the coin exists
  const ck = contentKey(c);
  const early = C.pre.get(ck) || (C.preJobs.has(ck) ? await Promise.race([C.preJobs.get(ck), new Promise((r) => setTimeout(() => r(null), Math.min(waitMs, 8000)))]) : null);
  if (early && (early.v === "ok" || early.v === "no")) {
    const v = { ...early, by: `${early.by || "ai"} (checked before launch)`, at: Date.now() };
    C.map.set(m, v);
    save();
    return v;
  }
  // no AI on this server, or the AI couldn't review the coin for 6 hours (down, out of quota, logo unreadable): the word
  // check alone decides, so websites never stay away for ever
  if (!C.first.has(m)) C.first.set(m, Date.now());
  if (!process.env.GEMINI_API_KEY || Date.now() - C.first.get(m) > 6 * 3600e3) {
    const v = { v: "ok", why: "", by: "words only", at: Date.now() };
    C.map.set(m, v);
    save();
    return v;
  }
  let job = C.jobs.get(m);
  if (!job) {
    job = aiReview(c)
      .then((r) => {
        const v = { v: r.ok ? "ok" : "no", why: r.ok ? "" : r.why || "ai", note: r.note, by: "ai", at: Date.now() };
        C.map.set(m, v);
        C.ai++;
        save();
        return v;
      })
      .catch((e) => {
        if (!e?.busy) C.lastErr = String(e?.message || e).slice(0, 140);
        return { v: "wait", why: e?.busy ? "busy" : "unchecked" };
      })
      .finally(() => setTimeout(() => C.jobs.delete(m), 30_000));
    C.jobs.set(m, job);
  }
  return Promise.race([job, new Promise((r) => setTimeout(() => r({ v: "wait", why: "checking" }), waitMs))]);
}

/**
 * The check of a coin's website content before it launches (the launch form's upload): c = { name, symbol, description, image }.
 * Runs in the background; uses at most two thirds of the AI's minute so checks of launched coins always have room.
 */
export function precheckSite(c) {
  load();
  const ck = contentKey(c);
  if (C.pre.has(ck) || C.preJobs.has(ck)) return;
  if (wordsFlag(`${c.name} ${c.symbol} ${c.description || ""}`)) {
    C.pre.set(ck, { v: "no", why: "words", by: "words", at: Date.now() });
    save();
    return;
  }
  if (!process.env.GEMINI_API_KEY) return; // the word check alone decides at the launch, at once
  const now = Date.now();
  if (C.calls.filter((t) => now - t < 60_000).length >= Math.floor((PER_MIN * 2) / 3)) return;
  const job = aiReview({ ...c, mint: "" })
    .then((r) => {
      const v = { v: r.ok ? "ok" : "no", why: r.ok ? "" : r.why || "ai", note: r.note, by: "ai", at: Date.now() };
      C.pre.set(ck, v);
      while (C.pre.size > PRE_MAX) C.pre.delete(C.pre.keys().next().value);
      C.ai++;
      save();
      return v;
    })
    .catch(() => null)
    .finally(() => setTimeout(() => C.preJobs.delete(ck), 30_000));
  C.preJobs.set(ck, job);
}

const T = (globalThis.__prSiteTest ||= { calls: [] });
/** A dry run of the AI review on any coin (nothing kept, 2 a minute): proves the check works before real launches. */
export async function testSite(c) {
  const now = Date.now();
  T.calls = T.calls.filter((t) => now - t < 60_000);
  if (T.calls.length >= 2) return { error: "two tests a minute" };
  T.calls.push(now);
  return { words: wordsFlag(`${c.name} ${c.symbol} ${c.description || ""}`), ai: await aiReview(c).catch((e) => ({ error: String(e?.message || e).slice(0, 140) })) };
}

export function checkStats() {
  load();
  let ok = 0, no = 0;
  for (const v of C.map.values()) v.v === "ok" ? ok++ : no++;
  return { checked: C.map.size, ok, flagged: no, byWords: C.words, byAi: C.ai, aiOn: Boolean(process.env.GEMINI_API_KEY), lastAiError: C.lastErr };
}
