// Asks the site's text AIs for an answer in JSON (the logo designer, Chart Lab's editor): Gemini's small models first,
// they have the biggest free quota, then Groq. Claude is a paid API, so it only takes part when the caller allows it.
// The answer is data: every caller checks each part of it before using it.
import Anthropic from "@anthropic-ai/sdk";

const S = (globalThis.__prJsonAi ||= { dead: new Set(), busy: new Map() });
export const GEMINI_BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
const GROQ_BASE = process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1";
export const fail = (status, message) => Object.assign(new Error(message), { status });
export const hasJsonAi = (claudeOn = false) => Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY || (claudeOn && process.env.ANTHROPIC_API_KEY));

async function gemini(model, o, prompt, ms) {
  let thinking = { thinkingLevel: "low" };
  for (;;) {
    const res = await fetch(`${GEMINI_BASE}/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: o.system }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: o.temperature ?? 1, maxOutputTokens: o.maxTokens || 9000, ...(thinking ? { thinkingConfig: thinking } : {}) },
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
async function groq(model, o, prompt, ms) {
  const res = await fetch(`${GROQ_BASE}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: o.system }, { role: "user", content: prompt }],
      response_format: { type: "json_object" },
      max_tokens: o.groqTokens || 3600,
      temperature: Math.min(0.9, o.temperature ?? 0.9),
      ...(/gpt-oss/.test(model) ? { reasoning_effort: "low" } : {}),
    }),
    signal: AbortSignal.timeout(ms),
    cache: "no-store",
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(res.status, j?.error?.message || `Groq HTTP ${res.status}`);
  return j.choices?.[0]?.message?.content || "";
}
async function claude(o, prompt, ms) {
  const client = new Anthropic({ timeout: ms, maxRetries: 0 });
  const msg = await client.messages.create({ model: process.env.COPILOT_MODEL || "claude-opus-5-5", max_tokens: 6000, system: o.system, messages: [{ role: "user", content: prompt }] });
  return msg.content.filter((c) => c.type === "text").map((c) => c.text).join("");
}

function ways(o) {
  const list = [];
  if (process.env.GEMINI_API_KEY) for (const m of [...new Set(["gemini-flash-lite-latest", "gemini-3.5-flash-lite", process.env.GEMINI_MODEL, "gemini-flash-latest"].filter(Boolean))]) list.push({ id: m, by: "Gemini", run: (p, ms) => gemini(m, o, p, ms) });
  // not the Copilot's favourite model first: its free daily tokens are for the chat
  if (process.env.GROQ_API_KEY) for (const m of [...new Set(["openai/gpt-oss-20b", "llama-3.3-70b-versatile", process.env.GROQ_MODEL].filter(Boolean))]) list.push({ id: m, by: "Groq", run: (p, ms) => groq(m, o, p, ms) });
  if (o.claude && process.env.ANTHROPIC_API_KEY) list.push({ id: "claude", by: "Claude", run: (p, ms) => claude(o, p, ms) });
  // a caller that needs speed (Chart Lab's editor) asks Groq first: its answers come in about a second
  if (o.first) list.sort((x, y) => (y.by === o.first) - (x.by === o.first));
  const ok = list.filter((w) => !S.dead.has(w.id));
  return [...ok.filter((w) => !(S.busy.get(w.id) > Date.now())), ...ok.filter((w) => S.busy.get(w.id) > Date.now())];
}

/** The first JSON object in a text (some models wrap it in words or a code fence). */
export function jsonIn(text) {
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

/**
 * Asks the AIs in turn until `use(text, by)` returns something; a `use` that throws or returns null means the answer
 * was no good and the next AI is asked. o: { system, prompt (text, or by => text), temperature, maxTokens, groqTokens,
 * claude, eachMs, totalMs, onFail(model, message) }. Throws when nobody gave a usable answer.
 */
export async function askJson(o, use) {
  const start = Date.now();
  let lastErr = null;
  for (const w of ways(o)) {
    const left = (o.totalMs || 45000) - (Date.now() - start);
    if (left < 4000) break;
    try {
      const got = use(await w.run(typeof o.prompt === "function" ? o.prompt(w.by) : o.prompt, Math.min(o.eachMs || 26000, left)), w.by);
      if (!got) throw fail(502, "no usable answer");
      return { ...got, by: w.by, ms: Date.now() - start };
    } catch (e) {
      lastErr = e;
      if (e?.status === 404) S.dead.add(w.id);
      if (e?.status === 429 || e?.status === 503 || e?.name === "TimeoutError") S.busy.set(w.id, Date.now() + 90000);
      o.onFail?.(w.id, String(e?.message || e).replace(/key[=:]\S+/gi, "").slice(0, 140));
    }
  }
  throw lastErr || fail(503, "no AI answered");
}

/** One visitor's allowance: false when `ip` already asked `max` times in the last hour. */
export function mayCount(map, ip, max) {
  const now = Date.now();
  const hits = (map.get(ip) || []).filter((t) => now - t < 3600e3);
  if (hits.length >= max) return false;
  hits.push(now);
  map.set(ip, hits);
  if (map.size > 5000) map.clear();
  return true;
}
