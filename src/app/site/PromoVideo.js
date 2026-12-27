"use client";
// The coin's promo video: a 15-second scripted ad in 5 scenes (the logo, the coin's own words, its live price and market cap,
// how to buy, where to buy), written from the coin's launch details and real figures only: a figure the coin doesn't have yet
// is left out, never made up, and there is no promise of gains. It plays on the coin's website as an interactive player (play /
// pause, tap a scene or the bar to jump, vertical 9:16 for Reels, Shorts and Status or square for X), "Make the video" saves it
// as an MP4 (made frame by frame, see makeMp4 in CoinVideo.js), and the script can be copied as a ready post.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { money } from "../currency";
import { colorsOf, fitFont, makeMp4, paletteFor, recordType, rgba, sparksFor, FPS } from "./CoinVideo";

const SCENE = 3; // seconds per scene
const SCENES = ["Meet", "Story", "Live figures", "How to buy", "Buy"];
const LENGTH = SCENE * SCENES.length;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

// the coin's own first sentence, short enough for a screen
function storyLine(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (!t) return "";
  const first = (t.match(/^.{20,140}?[.!?](\s|$)/) || [t])[0].trim();
  return first.length > 140 ? `${first.slice(0, 137).trim()}…` : first;
}

function wrap(ctx, text, maxW, maxLines) {
  const words = text.split(" ");
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxW && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    } else cur = next;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(" ") !== lines.join(" ")) lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[\s.,;:!?]+$/, "")}…`;
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// One frame of the promo at time t (seconds), on a W x H canvas
export function paintPromo(ctx, W, H, t, d) {
  const { img, cols, sparks, sym, name, line, price, mcap, url, tag } = d;
  const [a, b] = cols;
  const u = Math.min(W, H) / 1080;
  const cx = W / 2;
  const tall = H / W > 1.3;
  const tt = Math.min(LENGTH - 0.001, Math.max(0, t));
  const k = Math.floor(tt / SCENE);
  const p = (tt - k * SCENE) / SCENE; // 0..1 inside the scene
  const enter = ease(p * 4); // first quarter: things arrive
  const leave = k < SCENES.length - 1 ? 1 - ease((p - 0.88) * 8.3) : 1; // last 12%: fade to the next scene

  // background: deep colour, two drifting glows, slow rays, rising sparks
  ctx.fillStyle = "#05060a";
  ctx.fillRect(0, 0, W, H);
  const g1 = ctx.createRadialGradient(cx + Math.cos(tt * 0.5) * W * 0.25, H * 0.3, 0, cx, H * 0.3, Math.max(W, H) * 0.7);
  g1.addColorStop(0, rgba(a, 0.42));
  g1.addColorStop(1, rgba(a, 0));
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);
  const g2 = ctx.createRadialGradient(cx - Math.sin(tt * 0.4) * W * 0.3, H * 0.8, 0, cx, H * 0.8, Math.max(W, H) * 0.6);
  g2.addColorStop(0, rgba(b, 0.3));
  g2.addColorStop(1, rgba(b, 0));
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(cx, H * 0.42);
  ctx.rotate(tt * 0.12);
  for (let i = 0; i < 14; i++) {
    ctx.rotate((Math.PI * 2) / 14);
    ctx.fillStyle = rgba(i % 2 ? a : b, 0.05);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.max(W, H), -60 * u);
    ctx.lineTo(Math.max(W, H), 60 * u);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // rising sparks, each a whole number of trips per 15 s so the video loops cleanly
  for (const s of sparks) {
    const y = H + 20 - (((s.p + (tt * s.k) / LENGTH) % 1) * (H + 40));
    ctx.fillStyle = s.white ? `rgba(255,255,255,${0.3 + 0.3 * Math.sin(tt * 3 + s.w)})` : rgba(s.k === 1 ? a : b, 0.4 + 0.35 * Math.sin(tt * 3 + s.w));
    ctx.beginPath();
    ctx.arc(s.x * W + Math.sin(tt + s.w) * 12 * u, y, s.r * u * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  const logo = (x, y, r, glow = 1) => {
    ctx.save();
    const halo = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 1.9);
    halo.addColorStop(0, rgba(b, 0.55 * glow));
    halo.addColorStop(1, rgba(b, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = "#0b0c12";
    ctx.fill();
    ctx.clip();
    if (img) ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
    else {
      ctx.fillStyle = rgba(a, 1);
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = "#fff";
      fitFont(ctx, sym.slice(0, 4), 900, r * 0.8, r * 1.6);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(sym.slice(0, 4), x, y);
    }
    ctx.restore();
    ctx.strokeStyle = rgba(b, 0.9);
    ctx.lineWidth = 6 * u;
    ctx.beginPath();
    ctx.arc(x, y, r + 10 * u, -Math.PI / 2 + tt * 1.2, -Math.PI / 2 + tt * 1.2 + Math.PI * 1.3);
    ctx.stroke();
  };
  const text = (str, x, y, size, weight, color, maxW, align = "center") => {
    const sz = fitFont(ctx, str, weight, size, maxW);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(str, x, y);
    return sz;
  };
  const grad = () => {
    const g = ctx.createLinearGradient(cx - 300 * u, 0, cx + 300 * u, 0);
    g.addColorStop(0, rgba(b, 1));
    g.addColorStop(1, rgba(a, 1));
    return g;
  };

  ctx.save();
  ctx.globalAlpha = leave;
  const rise = (1 - enter) * 60 * u;
  const top = tall ? H * 0.38 : H * 0.34; // each scene's block sits in the middle of the frame

  if (k === 0) {
    // Meet $SYM: the logo arrives with a burst
    const r = (tall ? 210 : 190) * u * (0.6 + 0.4 * ease(p * 3));
    ctx.globalAlpha = leave * ease(p * 3);
    logo(cx, top + 40 * u, r, 1.2);
    text("Meet", cx, top + r + 140 * u + rise, 64 * u, 700, "rgba(255,255,255,0.8)", W * 0.8);
    ctx.fillStyle = grad();
    const sz = fitFont(ctx, `$${sym}`, 900, 190 * u, W * 0.86);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`$${sym}`, cx, top + r + 140 * u + sz * 0.95 + rise);
  } else if (k === 1) {
    // its own words
    logo(cx, top - 40 * u, 110 * u, 0.7);
    ctx.globalAlpha = leave * enter;
    const nsz = text(name, cx, top + 150 * u + rise, 110 * u, 900, "#fff", W * 0.86);
    ctx.font = `600 ${Math.round(52 * u)}px ${FONT}`;
    const lines = line ? wrap(ctx, line, W * 0.8, tall ? 5 : 3) : [`$${sym} on Solana`];
    lines.forEach((l, i) => {
      ctx.globalAlpha = leave * ease(p * 4 - 0.4 - i * 0.25);
      text(l, cx, top + 150 * u + nsz + 30 * u + i * 70 * u + rise, 52 * u, 600, "rgba(255,255,255,0.85)", W * 0.86);
    });
  } else if (k === 2) {
    // the live figures, only those that exist
    text("Live on Solana", cx, top - 70 * u + rise, 58 * u, 800, rgba(b, 1), W * 0.8);
    const cards = [price ? ["Price", price] : null, mcap ? ["Market cap", mcap] : null].filter(Boolean);
    if (!cards.length) cards.push(["Trading on", "CreateCrypto"]);
    const cw = Math.min(W * 0.8, 760 * u), ch = 200 * u;
    cards.forEach(([label, value], i) => {
      const e = ease(p * 4 - i * 0.35);
      ctx.globalAlpha = leave * e;
      const y = top + 40 * u + i * (ch + 40 * u) + (1 - e) * 80 * u;
      roundRect(ctx, cx - cw / 2, y, cw, ch, 36 * u);
      ctx.fillStyle = "rgba(255,255,255,0.07)";
      ctx.fill();
      ctx.strokeStyle = rgba(b, 0.45);
      ctx.lineWidth = 3 * u;
      ctx.stroke();
      text(label.toUpperCase(), cx, y + 58 * u, 34 * u, 800, "rgba(255,255,255,0.6)", cw * 0.85);
      ctx.fillStyle = "#fff";
      text(value, cx, y + 132 * u, 84 * u, 900, "#fff", cw * 0.88);
    });
    ctx.globalAlpha = leave * enter * 0.6;
    text(d.asOf || "", cx, top + 40 * u + cards.length * (ch + 40 * u) + 30 * u, 30 * u, 600, "rgba(255,255,255,0.7)", W * 0.8);
  } else if (k === 3) {
    // how to buy
    text("How to buy", cx, top - 70 * u + rise, 90 * u, 900, "#fff", W * 0.86);
    const steps = ["Get a Solana wallet", `Open ${url}`, "Tap Buy and confirm"];
    steps.forEach((s2, i) => {
      const e = ease(p * 4 - 0.3 - i * 0.4);
      ctx.globalAlpha = leave * e;
      const y = top + 80 * u + i * 150 * u;
      const x0 = cx - Math.min(W * 0.4, 400 * u);
      ctx.fillStyle = grad();
      roundRect(ctx, x0, y - 45 * u, 90 * u, 90 * u, 24 * u);
      ctx.fill();
      text(String(i + 1), x0 + 45 * u, y, 50 * u, 900, "#0b0b0f", 80 * u);
      text(s2, x0 + 120 * u + (1 - e) * 40 * u, y, 50 * u, 700, "#fff", Math.min(W * 0.8, 800 * u) - 120 * u, "left");
    });
  } else {
    // where to buy
    logo(cx, top + 10 * u, 130 * u, 1);
    ctx.globalAlpha = enter;
    ctx.fillStyle = grad();
    const sz = fitFont(ctx, `$${sym}`, 900, 150 * u, W * 0.86);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`$${sym}`, cx, top + 230 * u + rise);
    const by = top + 230 * u + sz * 0.6 + 60 * u;
    const bw = Math.min(W * 0.8, 640 * u), bh = 120 * u;
    const pulse = 1 + 0.03 * Math.sin(tt * 6);
    ctx.save();
    ctx.translate(cx, by + bh / 2);
    ctx.scale(pulse, pulse);
    roundRect(ctx, -bw / 2, -bh / 2, bw, bh, 34 * u);
    ctx.fillStyle = grad();
    ctx.shadowColor = rgba(b, 0.7);
    ctx.shadowBlur = 40 * u;
    ctx.fill();
    ctx.restore();
    text("Buy on CreateCrypto", cx, by + bh / 2, 54 * u, 900, "#0b0b0f", bw * 0.86);
    text(url, cx, by + bh + 80 * u, 52 * u, 800, "#fff", W * 0.86);
    text("Memecoins are risky. Only buy what you can afford to lose.", cx, by + bh + 160 * u, 28 * u, 600, "rgba(255,255,255,0.55)", W * 0.86);
  }
  ctx.restore();

  // the corner mark and the progress line, on every frame
  ctx.globalAlpha = 1;
  if (tag) {
    ctx.font = `800 ${Math.round(26 * u)}px ${FONT}`;
    const tw = ctx.measureText(tag).width + 36 * u;
    roundRect(ctx, 34 * u, 34 * u, tw, 52 * u, 26 * u);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fill();
    text(tag, 34 * u + tw / 2, 60 * u, 26 * u, 800, rgba(b, 1), tw);
  }
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(0, H - 8 * u, W, 8 * u);
  ctx.fillStyle = grad();
  ctx.fillRect(0, H - 8 * u, (W * tt) / LENGTH, 8 * u);
}

export default function PromoVideo({ mint, image, name, symbol, description, priceUsd, mcapUsd, siteUrl, example = false }) {
  const box = useRef(null);
  const cv = useRef(null);
  const img = useRef(null);
  const cols = useRef(paletteFor(symbol));
  const sparks = useRef(sparksFor(`${mint || symbol}promo`));
  const clock = useRef({ start: 0, at: 0 }); // playing from performance time `start`, or paused at `at`
  const [playing, setPlaying] = useState(true);
  const [shape, setShape] = useState("tall"); // tall 1080x1920 | square 1080x1080
  const [now, setNow] = useState(0);
  const [state, setState] = useState("");
  const [progress, setProgress] = useState(0);
  const [clip, setClip] = useState(null);
  const [copied, setCopied] = useState(false);
  const [, setLoaded] = useState(false);

  const url = useMemo(() => String(siteUrl || "").replace(/^https?:\/\//, "").replace(/\/$/, ""), [siteUrl]);
  const line = useMemo(() => storyLine(description), [description]);
  const price = priceUsd > 0 ? money(priceUsd, { price: true }) : "";
  const mcap = mcapUsd > 0 ? money(mcapUsd, { short: true }) : "";
  const data = useRef({});
  data.current = {
    img: img.current,
    cols: cols.current,
    sparks: sparks.current,
    sym: String(symbol || "COIN").toUpperCase(),
    name: name || symbol,
    line,
    price,
    mcap,
    url,
    tag: example ? "Example" : "",
    asOf: price || mcap ? "Live figures when this video was made" : "",
  };

  useEffect(() => {
    const i = new Image();
    let retried = false;
    i.onload = () => {
      img.current = i;
      const c = colorsOf(i);
      if (c) cols.current = c;
      setLoaded(true);
    };
    i.onerror = () => {
      if (retried) return;
      retried = true;
      const q = new URLSearchParams({ ...(mint ? { mint } : {}), ...(image ? { url: image } : {}) });
      i.src = `/api/logo-proxy?${q}`;
    };
    const q = new URLSearchParams({ size: "512", ...(mint ? { mint } : {}), ...(image ? { url: image } : {}) });
    i.src = `/api/logo-proxy?${q}`;
    return () => {
      i.onload = i.onerror = null;
    };
  }, [mint, image]);

  const H = (w) => (shape === "tall" ? Math.round((w * 16) / 9) : w);

  // the player: draws while on screen, loops, can pause and jump
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    let raf = 0, on = true, last = -1;
    const size = () => {
      const w = Math.min(1080, Math.round((box.current?.clientWidth || 360) * Math.min(2, window.devicePixelRatio || 1)));
      if (c.width !== w || c.height !== H(w)) {
        c.width = w;
        c.height = H(w);
      }
    };
    size();
    const frame = (ms) => {
      raf = 0;
      const ck = clock.current;
      const t = playing ? ((ms - ck.start) / 1000) % LENGTH : ck.at;
      if (playing) ck.at = t;
      paintPromo(ctx, c.width, c.height, t, data.current);
      const sec = Math.floor(t * 4) / 4;
      if (sec !== last) {
        last = sec;
        setNow(t);
      }
      if (on && playing) raf = requestAnimationFrame(frame);
    };
    clock.current.start = performance.now() - clock.current.at * 1000;
    const io = new IntersectionObserver(([e]) => {
      on = e.isIntersecting;
      if (on && !raf) {
        clock.current.start = performance.now() - clock.current.at * 1000;
        raf = requestAnimationFrame(frame);
      }
    });
    io.observe(c);
    const ro = new ResizeObserver(() => {
      size();
      if (!raf) raf = requestAnimationFrame(frame);
    });
    if (box.current) ro.observe(box.current);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
    };
  }, [playing, shape]); // eslint-disable-line react-hooks/exhaustive-deps

  const seek = (t) => {
    clock.current.at = Math.min(LENGTH - 0.01, Math.max(0, t));
    clock.current.start = performance.now() - clock.current.at * 1000;
    setNow(clock.current.at);
    if (!playing) {
      const c = cv.current;
      if (c) paintPromo(c.getContext("2d"), c.width, c.height, clock.current.at, data.current);
    }
  };

  useEffect(() => () => clip?.url && URL.revokeObjectURL(clip.url), [clip]);

  const make = useCallback(async () => {
    if (state === "rec") return;
    setState("rec");
    setProgress(0);
    let w = 1080, h = H(1080);
    let blob = null, ext = "mp4";
    // full HD first; a phone whose encoder refuses that size gets 720 px wide (still sharp for Reels and Status)
    for (const width of [1080, 720]) {
      try {
        w = width;
        h = H(width);
        blob = await makeMp4((ctx, W, t, Hh) => paintPromo(ctx, W, Hh, t, data.current), w, setProgress, h, LENGTH);
      } catch (e) {
        console.warn("promo video", width, e?.message || e);
      }
      if (blob) break;
    }
    if (!blob) {
      // no video encoder: record the drawing live (15 s)
      const f = recordType();
      const c = document.createElement("canvas");
      if (f && typeof c.captureStream === "function") {
        try {
          c.width = w;
          c.height = h;
          c.style.cssText = "position:fixed;left:-99999px;top:0;width:10px;height:10px;pointer-events:none";
          document.body.appendChild(c);
          const ctx = c.getContext("2d");
          const stream = c.captureStream(FPS);
          const mr = new MediaRecorder(stream, { mimeType: f.type, videoBitsPerSecond: 8_000_000 });
          const parts = [];
          mr.ondataavailable = (e) => e.data?.size && parts.push(e.data);
          const done = new Promise((r) => (mr.onstop = r));
          const t0 = performance.now();
          mr.start(250);
          await new Promise((res) => {
            const step = () => {
              const t = (performance.now() - t0) / 1000;
              paintPromo(ctx, w, h, t, data.current);
              setProgress(Math.min(0.99, t / LENGTH));
              if (t < LENGTH) requestAnimationFrame(step);
              else res();
            };
            requestAnimationFrame(step);
          });
          mr.stop();
          await done;
          stream.getTracks().forEach((t) => t.stop());
          c.remove();
          const b = new Blob(parts, { type: f.type.split(";")[0] });
          if (b.size > 2000) {
            blob = b;
            ext = f.ext;
          }
        } catch {}
      }
    }
    if (!blob) {
      setState(recordType() || typeof VideoEncoder !== "undefined" ? "err" : "nosupport");
      return;
    }
    const fileName = `${String(symbol || "coin").replace(/[^a-z0-9]/gi, "") || "coin"}-promo-${shape === "tall" ? "9x16" : "1x1"}.${ext}`;
    const file = typeof File !== "undefined" ? new File([blob], fileName, { type: blob.type }) : null;
    setClip((old) => {
      if (old?.url) URL.revokeObjectURL(old.url);
      return { url: URL.createObjectURL(blob), file, name: fileName, ext };
    });
    setState("");
  }, [state, shape, symbol]); // eslint-disable-line react-hooks/exhaustive-deps

  const sym = String(symbol || "COIN").toUpperCase();
  const script = [
    `Meet $${sym}.`,
    `${name || sym}${line ? `: ${line}` : " on Solana."}`,
    price || mcap ? `Live on Solana${price ? `, price ${price}` : ""}${mcap ? `, market cap ${mcap}` : ""}.` : "Live on Solana.",
    `How to buy: get a Solana wallet, open ${url}, tap Buy and confirm.`,
    `$${sym} · ${url}. Memecoins are risky: only buy what you can afford to lose.`,
  ];
  const post = `${script.join("\n")}\n\n#Solana #memecoin #${sym}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(post);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {}
  };
  const canShare = clip?.file && typeof navigator !== "undefined" && navigator.canShare?.({ files: [clip.file] });
  const scene = Math.min(SCENES.length - 1, Math.floor(now / SCENE));

  return (
    <div className="ccp">
      <div className="ccp-player">
        <div ref={box} className={`ccp-box ${shape === "tall" ? "ccp-tall" : ""}`}>
          <canvas ref={cv} className="ccv-canvas" role="img" aria-label={`$${sym} promo video`} onClick={() => setPlaying((v) => !v)} />
          {!playing && (
            <button type="button" className="ccp-big" onClick={() => setPlaying(true)} aria-label="Play">
              ▶
            </button>
          )}
        </div>
        <div className="ccp-bar" role="slider" aria-label="Video position" aria-valuemin={0} aria-valuemax={LENGTH} aria-valuenow={Math.round(now)} tabIndex={0}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            seek(((e.clientX - r.left) / r.width) * LENGTH);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") seek(now + 1);
            if (e.key === "ArrowLeft") seek(now - 1);
          }}>
          <div className="ccp-fill" style={{ transform: `scaleX(${now / LENGTH})` }} />
        </div>
        <div className="ccp-row">
          <button type="button" className="ccv-btn" onClick={() => setPlaying((v) => !v)}>
            {playing ? "Pause" : "Play"}
          </button>
          {SCENES.map((s, i) => (
            <button key={s} type="button" className={`ccp-chip ${i === scene ? "ccp-on" : ""}`} onClick={() => seek(i * SCENE + 0.01)}>
              {i + 1}. {s}
            </button>
          ))}
        </div>
      </div>
      <div className="ccp-side">
        <div className="ccp-shape" role="group" aria-label="Video shape">
          <button type="button" className={shape === "tall" ? "ccp-on" : ""} onClick={() => setShape("tall")}>
            Vertical 9:16
            <small>Reels, Shorts, Status</small>
          </button>
          <button type="button" className={shape === "square" ? "ccp-on" : ""} onClick={() => setShape("square")}>
            Square 1:1
            <small>X and feed posts</small>
          </button>
        </div>
        <div className="ccv-actions" style={{ justifyContent: "flex-start" }}>
          <button type="button" className="ccv-btn ccv-main" onClick={make} disabled={state === "rec"}>
            {state === "rec" ? `Making the video… ${Math.round(progress * 100)}%` : clip ? "Make it again" : "Make the video (15 s)"}
          </button>
          {clip && (
            <a className="ccv-btn" href={clip.url} download={clip.name}>
              Download ({clip.ext.toUpperCase()})
            </a>
          )}
          {clip && canShare && (
            <button type="button" className="ccv-btn" onClick={() => navigator.share({ files: [clip.file], text: post }).catch(() => {})}>
              Share video
            </button>
          )}
        </div>
        {state === "nosupport" && <p className="ccv-note" style={{ textAlign: "left" }}>This browser can&apos;t make videos. Open this page in Chrome or Safari (an app&apos;s built-in browser often can&apos;t).</p>}
        {state === "err" && <p className="ccv-note" style={{ textAlign: "left" }}>The video couldn&apos;t be made. Try again, or use Chrome or Safari.</p>}
        <div className="ccp-script">
          <div className="ccp-head">
            <b>The script</b>
            <button type="button" className="ccv-btn" onClick={copy}>
              {copied ? "Copied" : "Copy as a post"}
            </button>
          </div>
          <ol>
            {script.map((s, i) => (
              <li key={i} className={i === scene ? "ccp-now" : ""} onClick={() => seek(i * SCENE + 0.01)}>
                <span>{SCENES[i]}</span>
                {s}
              </li>
            ))}
          </ol>
          <p className="ccv-note" style={{ textAlign: "left" }}>
            Written from the coin&apos;s own launch details and live figures. Figures are the ones live when the video is made.
          </p>
        </div>
      </div>
    </div>
  );
}
