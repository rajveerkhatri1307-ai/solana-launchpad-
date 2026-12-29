"use client";
// The interactive parts of a coin's free website: a turning stage of live cards on a glossy floor, a glass buy box, the coin's
// real price line you can run a finger along, three big tiles, the facts revealed as you scroll and a giant Buy line.
// Every figure is real (the page's live quote, the server's recorded line); nothing is drawn where there is no data.
// Motion moves only transform / opacity; reduce-motion and phones keep it still where it would cost.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cs, curRate, decimalsOf, curCode, groupNum, money } from "../currency";
import { fmtPct } from "../pctFormat";
import { GRADUATION_MCAP_USD, START_MCAP_USD, CURVE_SUPPLY } from "../curveFacts";
import s from "./site.module.css";

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Elements carrying `s.rv` fade and rise in once they come on screen. */
export function useReveal(rootRef) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const els = [...root.querySelectorAll(`.${s.rv}`)];
    if (reduced() || typeof IntersectionObserver === "undefined") {
      els.forEach((e) => e.classList.add(s.rvOn));
      return undefined;
    }
    const io = new IntersectionObserver(
      (ents) => {
        for (const e of ents) if (e.isIntersecting) {
          e.target.classList.add(s.rvOn);
          io.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 }
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  });
}

/** The coin's real price line from the server's record (/api/sparklines): [[unix s, price], …], read again every 30 s. */
export function useLine(mint) {
  const [pts, setPts] = useState(null);
  useEffect(() => {
    let stop = false;
    const read = async () => {
      try {
        const r = await fetch("/api/sparklines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [{ addr: mint, vis: 1 }] }) });
        const d = r.ok ? await r.json() : null;
        const raw = d?.sparks?.[mint];
        if (stop || !Array.isArray(raw)) return;
        const clean = raw.filter((p) => Array.isArray(p) && Number.isFinite(+p[0]) && +p[1] > 0).map((p) => [+p[0], +p[1]]);
        setPts(clean.length >= 2 ? clean : []);
      } catch {
        if (!stop) setPts((p) => p || []);
      }
    };
    read();
    const id = setInterval(read, 30000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [mint]);
  return pts;
}

// a path through the points, broken where nothing traded for a long stretch (drawn as a faint dotted bridge, never a slope)
function pathOf(pts, w, h, pad = 6) {
  if (!pts || pts.length < 2) return { line: "", area: "", gaps: [], x: () => 0, y: () => 0 };
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  let lo = Infinity, hi = -Infinity;
  for (const [, p] of pts) {
    if (p < lo) lo = p;
    if (p > hi) hi = p;
  }
  if (hi === lo) {
    hi *= 1.001;
    lo *= 0.999;
  }
  const x = (t) => ((t - t0) / Math.max(1, t1 - t0)) * w;
  const y = (p) => pad + (1 - (p - lo) / (hi - lo)) * (h - pad * 2);
  // a hole in the record = 8 times the usual spacing between points, and at least 45 minutes (the coin table's rule)
  const steps = pts.slice(1).map((p, i) => p[0] - pts[i][0]).sort((m, n) => m - n);
  const gapS = Math.max(45 * 60, (steps[Math.floor(steps.length / 2)] || 60) * 8);
  let line = "", area = "";
  const gaps = [];
  let segStart = 0;
  const closeSeg = (from, to) => {
    if (to - from < 2) return; // a stretch of one or two points gets no shade (it would look like a bar)
    area += `M${x(pts[from][0]).toFixed(1)},${h} ` + pts.slice(from, to + 1).map(([t, p]) => `L${x(t).toFixed(1)},${y(p).toFixed(1)}`).join(" ") + ` L${x(pts[to][0]).toFixed(1)},${h} Z `;
  };
  for (let i = 0; i < pts.length; i++) {
    const [t, p] = pts[i];
    const broke = i > 0 && t - pts[i - 1][0] > gapS;
    if (broke) {
      gaps.push([x(pts[i - 1][0]), y(pts[i - 1][1]), x(t), y(p)]);
      closeSeg(segStart, i - 1);
      segStart = i;
    }
    line += `${i === 0 || broke ? "M" : "L"}${x(t).toFixed(1)},${y(p).toFixed(1)}`;
  }
  closeSeg(segStart, pts.length - 1);
  return { line, area, gaps, x, y, lo, hi };
}

function Spark({ pts, w = 260, h = 90, id }) {
  const g = useMemo(() => pathOf(pts, w, h), [pts, w, h]);
  if (!g.line) return null;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={s.sparkSvg} aria-hidden="true">
      <defs>
        <linearGradient id={`sg${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="rgb(var(--c1))" stopOpacity="0.45" />
          <stop offset="1" stopColor="rgb(var(--c1))" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={g.area} fill={`url(#sg${id})`} />
      <path d={g.line} fill="none" stroke="rgb(var(--c2))" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** A turning stage of five live cards on a glossy floor, with ‹ pause › and a tilt that follows the pointer. */
export function Stage({ coin, logo, live, pts, buy, mounted, pct }) {
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const ref = useRef(null);
  const raf = useRef(0);
  const ch = live.change24;
  const cards = [
    { k: "logo", body: (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" className={s.cardLogo} onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
        <b className={s.cardBig}>${coin.symbol}</b>
        <span className={s.cardSmall}>{coin.name}</span>
      </>
    ) },
    { k: "price", body: (
      <>
        <span className={s.cardLabel}>Price now</span>
        <b className={s.cardBig}>{mounted && live.priceUsd > 0 ? money(live.priceUsd, { price: true }) : "—"}</b>
        {mounted && ch != null && <span className={ch >= 0 ? s.up : s.down}>{fmtPct(ch)} 24h</span>}
        <span className={s.cardSmall}>Checked every 15 seconds</span>
      </>
    ) },
    { k: "chart", body: (
      <>
        <span className={s.cardLabel}>Its real price line</span>
        {pts && pts.length >= 2 ? <Spark pts={pts} id="stage" /> : <span className={s.cardSmall}>{pts ? "Appears once it trades" : "Loading…"}</span>}
      </>
    ) },
    { k: "mcap", body: (
      <>
        <span className={s.cardLabel}>Market cap</span>
        <b className={s.cardBig}>{mounted && live.mcapUsd > 0 ? money(live.mcapUsd, { short: true }) : "—"}</b>
        {pct != null && !coin.example ? (
          <>
            <div className={s.track}>
              <div className={s.fill} style={{ transform: `scaleX(${pct / 100})` }} />
            </div>
            <span className={s.cardSmall}>{live.graduated ? "Graduated" : `${pct}% to graduation`}</span>
          </>
        ) : (
          <span className={s.cardSmall}>{CURVE_SUPPLY.toLocaleString("en-US")} coins</span>
        )}
      </>
    ) },
    { k: "buy", body: (
      <>
        <span className={s.cardLabel}>{coin.hiddenWhy ? "Safety check" : "Ready?"}</span>
        <b className={s.cardBig}>{coin.hiddenWhy ? "Hidden" : `Buy $${coin.symbol}`}</b>
        <span className={s.cardSmall}>{coin.hiddenWhy ? "Not offered on CreateCrypto" : "From your own wallet, 0% brokerage"}</span>
      </>
    ) },
  ];
  const n = cards.length;
  const go = useCallback((d) => setAt((a) => (a + d + n) % n), [n]);

  useEffect(() => {
    if (paused || hover || reduced()) return undefined;
    const id = setInterval(() => go(1), 3400);
    return () => clearInterval(id);
  }, [paused, hover, go]);

  const onMove = (e) => {
    const el = ref.current;
    if (!el || reduced()) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      el.style.setProperty("--ry", `${(px * 14).toFixed(2)}deg`);
      el.style.setProperty("--rx", `${(-py * 10).toFixed(2)}deg`);
    });
  };
  const onLeave = () => {
    setHover(false);
    const el = ref.current;
    if (el) {
      el.style.setProperty("--ry", "0deg");
      el.style.setProperty("--rx", "0deg");
    }
  };

  return (
    <section className={`${s.stage} ${s.rv}`} aria-roledescription="carousel" aria-label={`$${coin.symbol} live cards`}>
      <div
        ref={ref}
        className={s.ring}
        onPointerMove={onMove}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={onLeave}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(1);
          if (e.key === "ArrowLeft") go(-1);
        }}
        tabIndex={0}
      >
        {cards.map((c, i) => {
          let off = i - at;
          if (off > n / 2) off -= n;
          if (off < -n / 2) off += n;
          const isBuy = c.k === "buy" && !coin.hiddenWhy;
          const Tag = isBuy && off === 0 ? "a" : "button";
          return (
            <Tag
              key={c.k}
              type={Tag === "button" ? "button" : undefined}
              href={Tag === "a" ? buy : undefined}
              className={`${s.card} ${off === 0 ? s.cardOn : ""} ${s[`card_${c.k}`] || ""}`}
              style={{ "--o": off, "--ao": Math.abs(off) }}
              aria-hidden={Math.abs(off) > 1 ? "true" : undefined}
              tabIndex={Math.abs(off) > 1 ? -1 : 0}
              onClick={off === 0 ? undefined : () => setAt(i)}
            >
              {c.body}
            </Tag>
          );
        })}
        <div className={s.floor} aria-hidden="true" />
      </div>
      <div className={s.stageCtl}>
        <button type="button" onClick={() => go(-1)} aria-label="Previous card">‹</button>
        <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play" : "Pause"}>
          {paused ? "▶" : "❚❚"}
        </button>
        <button type="button" onClick={() => go(1)} aria-label="Next card">›</button>
        <span className={s.dots} aria-hidden="true">
          {cards.map((c, i) => (
            <i key={c.k} className={i === at ? s.dotOn : ""} />
          ))}
        </span>
      </div>
    </section>
  );
}

// round amounts in the visitor's currency, at or above $1 / $5 / $10 / $50
const niceUp = (usdV) => {
  const want = usdV * curRate();
  for (let k = -2; k < 12; k++) for (const m of [1, 2, 5]) if (m * 10 ** k >= want * 0.999) return m * 10 ** k;
  return want;
};
const localTxt = (v) => `${cs()}${groupNum(v, 0, decimalsOf(curCode()) && v < 100 ? 2 : 0)}`;

/** A glass box: type an amount in your currency, see how many coins it buys at the live price, then Buy. Chart and Share tabs. */
export function BuyBox({ coin, live, buy, siteUrl, shareText, mounted, onCopy, copied }) {
  const [tab, setTab] = useState("buy");
  const chips = useMemo(() => (mounted ? [1, 5, 10, 50].map(niceUp) : []), [mounted]);
  const [amt, setAmt] = useState("");
  useEffect(() => {
    if (mounted && !amt && chips[2]) setAmt(String(chips[2]));
  }, [mounted, chips, amt]);
  const usd = Number(amt) / curRate();
  const coins = live.priceUsd > 0 && usd > 0 ? usd / live.priceUsd : null;
  const enc = encodeURIComponent;
  if (coin.hiddenWhy) return null;
  return (
    <div className={`${s.box} ${s.rv}`} id="buybox">
      <div className={s.boxTop}>
        <span className={s.liveDot} aria-hidden="true" />
        <span>{mounted && live.priceUsd > 0 ? `1 $${coin.symbol} = ${money(live.priceUsd, { price: true })}` : "Reading the live price…"}</span>
      </div>
      <div className={s.boxTabs} role="tablist">
        {[
          ["buy", "Buy"],
          ["chart", "Chart"],
          ["share", "Share"],
        ].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? s.tabOn : ""} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>
      {tab === "buy" && (
        <>
          <label className={s.boxIn}>
            <span>{mounted ? cs() : ""}</span>
            <input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, "").slice(0, 12))} aria-label="Amount to spend" placeholder="0" />
            <a className={s.boxGo} href={buy}>
              Buy ${coin.symbol} <span aria-hidden="true">↗</span>
            </a>
          </label>
          <div className={s.boxChips}>
            {chips.map((v) => (
              <button key={v} type="button" onClick={() => setAmt(String(v))} className={Number(amt) === v ? s.chipOn : ""}>
                {localTxt(v)}
              </button>
            ))}
          </div>
          <p className={s.boxNote}>
            {coins != null ? (
              <>
                ≈ <b>{coins >= 1000 ? Math.round(coins).toLocaleString("en-US") : coins.toPrecision(4)}</b> ${coin.symbol} at the price now, before network fees and price
                impact. Your wallet signs; nobody else holds your money.
              </>
            ) : (
              "Type an amount to see how many coins it buys at the live price."
            )}
          </p>
        </>
      )}
      {tab === "chart" && (
        <div className={s.boxPane}>
          <p className={s.boxNote}>Its real price line is just below, and the full live chart with every trade is on CreateCrypto.</p>
          <div className={s.boxRow}>
            <a className={s.boxGo} href="#chart">See the line</a>
            <a className={s.boxAlt} href={buy}>Full chart ↗</a>
          </div>
        </div>
      )}
      {tab === "share" && (
        <div className={s.boxPane}>
          <div className={s.boxRow}>
            <a className={s.boxAlt} href={`https://wa.me/?text=${enc(`${shareText}: ${siteUrl}`)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <a className={s.boxAlt} href={`https://x.com/intent/post?text=${enc(shareText)}&url=${enc(siteUrl)}`} target="_blank" rel="noopener noreferrer">X</a>
            <a className={s.boxAlt} href={`https://t.me/share/url?url=${enc(siteUrl)}&text=${enc(shareText)}`} target="_blank" rel="noopener noreferrer">Telegram</a>
            <button type="button" className={s.boxGo} onClick={() => onCopy("box", siteUrl)}>{copied === "box" ? "Copied" : "Copy link"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

const RANGES = [
  ["1h", 3600],
  ["6h", 6 * 3600],
  ["24h", 86400],
];

/** The coin's real price line, big: hover or drag a finger to read any moment; 1h / 6h / 24h when the record covers them. */
export function LiveChart({ coin, pts, mounted }) {
  const [rg, setRg] = useState("24h");
  const [hov, setHov] = useState(null);
  const W = 1000, H = 300;
  const span = pts && pts.length > 1 ? pts[pts.length - 1][0] - pts[0][0] : 0;
  const ranges = RANGES.filter(([, sec], i) => i === RANGES.length - 1 || span > sec * 0.9);
  const sec = (RANGES.find(([k]) => k === rg) || RANGES[2])[1];
  const shown = useMemo(() => {
    if (!pts || pts.length < 2) return pts;
    const end = pts[pts.length - 1][0];
    const cut = pts.filter((p) => p[0] >= end - sec);
    return cut.length >= 2 ? cut : pts;
  }, [pts, sec]);
  const g = useMemo(() => pathOf(shown, W, H, 14), [shown]);
  const move = (e) => {
    if (!shown || shown.length < 2) return;
    const r = e.currentTarget.getBoundingClientRect();
    const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const t = shown[0][0] + fx * (shown[shown.length - 1][0] - shown[0][0]);
    let best = 0;
    for (let i = 1; i < shown.length; i++) if (Math.abs(shown[i][0] - t) < Math.abs(shown[best][0] - t)) best = i;
    setHov(best);
  };
  const first = shown?.[0]?.[1], last = shown?.[shown.length - 1]?.[1];
  const chg = first > 0 && last > 0 ? (last / first - 1) * 100 : null;
  const hp = hov != null && shown?.[hov];
  return (
    <section id="chart" className={`${s.section} ${s.rv}`}>
      <div className={s.chartHead}>
        <h2>${coin.symbol}, live</h2>
        <div className={s.rangeChips}>
          {ranges.map(([k]) => (
            <button key={k} type="button" className={rg === k ? s.chipOn : ""} onClick={() => setRg(k)}>
              {k}
            </button>
          ))}
        </div>
      </div>
      {mounted && chg != null && (
        <p className={s.chartSub}>
          <span className={chg >= 0 ? s.up : s.down}>{fmtPct(chg)}</span> over the stretch shown · real prices recorded by CreateCrypto
        </p>
      )}
      <div className={s.chartBox} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHov(null)}>
        {!shown || shown.length < 2 ? (
          <p className={s.chartEmpty}>{pts ? `$${coin.symbol}'s line appears here once it trades.` : "Loading its real price line…"}</p>
        ) : (
          <>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={s.chartSvg} role="img" aria-label={`$${coin.symbol} price line`}>
              <defs>
                <linearGradient id="bigArea" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor="rgb(var(--c1))" stopOpacity="0.38" />
                  <stop offset="1" stopColor="rgb(var(--c1))" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={g.area} fill="url(#bigArea)" />
              {g.gaps.map(([x1, y1, x2, y2], i) => (
                <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(255,255,255,0.3)" strokeDasharray="2 6" vectorEffect="non-scaling-stroke" />
              ))}
              <path d={g.line} fill="none" stroke="rgb(var(--c2))" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              {hp && <line x1={g.x(hp[0])} x2={g.x(hp[0])} y1="0" y2={H} stroke="rgba(255,255,255,0.35)" vectorEffect="non-scaling-stroke" />}
            </svg>
            {hp && (
              <>
                <i className={s.chartDot} style={{ left: `${(g.x(hp[0]) / W) * 100}%`, top: `${(g.y(hp[1]) / H) * 100}%` }} />
                <div className={s.chartTip} style={{ left: `${Math.min(82, Math.max(18, (g.x(hp[0]) / W) * 100))}%` }}>
                  <b>{money(hp[1], { price: true })}</b>
                  <span>{new Date(hp[0] * 1000).toLocaleString(undefined, { hour: "numeric", minute: "2-digit", day: "numeric", month: "short" })}</span>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** Three big tiles with the coin's own logo as their picture. */
export function Tiles({ coin, logo, buy }) {
  const tiles = [
    coin.hiddenWhy ? null : { k: "t1", href: buy, title: "Buy", line: `$${coin.symbol} from your own wallet, 0% brokerage` },
    { k: "t2", href: "#video", title: "Video", line: "A 15-second promo, made from its own details" },
    { k: "t3", href: "#chart", title: "Live", line: "Its real price line, checked every 15 seconds" },
  ].filter(Boolean);
  return (
    <section className={`${s.tiles} ${s.rv}`}>
      {tiles.map((t) => (
        <a key={t.k} href={t.href} className={`${s.tile} ${s[t.k]}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} alt="" className={s.tileArt} loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
          <span className={s.tileShade} aria-hidden="true" />
          <b>{t.title}</b>
          <span className={s.tileLine}>{t.line}</span>
          <span className={s.tileArrow} aria-hidden="true">→</span>
        </a>
      ))}
    </section>
  );
}

/** The coin's facts as big lines, revealed one by one. Only what is true of a coin launched on CreateCrypto's own settings. */
export function Facts({ coin, live, mounted }) {
  const ex = Boolean(coin.example);
  const lines = [
    `${CURVE_SUPPLY.toLocaleString("en-US")} coins. Nobody can ever make more.`,
    `Every coin starts at the same price: about ${mounted ? money(START_MCAP_USD, { digits: 0 }) : "—"} market cap.`,
    live.graduated && !ex
      ? "It graduated to a Meteora pool, and that pool's liquidity is locked for ever."
      : `At about ${mounted ? money(GRADUATION_MCAP_USD, { digits: 0 }) : "—"} market cap it moves to a Meteora pool, with the liquidity locked for ever.`,
    "Every buy and sell comes from someone's own wallet. CreateCrypto never holds the money.",
  ];
  return (
    <section className={s.facts}>
      <h2 className={s.rv}>{ex ? "Every coin launched on CreateCrypto" : `What $${coin.symbol} is made of`}</h2>
      <ul>
        {lines.map((l, i) => (
          <li key={i} className={s.rv} style={{ "--d": `${i * 90}ms` }}>
            {l}
          </li>
        ))}
      </ul>
      <p className={`${s.factsNote} ${s.rv}`}>
        {ex
          ? `$${coin.symbol} wasn't launched on CreateCrypto: these are the rules every coin launched here follows.`
          : "Memecoins are risky: a coin can lose all its value. Only buy what you can afford to lose."}
      </p>
    </section>
  );
}

/** A giant "Buy $TICKER" line that fills with the coin's colours on hover, with a round arrow button. */
export function GiantBuy({ coin, buy }) {
  if (coin.hiddenWhy) return null;
  return (
    <a href={buy} className={`${s.giant} ${s.rv}`} aria-label={`Buy $${coin.symbol} on CreateCrypto`}>
      <span className={s.giantText} data-t={`Buy $${coin.symbol}`}>
        Buy ${coin.symbol}
      </span>
      <span className={s.giantBtn} aria-hidden="true">↗</span>
    </a>
  );
}
