"use client";
// The coin's own one-page website (see siteData.js): its look takes the colours of its logo, its figures are real and live
// (the price robot's checked quote every 15 s, else the coin's curve read on-chain), and "Buy" opens the coin on CreateCrypto,
// where the visitor's own wallet trades. Links to the coin's X, Telegram and website are the creator's own.
import { useEffect, useMemo, useRef, useState } from "react";
import { setGlow } from "../AmbientGlow";
import { loadRates, money } from "../currency";
import { useCurrency } from "../useCurrency";
import { fmtPct } from "../pctFormat";
import CoinVideo, { paletteFor } from "./CoinVideo";
import PromoVideo from "./PromoVideo";
import { DESIGN_COUNT, PALETTES, designFor } from "./designs";
import { BuyBox, Facts, GiantBuy, LiveChart, Stage, Tiles, useLine, useReveal } from "./SiteExtras";
import { BuyPage, ChartPage, HoldersPage, PageHead, PageTabs, SupplyPage, VideoPage } from "./SitePages";
import s from "./site.module.css";

const short = (a) => (a ? `${a.slice(0, 5)}…${a.slice(-5)}` : "");
const rgb = (c) => `${c[0]}, ${c[1]}, ${c[2]}`;

function Social({ href, label, children }) {
  // a creator's own link: only a plain https address is ever drawn (never a script link)
  if (typeof href !== "string" || !/^https:\/\/[^\s"<>]{3,300}$/.test(href)) return null;
  return (
    <a className={s.social} href={href} target="_blank" rel="noopener noreferrer nofollow ugc" aria-label={label} title={label}>
      {children}
    </a>
  );
}

// the pages other than Home: their title and one line
const PAGE_TOP = {
  chart: ["Chart & trades", "Its real candles and every trade as it happens."],
  supply: ["Supply", "Who holds the coins, and the rules fixed on-chain when it launched."],
  holders: ["Holders", "The biggest wallets holding it, read on Solana."],
  buy: ["How to buy", "Three steps, from your own wallet. Nobody else holds your money."],
  video: ["Video", "Its promo video and its logo, alive: made here, free to post."],
};

export default function CoinSite({ coin, main = "", siteUrl, want, page = "" }) {
  useCurrency();
  // the coin's look, drawn by lucky draw from its address (the example can try any other)
  const [design, setDesign] = useState(() => designFor(coin.mint, coin.example ? want : undefined));
  const pal = PALETTES[design.palette];
  const [logoCols, setCols] = useState(() => paletteFor(coin.symbol));
  const cols = pal[1] ? [pal[1], pal[2]] : logoCols;
  const third = pal[3] || logoCols[1];
  const spin = () => {
    let n = design.n;
    while (n === design.n) n = 1 + Math.floor(Math.random() * DESIGN_COUNT);
    setDesign(designFor(coin.mint, n));
    try {
      window.history.replaceState(null, "", `?design=${n}`);
    } catch {}
  };
  const [live, setLive] = useState({ priceUsd: coin.priceUsd, mcapUsd: coin.mcapUsd, change24: coin.change24, progress: coin.progress, graduated: coin.graduated, solRaised: coin.solRaised, solToGraduate: coin.solToGraduate, born: null });
  const [mounted, setMounted] = useState(false);
  const [copied, setCopied] = useState("");
  const buy = `${main}/?coin=${encodeURIComponent(coin.mint)}`;
  const logo = `/api/logo-proxy?${new URLSearchParams({ mint: coin.mint, ...(coin.image ? { url: coin.image } : {}) })}`;

  useEffect(() => {
    setMounted(true);
    setGlow("none"); // the coin's site has its own look, not CreateCrypto's lighting
    loadRates();
    return () => setGlow("");
  }, []);

  // live, real figures: the price robot's checked quote, and the curve on-chain for its progress (or its price while the robot
  // has none yet)
  useEffect(() => {
    let stop = false;
    const get = (u) => fetch(u, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const tick = async () => {
      const [q, cv] = await Promise.all([get(`/api/quote?mint=${coin.mint}`), live.graduated || coin.example ? null : get(`/api/curve?mint=${coin.mint}`)]);
      const next = {};
      const qq = q?.quote;
      if (qq?.price > 0) {
        next.priceUsd = qq.price;
        if (qq.mcap > 0) next.mcapUsd = qq.mcap;
        const st = qq.pcStatus?.h24;
        next.change24 = Number.isFinite(qq.pc?.h24) && st !== "wrong" && st !== "conflict" ? qq.pc.h24 : null;
        next.born = qq.born || null;
      }
      const k = cv?.coin;
      if (k) {
        next.progress = k.progress;
        next.graduated = k.graduated;
        next.solRaised = k.solRaised;
        next.solToGraduate = k.solToGraduate;
        if (!(next.priceUsd > 0) && cv.solUsd > 0 && k.priceSol > 0) {
          next.priceUsd = k.priceSol * cv.solUsd;
          next.mcapUsd = k.mcapSol * cv.solUsd;
        }
      }
      if (!stop) setLive((l) => ({ ...l, ...next }));
    };
    tick();
    const id = setInterval(tick, 15000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [coin.mint, coin.example, live.graduated]);

  const copy = async (what, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 1600);
    } catch {}
  };

  const ex = Boolean(coin.example);
  const base = (() => {
    try {
      return new URL(siteUrl).pathname.replace(/\/+$/, "");
    } catch {
      return "";
    }
  })();
  const sub = PAGE_TOP[page] ? page : "";
  const shareText = ex ? "Every coin launched on CreateCrypto gets a free website like this" : `${coin.name} ($${coin.symbol}) is live on Solana`;
  const enc = encodeURIComponent;
  const young = live.born && Date.now() - live.born < 86400000;
  const ageTxt = young ? `${Math.max(1, Math.round((Date.now() - live.born) / 3600000))}h` : "";
  const pct = live.progress != null ? Math.round(Math.min(1, Math.max(0, live.progress)) * 100) : null;
  const words = useMemo(() => Array.from({ length: 14 }, (_, i) => i), []);
  const rootRef = useRef(null);
  useReveal(rootRef);
  const pts = useLine(coin.mint);

  return (
    <div
      ref={rootRef}
      className={`${s.root} ${s[`lay${design.layout}`] || ""} ${s[`light${design.light}`]} ${s[`type${design.type}`] || ""}`}
      style={{ "--c1": rgb(cols[0]), "--c2": rgb(cols[1]), "--c3": rgb(third), "--bg": pal[4] }}
      data-design={design.n}
    >
      <div className={s.fx} aria-hidden="true">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => (
          <i key={k} />
        ))}
      </div>
      <header className={s.bar}>
        <a className={s.brand} href="#top">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} alt="" width={30} height={30} className={s.barLogo} />
          <span>${coin.symbol}</span>
        </a>
        <nav className={s.nav}>
          <a href={`${base}/chart`} className={sub === "chart" ? s.navOn : ""}>Chart</a>
          <a href={`${base}/supply`} className={sub === "supply" ? s.navOn : ""}>Supply</a>
          <a href={`${base}/holders`} className={sub === "holders" ? s.navOn : ""}>Holders</a>
          <a href={`${base}/buy`} className={sub === "buy" ? s.navOn : ""}>How to buy</a>
          <a href={`${base}/video`} className={sub === "video" ? s.navOn : ""}>Video</a>
        </nav>
        {!coin.hiddenWhy && (
          <a className={s.barBuy} href={buy}>
            Buy ${coin.symbol}
          </a>
        )}
      </header>
      <PageTabs base={base} page={sub} />

      {ex && (
        <div className={s.example}>
          <span>
            <b>Example website.</b> Every coin launched on CreateCrypto gets a free website like this, made from its own logo, description and live
            figures. This one shows ${coin.symbol}&apos;s real logo and live price as an example; it isn&apos;t ${coin.symbol}&apos;s official site.
          </span>
          <a href={`${main}/?create=1`}>Launch your coin</a>
        </div>
      )}

      {coin.hiddenWhy && (
        <div className={s.warn} role="alert">
          CreateCrypto&apos;s safety check hides this coin: {coin.hiddenWhy}. Trading it is not offered here.
        </div>
      )}

      {sub ? (
        <main className={s.pageBody} key={sub}>
          <PageHead coin={coin} logo={logo} live={live} mounted={mounted} buy={buy} title={PAGE_TOP[sub][0]} line={PAGE_TOP[sub][1]} />
          {sub === "chart" && <ChartPage coin={coin} mounted={mounted} />}
          {sub === "supply" && <SupplyPage coin={coin} live={live} mounted={mounted} />}
          {sub === "holders" && <HoldersPage coin={coin} />}
          {sub === "buy" && <BuyPage coin={coin} live={live} buy={buy} mounted={mounted} siteUrl={siteUrl} />}
          {sub === "video" && <VideoPage coin={coin} live={live} mounted={mounted} siteUrl={siteUrl} shareText={shareText} onCols={setCols} cols={pal[1] ? [pal[1], pal[2]] : null} />}
          <nav className={s.nextPages} aria-label="More pages">
            {Object.entries(PAGE_TOP)
              .filter(([k]) => k !== sub)
              .map(([k, [t, l]]) => (
                <a key={k} href={`${base}/${k}`} className={s.nextPage}>
                  <b>{t}</b>
                  <span>{l}</span>
                  <i aria-hidden="true">→</i>
                </a>
              ))}
          </nav>
        </main>
      ) : (
      <>
      <section id="top" className={s.hero}>
        <div className={s.water} aria-hidden="true">
          ${coin.symbol}
        </div>
        <div className={s.heroText}>
          <p className={s.eyebrow}>
            <span className={s.dot} /> {ex ? "Example website" : "Official website"} · Solana
          </p>
          <h1 className={s.name}>{coin.name}</h1>
          <p className={s.ticker}>${coin.symbol}</p>
          <p id="about" className={s.desc}>
            {coin.description}
          </p>
          <div className={s.btns}>
            {!coin.hiddenWhy && (
              <a className={s.buy} href={buy}>
                Buy ${coin.symbol}
              </a>
            )}
            <a className={s.ghost} href={`${base}/chart`}>
              Live chart
            </a>
            <Social href={coin.twitter} label="X">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                <path d="M18.9 2H22l-7.3 8.3L23 22h-6.8l-5.3-6.9L4.8 22H1.7l7.8-8.9L1 2h7l4.8 6.3L18.9 2Zm-1.2 18h1.9L7.4 3.9H5.4L17.7 20Z" />
              </svg>
            </Social>
            <Social href={coin.telegram} label="Telegram">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                <path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.3-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.2 13 1.4 11.5c-1-.3-1-1 .2-1.5L20.5 2.9c.9-.3 1.6.2 1.4 1.4Z" />
              </svg>
            </Social>
            <Social href={coin.website} label="Website">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z" />
              </svg>
            </Social>
          </div>
          <button type="button" className={s.ca} onClick={() => copy("ca", coin.mint)} title="Copy the coin's address">
            <span className={s.caLabel}>Contract</span>
            <span className={s.caAddr}>{short(coin.mint)}</span>
            <span className={s.caCopy}>{copied === "ca" ? "Copied" : "Copy"}</span>
          </button>
        </div>
        <div className={s.heroArt}>
          <CoinVideo mint={coin.mint} image={coin.image} name={coin.name} symbol={coin.symbol} onColors={setCols} colors={pal[1] ? [pal[1], pal[2]] : null} shareText={`${shareText}: ${siteUrl}`} tag={ex ? "Example website on CreateCrypto" : undefined} compact />
        </div>
      </section>

      <div className={s.marquee} aria-hidden="true">
        <div className={s.marqueeTrack}>
          {words.map((i) => (
            <span key={i}>
              ${coin.symbol} <em>✦</em>
            </span>
          ))}
          {words.map((i) => (
            <span key={`b${i}`}>
              ${coin.symbol} <em>✦</em>
            </span>
          ))}
        </div>
      </div>

      <div className={s.showcase}>
        <Stage coin={coin} logo={logo} live={live} pts={pts} buy={buy} mounted={mounted} pct={pct} />
        <BuyBox coin={coin} live={live} buy={buy} siteUrl={siteUrl} shareText={shareText} mounted={mounted} onCopy={copy} copied={copied} />
      </div>

      <section className={`${s.stats} ${s.rv}`}>
        <div className={s.stat}>
          <span>Price</span>
          <b>{mounted && live.priceUsd > 0 ? money(live.priceUsd, { price: true }) : "—"}</b>
          {mounted && live.change24 != null && (
            <i className={live.change24 >= 0 ? s.up : s.down}>
              {fmtPct(live.change24)} {young ? `since launch (${ageTxt})` : "24h"}
            </i>
          )}
        </div>
        <div className={s.stat}>
          <span>Market cap</span>
          <b>{mounted && live.mcapUsd > 0 ? money(live.mcapUsd, { short: true }) : "—"}</b>
          <i>1,000,000,000 supply</i>
        </div>
        <div className={`${s.stat} ${s.wide}`}>
          <span>{live.graduated ? "Graduated" : "Bonding curve"}</span>
          {ex ? (
            <>
              <b>Progress to graduation</b>
              <i>On a coin launched on CreateCrypto, this shows its live progress on the bonding curve.</i>
            </>
          ) : live.graduated ? (
            <>
              <b>Trading in its Meteora pool</b>
              <i>Liquidity locked for ever</i>
            </>
          ) : pct != null ? (
            <>
              <b>{pct}% to graduation</b>
              <div className={s.track}>
                <div className={s.fill} style={{ transform: `scaleX(${pct / 100})` }} />
              </div>
              {live.solRaised != null && live.solToGraduate > 0 && (
                <i>
                  {live.solRaised.toFixed(2)} of {live.solToGraduate.toFixed(2)} SOL raised
                </i>
              )}
            </>
          ) : (
            <b>—</b>
          )}
        </div>
      </section>

      <LiveChart coin={coin} pts={pts} mounted={mounted} />

      <Tiles coin={coin} logo={logo} buy={buy} />

      <section id="buy" className={`${s.section} ${s.rv}`}>
        <h2>How to buy ${coin.symbol}</h2>
        <div className={s.steps}>
          <div className={s.step}>
            <em>1</em>
            <h3>Get a Solana wallet</h3>
            <p>Phantom, Solflare or any Solana wallet, with a little SOL in it.</p>
          </div>
          <div className={s.step}>
            <em>2</em>
            <h3>Open ${coin.symbol} on CreateCrypto</h3>
            <p>Tap Buy. It opens the coin&apos;s page with its live chart and safety check.</p>
          </div>
          <div className={s.step}>
            <em>3</em>
            <h3>Buy with your wallet</h3>
            <p>Type an amount and confirm. Your wallet signs the trade; nobody else holds your money.</p>
          </div>
        </div>
        {!coin.hiddenWhy && (
          <a className={`${s.buy} ${s.center}`} href={buy}>
            Buy ${coin.symbol} now
          </a>
        )}
      </section>

      <Facts coin={coin} live={live} mounted={mounted} />

      <section id="video" className={s.section}>
        <h2>{`$${coin.symbol} promo video`}</h2>
        <p className={s.lead}>
          {ex
            ? "Every coin's website comes with a 15-second promo video written from its own details and live figures. Play it, jump between scenes, pick vertical or square, and save it as an MP4."
            : `A 15-second promo of $${coin.symbol}, written from its launch details and live figures. Play it, pick vertical (Reels, Shorts, Status) or square (X), save it as an MP4 and post it with the script.`}
        </p>
        {mounted && (
          <PromoVideo
            mint={coin.mint}
            image={coin.image}
            name={coin.name}
            symbol={coin.symbol}
            description={coin.description}
            priceUsd={live.priceUsd}
            mcapUsd={live.mcapUsd}
            siteUrl={siteUrl}
            example={ex}
          />
        )}
        <h3 className={s.shareHead}>{ex ? "Share this example" : `Share $${coin.symbol}'s website`}</h3>
        <div className={s.shareRow}>
          <a className={s.ghost} href={`https://wa.me/?text=${enc(`${shareText}: ${siteUrl}`)}`} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          <a className={s.ghost} href={`https://x.com/intent/post?text=${enc(shareText)}&url=${enc(siteUrl)}`} target="_blank" rel="noopener noreferrer">
            X
          </a>
          <a className={s.ghost} href={`https://t.me/share/url?url=${enc(siteUrl)}&text=${enc(shareText)}`} target="_blank" rel="noopener noreferrer">
            Telegram
          </a>
          <button type="button" className={s.ghost} onClick={() => copy("link", siteUrl)}>
            {copied === "link" ? "Link copied" : "Copy link"}
          </button>
        </div>
      </section>

      </>
      )}

      <GiantBuy coin={coin} buy={buy} />

      <footer className={s.foot}>
        <p>
          {ex ? (
            <>
              This is an example of the free website every coin launched on <a href={`${main}/`}>CreateCrypto</a> gets, made from its own launch
              details. It isn&apos;t ${coin.symbol}&apos;s official site.
            </>
          ) : (
            <>
              This website was made from ${coin.symbol}&apos;s launch details on <a href={`${main}/`}>CreateCrypto</a>.
            </>
          )}{" "}
          CreateCrypto doesn&apos;t vouch for any coin: memecoins are risky and can lose all their value.
        </p>
        <span className={s.design} title={`${design.names.layout} layout · ${design.names.light} lighting · ${design.names.palette} · ${design.names.type} type`}>
          🎲 Design #{design.n} of {DESIGN_COUNT.toLocaleString("en-US")}
          {ex ? "" : " · drawn by lucky draw"}
        </span>
        <a className={s.make} href={`${main}/?create=1`}>
          Launch your own coin, with a free website like this
        </a>
      </footer>
      {ex && (
        <div className={s.spin}>
          <span>
            #{design.n}: {design.names.layout} · {design.names.light} · {design.names.palette}
          </span>
          <button type="button" onClick={spin}>
            🎲 Lucky draw: another design
          </button>
        </div>
      )}
    </div>
  );
}
