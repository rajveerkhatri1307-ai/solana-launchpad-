// The AI logo designer: turns a visitor's words into logo recipes (logo/vocab.js) with the text AI the site already has,
// Gemini first (its small model has the biggest free quota), then Groq. The answer is data, never code: only
// names, numbers and plain shapes pass cleanRecipe, and the visitor's own browser does the drawing.
//
// Claude is a paid API, so it designs logos only when the owner sets LOGO_CLAUDE=1.
//
// Real AI pictures are optional and off until the owner sets one of these on Hostinger (nothing else switches them on):
//   CF_ACCOUNT_ID + CF_AI_TOKEN  Cloudflare Workers AI (free 10,000 "neurons" a day, about 200 pictures; stops at the limit)
//   GEMINI_IMAGE_MODEL           a Gemini picture model on the existing GEMINI_API_KEY (Google bills these)
import Anthropic from "@anthropic-ai/sdk";
import INDEX from "../logo/artIndex.json";
import { artSet, findArt, OWN_NAMES, readWish } from "../logo/drafts";
import { BACKS, cleanRecipe, FONTS, FRAMES, FX, STYLES, TEXT_AT, WEAR } from "../logo/vocab";

const S = (globalThis.__prLogoAi ||= { ips: new Map(), day: "", asks: 0, pics: 0, picIps: new Map(), dead: new Set(), busy: new Map(), done: 0, failed: 0, last: null, lastErr: null });
const DAILY = Number(process.env.LOGO_AI_DAILY_LIMIT || 700);
const PER_HOUR = 30;
const DAILY_PICS = Number(process.env.LOGO_PICTURE_DAILY_LIMIT || 150);
const PICS_PER_HOUR = 8;

const today = () => new Date().toISOString().slice(0, 10);
const roll = () => {
  if (S.day === today()) return;
  Object.assign(S, { day: today(), asks: 0, pics: 0 });
  S.ips.clear();
  S.picIps.clear();
};
function count(map, ip, max) {
  const now = Date.now();
  const hits = (map.get(ip) || []).filter((t) => now - t < 3600e3);
  if (hits.length >= max) return false;
  hits.push(now);
  map.set(ip, hits);
  if (map.size > 5000) map.clear();
  return true;
}
/** null when this visitor may ask, else the sentence to show. */
export function mayAsk(ip) {
  roll();
  if (S.asks >= DAILY) return "The AI designer is resting until tomorrow. The instant designs keep working.";
  if (!count(S.ips, ip, PER_HOUR)) return "That's a lot of designs. The AI designer needs a short break; the instant designs keep working.";
  S.asks++;
  return null;
}
const claudeOn = () => Boolean(process.env.ANTHROPIC_API_KEY && process.env.LOGO_CLAUDE === "1");
export const hasTextAi = () => Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY || claudeOn());
export const pictureAi = () => (process.env.CF_ACCOUNT_ID && process.env.CF_AI_TOKEN ? "cloudflare" : process.env.GEMINI_IMAGE_MODEL && process.env.GEMINI_API_KEY ? "gemini" : null);

// ---------- the brief ----------
const NAMES = [...artSet(INDEX)];
const CORE = "dog-face cat-face lion tiger-face bear panda fox wolf monkey-face gorilla frog rabbit-face cow-face pig-face ox horse-face unicorn dragon-face elephant penguin owl eagle duck rooster chicken shark whale octopus crab snake turtle t-rex crocodile bat koala hamster mouse-face raccoon sloth goat camel parrot peacock honeybee butterfly spider robot alien alien-monster ghost skull clown-face ogre goblin jack-o-lantern teddy-bear moai snowman ninja man-astronaut man-superhero princess santa-claus grinning-face smiling-face-with-sunglasses money-mouth-face rocket flying-saucer racing-car auto-rickshaw motorcycle airplane ship coin rupee-coin money-bag gem-stone crown trophy fire high-voltage glowing-star star red-heart sun-with-face crescent-moon full-moon ringed-planet rainbow snowflake pizza hamburger banana mango watermelon doughnut taco popcorn beer-mug kulhad-chai samosa laddu jalebi vada-pav pani-puri chappal hot-pepper birthday-cake lotus rose sunflower cactus mushroom four-leaf-clover cricket-game soccer-ball basketball video-game guitar drum microphone kite diya-lamp firecracker bomb crossed-swords shield old-key magic-wand crystal-ball laptop mobile-phone light-bulb brain eye flexed-biceps clapping-hands raised-fist".split(" ").filter((n) => artSet(INDEX).has(n));

const RULES = `You are the logo designer of CreateCrypto, a site where people launch meme coins. A visitor describes the logo they want, in English, Hindi or Hinglish. You answer with logo recipes as JSON; a drawing engine turns them into polished 3D-look logos. The logo is a circle seen at 24 to 200 px: one bold character, strong contrast, few parts.

Answer ONLY with JSON:
{"say":"one short friendly sentence in the visitor's own language and script, saying what you made (no markdown, no emoji)","logos":[RECIPE, ...]}

RECIPE = {"back":BACKGROUND,"colors":["#main","#deep","#accent"],"style":STYLE,"items":[ITEM,...],"wear":[...],"fx":[...],"frame":FRAME,"text":{"t":"SHORT","at":PLACE,"font":FONT}}
BACKGROUND: ${BACKS.join(", ")}
STYLE: ${STYLES.join(", ")} ("3d" is the full-colour look; sticker = white outline; gold/silver/emerald/ruby/ice turn the character into that material)
wear (on the main character only; add a colour as "cap#ff0000"; at most 1 on the eyes, 1 on the head, 1 round the neck): ${WEAR.join(", ")}
fx (0 to 2, things in the air): ${FX.join(", ")}
FRAME: ${FRAMES.join(", ")}
text.at: ${TEXT_AT.join(", ")} ("arc" = curved along the bottom, "rim" = round the whole edge with "top":"COIN NAME", "ribbon" = on a banner); text.t at most 10 letters, usually the ticker; FONT: ${FONTS.join(", ")} (guy = chunky cartoon)
colors: background colours, or [] for the background's own. They must stand far apart from the character's colour.

ITEM is one of:
 {"art":"picture-name","x":50,"y":50,"s":72,"rot":0,"flip":false,"behind":false,"paint":"#hex"}  a picture from the list. x,y = its middle (0-100), s = its size in % (main character 60-78; a thing it holds 28-38 at x 72, y 70; a vehicle or thing behind 45-75 with "behind":true). "paint" recolours it.
 {"letters":"KB","x":50,"y":50,"s":70,"paint":"#hex"}  1 to 4 big letters as the logo itself.
 {"draw":[SHAPE,...],"eyes":[leftX,rightX,y],"top":[x,y,width],"x":50,"y":50,"s":74}  your OWN drawing, when no picture fits the wish (a character or thing the list doesn't have). It is a 100 x 100 sheet. SHAPE = {"d":"SVG path with absolute commands","fill":"#hex"} or {"cx":50,"cy":50,"rx":20,"ry":24,"fill":"#hex"} or {"x":10,"y":10,"width":30,"height":20,"round":6,"fill":"#hex"}; a line: "fill":"none","stroke":"#hex","w":3. Draw 12 to 36 big, smooth, rounded shapes from back to front: limbs and tail, body, belly, head, ears, a darker shade and a lighter highlight of each main colour, face, then white eyes with dark pupils and a small white glint, mouth. Symmetrical front view, cute and chunky, filling the sheet. "eyes" and "top" say where glasses and hats go.

RULES
- Follow the wish exactly: every animal, thing, colour, mood and word they ask for must be there, in every one of the 4 logos. Then add one witty idea of your own.
- A character with a vehicle or a seat: the vehicle behind and low (y 66, s 70, "behind":true), the character in front of it and higher (x 50, y 40, s 50). Faces (lion, tiger-face, monkey-face, dog-face) read better than whole bodies at 24 px.
- New wish: 4 logos that differ clearly in background, style, colours and layout (at least one without text, at least one with the ticker). If the wish is not in the picture list, use "draw" in 2 or more of them.
- When CURRENT is given and the visitor asks for a change to it: return exactly 1 logo, a full copy of CURRENT with only that change made.
- Never use: real people (politicians, actors, sports stars, founders), gods or religious symbols, national flags or the Ashoka Chakra, brand or company logos, characters from films, cartoons or games. Such a coin gets taken down. Say so in one friendly sentence and design an original character with the same energy instead (for example a lion in a suit).
- Nothing sexual, hateful, or making fun of a group of people. No drugs, no guns.
- Never promise profits in "say" or in the text.`;

function namesFor(ask, coin, all) {
  if (all) return NAMES;
  const near = findArt(`${ask} ${coin.name || ""} ${coin.description || ""}`, INDEX, 12).map((a) => a.n);
  const words = `${ask} ${coin.name || ""}`.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
  const tagged = NAMES.filter((n) => words.some((w) => n.includes(w) || String(INDEX[n]?.[8] || "").includes(w))).slice(0, 50);
  return [...new Set([...near, ...tagged, ...CORE])];
}
function brief({ ask, coin, current, history }, all) {
  return [
    `PICTURES you may use as "art": ${namesFor(ask, coin, all).join(" ")}`,
    `COIN: name ${JSON.stringify(coin.name || "(not chosen yet)")}, ticker ${JSON.stringify(coin.symbol || "(not chosen yet)")}${coin.description ? `, about: ${JSON.stringify(coin.description)}` : ""}`,
    history.length ? `EARLIER WISHES: ${history.map((h) => JSON.stringify(h)).join(" | ")}` : "",
    current ? `CURRENT (the logo on the visitor's screen): ${JSON.stringify(current)}` : "",
    `WISH: ${JSON.stringify(ask || "Surprise me with logos that fit the coin's name")}`,
  ].filter(Boolean).join("\n\n");
}

// ---------- the text AIs ----------
const fail = (status, message) => Object.assign(new Error(message), { status });
const GEMINI_BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
const GROQ_BASE = process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1";

async function gemini(model, prompt, ms) {
  let thinking = { thinkingLevel: "low" };
  for (;;) {
    const res = await fetch(`${GEMINI_BASE}/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: RULES }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 1, maxOutputTokens: 9000, ...(thinking ? { thinkingConfig: thinking } : {}) },
      }),
      signal: AbortSignal.timeout(ms),
      cache: "no-store",
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok) return (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
    const msg = j?.error?.message || `Gemini HTTP ${res.status}`;
    if (res.status === 400 && thinking && /thinking|invalid argument/i.test(msg)) {
      thinking = null;
      continue;
    }
    throw fail(res.status, msg);
  }
}
async function groq(model, prompt, ms) {
  const res = await fetch(`${GROQ_BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: RULES }, { role: "user", content: prompt }],
      response_format: { type: "json_object" },
      max_tokens: 3600,
      temperature: 0.9,
      ...(/gpt-oss/.test(model) ? { reasoning_effort: "low" } : {}),
    }),
    signal: AbortSignal.timeout(ms),
    cache: "no-store",
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(res.status, j?.error?.message || `Groq HTTP ${res.status}`);
  return j.choices?.[0]?.message?.content || "";
}
async function claude(prompt, ms) {
  const client = new Anthropic({ timeout: ms, maxRetries: 0 });
  const msg = await client.messages.create({ model: process.env.COPILOT_MODEL || "claude-opus-5-5", max_tokens: 6000, system: RULES, messages: [{ role: "user", content: prompt }] });
  return msg.content.filter((c) => c.type === "text").map((c) => c.text).join("");
}

function ways() {
  const list = [];
  if (process.env.GEMINI_API_KEY) for (const m of [...new Set(["gemini-flash-lite-latest", "gemini-3.5-flash-lite", process.env.GEMINI_MODEL, "gemini-flash-latest"].filter(Boolean))]) list.push({ id: m, by: "Gemini", all: true, run: (p, ms) => gemini(m, p, ms) });
  // not the Copilot's favourite model first: its free daily tokens are for the chat
  if (process.env.GROQ_API_KEY) for (const m of [...new Set(["openai/gpt-oss-20b", "llama-3.3-70b-versatile", process.env.GROQ_MODEL].filter(Boolean))]) list.push({ id: m, by: "Groq", all: false, run: (p, ms) => groq(m, p, ms) });
  if (claudeOn()) list.push({ id: "claude", by: "Claude", all: true, run: claude });
  const ok = list.filter((w) => !S.dead.has(w.id));
  return [...ok.filter((w) => !(S.busy.get(w.id) > Date.now())), ...ok.filter((w) => S.busy.get(w.id) > Date.now())];
}

/** The first JSON object in a text (some models wrap it in words or a code fence). */
function jsonIn(text) {
  const t = String(text || "");
  const from = t.indexOf("{");
  if (from < 0) return null;
  for (let to = t.lastIndexOf("}"); to > from; to = t.lastIndexOf("}", to - 1)) {
    try {
      return JSON.parse(t.slice(from, to + 1));
    } catch {
      if (t.length - to > 400) break;
    }
  }
  return null;
}
/** A cut-off answer still holds finished logos: take every complete {"back"…} object. */
function salvage(text) {
  const out = [];
  const t = String(text || "");
  for (let i = t.indexOf('{"back"'); i >= 0 && out.length < 4; i = t.indexOf('{"back"', i + 1)) {
    let depth = 0;
    let quoted = false;
    for (let k = i; k < t.length; k++) {
      const ch = t[k];
      if (quoted) {
        if (ch === "\\") k++;
        else if (ch === '"') quoted = false;
      } else if (ch === '"') quoted = true;
      else if (ch === "{") depth++;
      else if (ch === "}" && --depth === 0) {
        try {
          out.push(JSON.parse(t.slice(i, k + 1)));
        } catch {}
        break;
      }
    }
  }
  return out;
}
const sayOf = (v) => String(v || "").replace(/[<>*_`#\[\]]/g, "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim().slice(0, 260);

/** Asks the AIs in turn until one gives at least one drawable logo. */
export async function designLogos(req) {
  const start = Date.now();
  const set = artSet(INDEX);
  let lastErr = null;
  for (const w of ways()) {
    const left = 45000 - (Date.now() - start);
    if (left < 4000) break;
    try {
      const text = await w.run(brief(req, w.all), Math.min(26000, left));
      const j = jsonIn(text);
      const raw = Array.isArray(j?.logos) ? j.logos : j?.back ? [j] : salvage(text);
      const logos = raw.slice(0, 4).map((r, i) => cleanRecipe({ seed: 1 + Math.floor(Math.random() * 9000) + i, ...r, name: req.coin.name || "" }, set)).filter(Boolean);
      if (!logos.length) throw fail(502, "no usable logo in the answer");
      // a design that forgot the character asked for goes, as long as two good ones stay
      const lead = req.current ? null : readWish(req.ask, INDEX).named[0]?.n?.split("-")[0];
      if (lead) {
        const kept = logos.filter((l) => l.items.some((x) => x.draw || x.letters || x.art?.split("-")[0] === lead));
        if (kept.length >= 2 && kept.length < logos.length) logos.splice(0, logos.length, ...kept);
      }
      S.done++;
      S.last = { at: Date.now(), by: w.by, ms: Date.now() - start, logos: logos.length, drawn: logos.filter((l) => l.items.some((x) => x.draw)).length };
      return { say: sayOf(j?.say), logos, by: w.by, ms: Date.now() - start };
    } catch (e) {
      lastErr = e;
      if (e?.status === 404) S.dead.add(w.id);
      if (e?.status === 429 || e?.status === 503 || e?.name === "TimeoutError") S.busy.set(w.id, Date.now() + 90000);
      S.lastErr = { at: Date.now(), model: w.id, why: String(e?.message || e).replace(/key[=:]\S+/gi, "").slice(0, 140) };
    }
  }
  S.failed++;
  throw lastErr || fail(503, "no AI answered");
}

// ---------- real pictures (only when the owner switched them on) ----------
export function mayPaint(ip) {
  roll();
  if (S.pics >= DAILY_PICS) return "Today's free AI pictures are used up. They come back tomorrow; the designer keeps working.";
  if (!count(S.picIps, ip, PICS_PER_HOUR)) return "You've made a lot of AI pictures this hour. Please try again a little later.";
  S.pics++;
  return null;
}
/** One square picture for a wish, as a data link. */
export async function paintPicture({ ask, coin }) {
  const wish = readWish(ask, INDEX);
  if (wish.real) throw fail(400, "I don't draw real people, gods, brands or characters from films and games: such a coin gets taken down. Describe an original character instead.");
  const prompt = `Meme coin logo mascot: ${ask || coin.name || "a friendly rocket"}. One single original character in the centre, facing the viewer, chunky cute 3D cartoon render, thick clean shapes, glossy soft light, vivid colours, simple round colourful background, high contrast, readable at small size. No text, no letters, no watermark, no real person, no brand.`.slice(0, 1500);
  const seed = 1 + Math.floor(Math.random() * 1e6);
  if (pictureAi() === "cloudflare") {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/ai/run/${process.env.CF_AI_MODEL || "@cf/black-forest-labs/flux-1-schnell"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.CF_AI_TOKEN}` },
      body: JSON.stringify({ prompt, steps: 6, seed }),
      signal: AbortSignal.timeout(45000),
      cache: "no-store",
    });
    const j = await res.json().catch(() => ({}));
    const b64 = j?.result?.image;
    if (!res.ok || !b64) throw fail(res.status || 502, res.status === 429 ? "Today's free AI pictures are used up. They come back tomorrow." : "The picture AI didn't answer. Please try again.");
    return `data:image/jpeg;base64,${b64}`;
  }
  const res = await fetch(`${GEMINI_BASE}/v1beta/models/${process.env.GEMINI_IMAGE_MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["TEXT", "IMAGE"] } }),
    signal: AbortSignal.timeout(60000),
    cache: "no-store",
  });
  const j = await res.json().catch(() => ({}));
  const pic = (j.candidates?.[0]?.content?.parts || []).map((p) => p.inlineData).find((d) => d?.data);
  if (!res.ok || !pic) throw fail(res.status || 502, "The picture AI didn't answer. Please try again.");
  return `data:${pic.mimeType || "image/png"};base64,${pic.data}`;
}

export const logoAiStatus = () => {
  roll();
  return { text: hasTextAi(), pictures: pictureAi(), today: { asks: S.asks, of: DAILY, pictures: S.pics, picturesOf: DAILY_PICS }, done: S.done, failed: S.failed, last: S.last, lastError: S.lastErr, library: NAMES.length, own: OWN_NAMES.size };
};
