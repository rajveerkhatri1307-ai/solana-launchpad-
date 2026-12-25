"use client";

// Talking to the site's AI from the AI Analyst: every question carries a brief of figures worked out from real data,
// and the server's rules (api/ai-chat) let the AI use only those.

/** The AI ends its answers with ">> q1 | q2 | q3": shown as tappable questions, never as text. */
export function splitFollow(text) {
  const sug = [];
  const body = String(text || "")
    .split("\n")
    .filter((l) => {
      const t = l.trim();
      if (t === ">" || t.startsWith(">>")) {
        sug.push(...t.replace(/^>+\s*/, "").split("|").map((x) => x.trim()).filter((x) => x.length > 2 && x.length < 120));
        return false;
      }
      // a point that only says a figure is missing tells the reader nothing
      return !(t.length < 150 && /\b(not|no|isn't|wasn't|aren't)\b[^.]{0,60}\b(supplied|specified|provided|given|present|included|available|in (the )?brief)\b|\bomitted\b|\bn\/a\b/i.test(t));
    })
    .join("\n")
    .trim();
  return { body, sug: sug.slice(0, 3) };
}

/** POST to the site's AI and hand each streamed event to `on`; { off } when the AI can't answer. */
export async function streamAI(body, signal, on) {
  const res = await fetch("/api/ai-chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !type.includes("ndjson")) {
    const j = await res.json().catch(() => ({}));
    return { off: j.limited ? j.reply : j.nokey ? "The AI writer isn't switched on for this site yet." : "The AI writer is unavailable right now." };
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        on(JSON.parse(line));
      } catch {}
    }
  }
  return {};
}

/** One short answer about a brief (kind: market, compare, basket). `onText` gets the text so far. → { off? } */
export async function askAnalyst({ kind, coin, brief, lang, text, signal }, onText) {
  let said = "";
  let off = "";
  try {
    const out = await streamAI(
      { messages: [{ role: "user", text }], context: { section: "hub", focus: "Pro Hub AI Analyst" }, analysis: brief, analysisCoin: coin, analysisKind: kind, analysisLang: lang },
      signal,
      (ev) => {
        if (ev.t === "d") onText((said += ev.v));
        else if (ev.t === "e" && !said) off = ev.v;
      }
    );
    return { off: out.off || off };
  } catch (e) {
    return e?.name === "AbortError" ? { stopped: true } : { off: said ? "" : "Connection lost. Please try again." };
  }
}
