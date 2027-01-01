"use client";
// The coin website's other pages (site/[slug]/[page]): Chart & trades, Supply, Holders, How to buy and Video. Every figure is
// real: the coin's launch settings on-chain (supply split, graduation), its live quote, its real trades and candles, its top
// holders read on-chain and Jupiter's count of them. Where a source has nothing yet the page says so; nothing is estimated.
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { money } from "../currency";
import { fmtPct } from "../pctFormat";
import { walletLinks } from "../WalletOpen";
import { CREATOR_FEE_SPLIT_PCT, CREATOR_SHARE_PCT, CURVE_SUPPLY, GRADUATION_MCAP_USD, START_MCAP_USD, TRADE_FEE_PCT, TREASURY_SHARE_PCT } from "../curveFacts";
import CoinVideo from "./CoinVideo";
import PromoVideo from "./PromoVideo";
import s from "./site.module.css";

const SiteCandles = dynamic(() => import("./SiteCandles"), { ssr: false, loading: () => <div className={s.candleWrap}><p className={s.emptyNote}>Loading the chart…</p></div> });

export const PAGES = [
  ["", "Home"],
  ["chart", "Chart"],
  ["supply", "Supply"],
  ["holders", "Holders"],
  ["buy", "How to buy"],
  ["video", "Video"],
];

const short = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");
const ago = (t) => {
  const d = Math.max(1, Math.floor(Date.now() / 1000 - t));
  return d < 60 ? `${d}s` : d < 3600 ? `${Math.floor(d / 60)}m` : d < 86400 ? `${Math.floor(d / 3600)}h` : `${Math.floor(d / 86400)}d`;
};
const coinsTxt = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n >= 1 ? n.toFixed(0) : n.toPrecision(3));

/** The page row under the header: every page of the coin's website, the one open marked. */
export function PageTabs({ base, page }) {
  return (
    <nav className={s.pageTabs} aria-label="Pages">
      {PAGES.map(([k, label]) => (
        <a key={k || "home"} href={k ? `${base}/${k}` : base || "/"} className={page === k ? s.pageOn : ""} aria-current={page === k ? "page" : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}

/** A compact top for the pages other than Home: logo, name, live price and Buy. */
export function PageHead({ coin, logo, live, mounted, buy, title, line }) {
  const young = live.born && Date.now() - live.born < 86400000;
  return (
    <section className={s.pageHead}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logo} alt="" width={64} height={64} className={s.pageLogo} />
      <div className={s.pageTitle}>
        <p className={s.eyebrow}>
          <span className={s.dot} /> {coin.name} · ${coin.symbol}
        </p>
        <h1>{title}</h1>
        {line && <p className={s.pageLine}>{line}</p>}
      </div>
      <div className={s.pagePrice}>
        <b>{mounted && live.priceUsd > 0 ? money(live.priceUsd, { price: true }) : "—"}</b>
        {mounted && live.change24 != null && (
          <i className={live.change24 >= 0 ? s.up : s.down}>
            {fmtPct(live.change24)} {young ? "since launch" : "24h"}
          </i>
        )}
        {!coin.hiddenWhy && (
          <a className={s.barBuy} href={buy}>
            Buy ${coin.symbol}
          </a>
        )}
      </div>
    </section>
  );
}

// ---------- Chart & trades ----------

function useTrades(coin) {
  const [trades, setTrades] = useState(null);
  const pool = coin.dammPool || coin.pool || "";
  useEffect(() => {
    let stop = false;
    const read = async () => {
      try {
        const r = await fetch(`/api/live-trades?${new URLSearchParams({ mint: coin.mint, pool })}`, { cache: "no-store" });
        const d = r.ok ? await r.json() : null;
        if (!stop && Array.isArray(d?.trades)) setTrades(d.trades.filter((t) => t && t.price > 0).slice(0, 40));
      } catch {
        if (!stop) setTrades((t) => t || []);
      }
    };
    read();
    const id = setInterval(read, 8000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [coin.mint, pool]);
  return trades;
}

export function ChartPage({ coin, mounted }) {
  const trades = useTrades(coin);
  const buys = (trades || []).filter((t) => t.side === "BUY");
  const sells = (trades || []).filter((t) => t.side === "SELL");
  const vol = (list) => list.reduce((a, t) => a + (Number(t.usd) || 0), 0);
  const bv = vol(buys), sv = vol(sells);
  const share = bv + sv > 0 ? bv / (bv + sv) : null;
  return (
    <>
      <section className={`${s.section} ${s.rv}`}>
        <SiteCandles coin={coin} mounted={mounted} trades={trades} />
      </section>
      <section className={`${s.section} ${s.rv}`}>
        <div className={s.chartHead}>
          <h2>Latest trades</h2>
          <span className={s.chartSub}>real swaps on Solana, every 8 seconds</span>
        </div>
        {share != null && mounted && (
          <div className={s.pressure} title="Share of the money in the trades shown that bought">
            <div className={s.pressureBar}>
              <i style={{ transform: `scaleX(${share})` }} />
            </div>
            <span>
              <b className={s.up}>{Math.round(share * 100)}% bought</b> · {money(bv, { short: true })} in {buys.length} buys, {money(sv, { short: true })} in {sells.length} sells
            </span>
          </div>
        )}
        {trades === null ? (
          <p className={s.emptyNote}>Reading its real trades…</p>
        ) : !trades.length ? (
          <p className={s.emptyNote}>No trades yet. The first buys and sells show here as they happen.</p>
        ) : (
          <div className={s.tape} role="table" aria-label="Latest trades">
            <div className={`${s.tapeRow} ${s.tapeHead}`} role="row">
              <span>Age</span>
              <span>Side</span>
              <span>Amount</span>
              <span>${coin.symbol}</span>
              <span>Price</span>
              <span />
            </div>
            {trades.map((t, i) => (
              <div key={`${t.sig}-${i}`} className={`${s.tapeRow} ${t.side === "BUY" ? s.tapeBuy : s.tapeSell}`} role="row">
                <span>{t.time ? ago(t.time) : "—"}</span>
                <span className={t.side === "BUY" ? s.up : s.down}>{t.side === "BUY" ? "Buy" : "Sell"}</span>
                <span>{mounted && t.usd > 0 ? money(t.usd) : "—"}</span>
                <span>{t.tokens > 0 ? coinsTxt(t.tokens) : "—"}</span>
                <span>{mounted ? money(t.price, { price: true }) : ""}</span>
                <span>
                  {/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(t.sig || "") && (
                    <a href={`https://solscan.io/tx/${t.sig}`} target="_blank" rel="noopener noreferrer" title="See this trade on Solscan">
                      ↗
                    </a>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

// ---------- Supply ----------

export function SupplyPage({ coin, live, mounted }) {
  const total = coin.supply || CURVE_SUPPLY;
  const sp = coin.split;
  const rows = sp
    ? [
        ["Sold on the bonding curve", sp.curve, "Bought by anyone from the curve, at the curve's price"],
        ["Added to the Meteora pool at graduation", sp.pool, "Paired with the SOL raised; the pool's liquidity is locked for ever"],
        [`Creator (${CREATOR_SHARE_PCT}%)`, sp.creator, "Locked until the coin graduates, then released to the creator"],
        [`CreateCrypto (${TREASURY_SHARE_PCT}%)`, sp.platform, "Can be withdrawn only after graduation"],
      ].filter((r) => r[1] > 0)
    : [];
  const pct = live.progress != null ? Math.min(1, Math.max(0, live.progress)) : null;
  return (
    <>
      <section className={`${s.section} ${s.rv}`}>
        <h2>Who holds the {coinsTxt(total)} coins</h2>
        <p className={s.lead}>Read from the coin&apos;s launch settings on Solana. They were fixed when it launched and nobody can change them.</p>
        {rows.length ? (
          <div className={s.split}>
            {rows.map(([label, n, note], i) => {
              const share = n / total;
              return (
                <div key={label} className={`${s.splitRow} ${s.rv}`} style={{ "--d": `${i * 80}ms` }}>
                  <div className={s.splitTop}>
                    <b>{label}</b>
                    <span>
                      {(share * 100).toFixed(share < 0.1 ? 2 : 1)}% · {coinsTxt(n)} coins
                    </span>
                  </div>
                  <div className={s.splitBar}>
                    <i style={{ transform: `scaleX(${share})` }} />
                  </div>
                  <p>{note}</p>
                </div>
              );
            })}
          </div>
        ) : (
          <p className={s.emptyNote}>The launch settings couldn&apos;t be read just now.</p>
        )}
      </section>
      <section className={`${s.stats} ${s.rv}`}>
        <div className={`${s.stat} ${s.wide}`}>
          <span>{live.graduated ? "Graduated" : "Bonding curve"}</span>
          {live.graduated ? (
            <>
              <b>Trading in its Meteora pool</b>
              <i>Liquidity locked for ever</i>
            </>
          ) : pct != null ? (
            <>
              <b>{Math.round(pct * 100)}% to graduation</b>
              <div className={s.track}>
                <div className={s.fill} style={{ transform: `scaleX(${pct})` }} />
              </div>
              {live.solRaised != null && live.solToGraduate > 0 && (
                <i>
                  {live.solRaised.toFixed(2)} of {live.solToGraduate.toFixed(2)} SOL raised · graduates at about {mounted ? money(GRADUATION_MCAP_USD, { digits: 0 }) : "—"} market cap
                </i>
              )}
            </>
          ) : (
            <b>—</b>
          )}
        </div>
        <div className={s.stat}>
          <span>Market cap</span>
          <b>{mounted && live.mcapUsd > 0 ? money(live.mcapUsd, { short: true }) : "—"}</b>
          <i>Started at about {mounted ? money(START_MCAP_USD, { digits: 0 }) : "—"}</i>
        </div>
        <div className={s.stat}>
          <span>Trading fee</span>
          <b>{TRADE_FEE_PCT}%</b>
          <i>
            Shared {CREATOR_FEE_SPLIT_PCT}/{100 - CREATOR_FEE_SPLIT_PCT} by the creator and CreateCrypto, after Meteora&apos;s share
          </i>
        </div>
      </section>
      <section className={`${s.section} ${s.rv}`}>
        <h2>Fixed on-chain</h2>
        <ul className={s.checks}>
          <li>No one can make more coins (mint authority switched off).</li>
          <li>No one can freeze anyone&apos;s coins (freeze authority switched off).</li>
          <li>Its name, ticker and logo can&apos;t be changed.</li>
          <li>At graduation the pool&apos;s liquidity is locked for ever.</li>
        </ul>
        <div className={s.verify}>
          <span>Check it yourself:</span>
          <a href={`https://solscan.io/token/${coin.mint}`} target="_blank" rel="noopener noreferrer">Solscan</a>
          <a href={`https://rugcheck.xyz/tokens/${coin.mint}`} target="_blank" rel="noopener noreferrer">RugCheck</a>
          <a href={`https://jup.ag/tokens/${coin.mint}`} target="_blank" rel="noopener noreferrer">Jupiter</a>
        </div>
      </section>
    </>
  );
}

// ---------- Holders ----------

function useHolders(coin) {
  const [list, setList] = useState(null);
  const [jup, setJup] = useState(null);
  useEffect(() => {
    let stop = false;
    const read = async () => {
      const [a, j] = await Promise.all([
        fetch(`/api/analyzer?mint=${coin.mint}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${coin.mint}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      if (stop) return;
      const hs = a?.safety?.holders;
      setList(Array.isArray(hs) ? hs.filter((h) => h && h.pct > 0) : []);
      const t = (Array.isArray(j) ? j : []).find((x) => x?.id === coin.mint);
      if (t) setJup({ count: t.holderCount ?? null, top: t.audit?.topHoldersPercentage ?? null });
    };
    read();
    const id = setInterval(read, 60_000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [coin.mint]);
  return { list, jup };
}

export function HoldersPage({ coin }) {
  const { list, jup } = useHolders(coin);
  const vault = coin.baseVault || "";
  const rows = useMemo(
    () =>
      (list || []).map((h) => ({
        ...h,
        label: h.account === vault ? "Bonding curve (coins not sold yet)" : h.owner === coin.creator ? "Creator" : h.name || "",
        curve: h.account === vault,
      })),
    [list, vault, coin.creator]
  );
  const max = rows.reduce((m, h) => Math.max(m, h.pct), 0) || 1;
  const wallets = rows.filter((h) => !h.curve);
  const top10 = wallets.slice(0, 10).reduce((a, h) => a + h.pct, 0);
  return (
    <>
      <section className={`${s.stats} ${s.rv}`}>
        <div className={s.stat}>
          <span>Holders</span>
          <b>{jup?.count != null ? jup.count.toLocaleString("en-US") : "—"}</b>
          <i>wallets holding ${coin.symbol} (Jupiter)</i>
        </div>
        <div className={s.stat}>
          <span>Top 10 wallets</span>
          <b>{wallets.length ? `${top10.toFixed(1)}%` : jup?.top != null ? `${Number(jup.top).toFixed(1)}%` : "—"}</b>
          <i>of all coins, the bonding curve left out</i>
        </div>
      </section>
      <section className={`${s.section} ${s.rv}`}>
        <h2>Biggest holders</h2>
        <p className={s.lead}>Read on-chain. Names are only ones their owners gave themselves in public (a .sol name or a pump.fun profile).</p>
        {list === null ? (
          <p className={s.emptyNote}>Reading its holders on Solana…</p>
        ) : !rows.length ? (
          <p className={s.emptyNote}>Solana&apos;s servers didn&apos;t give the holder list just now. It is read again every minute.</p>
        ) : (
          <div className={s.holders}>
            {rows.map((h, i) => (
              <div key={h.account || h.owner || i} className={s.holder} title={`${h.owner} · ${h.pct.toFixed(3)}%`}>
                <span className={s.holderN}>{i + 1}</span>
                <span className={s.holderWho}>
                  <b>{h.label || short(h.owner)}</b>
                  {h.label && <em>{short(h.owner)}</em>}
                </span>
                <span className={s.holderBar}>
                  <i style={{ transform: `scaleX(${h.pct / max})` }} className={h.curve ? s.holderCurve : ""} />
                </span>
                <span className={s.holderPct}>{h.pct.toFixed(h.pct < 1 ? 2 : 1)}%</span>
                <a href={`https://solscan.io/account/${h.owner}`} target="_blank" rel="noopener noreferrer" aria-label="See this wallet on Solscan">
                  ↗
                </a>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

// ---------- How to buy ----------

export function BuyPage({ coin, live, buy, mounted, siteUrl }) {
  const origin = (() => {
    try {
      return new URL(siteUrl).origin;
    } catch {
      return "https://createcrypto.in";
    }
  })();
  const links = walletLinks(coin.mint, origin);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(coin.mint);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {}
  };
  return (
    <>
      <section className={`${s.section} ${s.rv}`}>
        <div className={s.howTo}>
          <div className={s.howStep}>
            <em>1</em>
            <div>
              <h3>Get a Solana wallet</h3>
              <p>Phantom or Solflare on your phone (free, from the App Store or Play Store). Write down its recovery words on paper and never type them into any website.</p>
              <div className={s.howBtns}>
                <a href={links.phantom} target="_blank" rel="noopener noreferrer" className={s.ghost}>
                  Open in Phantom
                </a>
                <a href={links.solflare} target="_blank" rel="noopener noreferrer" className={s.ghost}>
                  Open in Solflare
                </a>
              </div>
              <p className={s.howNote}>On a phone these open ${coin.symbol} inside the wallet app, already connected.</p>
            </div>
          </div>
          <div className={s.howStep}>
            <em>2</em>
            <div>
              <h3>Put a little SOL in it</h3>
              <p>Buy SOL in the wallet app or on an exchange and send it to your wallet&apos;s address. A buy also costs a small Solana network fee, well under a rupee.</p>
            </div>
          </div>
          <div className={s.howStep}>
            <em>3</em>
            <div>
              <h3>Buy ${coin.symbol} on CreateCrypto</h3>
              <p>
                Tap Buy, type an amount and confirm in your wallet. You see the exact price before you sign; your wallet signs the trade and nobody else holds your money. CreateCrypto
                charges 0% brokerage.
              </p>
              {!coin.hiddenWhy && (
                <a className={s.buy} href={buy}>
                  Buy ${coin.symbol}
                  {mounted && live.priceUsd > 0 ? ` · ${money(live.priceUsd, { price: true })}` : ""}
                </a>
              )}
            </div>
          </div>
        </div>
      </section>
      <section className={`${s.section} ${s.rv}`}>
        <h2>Its address</h2>
        <p className={s.lead}>Many coins copy a name. This is the only real ${coin.symbol} on this website: check the address matches before you buy anywhere.</p>
        <button type="button" className={s.caBig} onClick={copy}>
          <span>{coin.mint}</span>
          <b>{copied ? "Copied" : "Copy"}</b>
        </button>
        <p className={s.smallNote}>Memecoins are risky: a coin can lose all its value. Only buy what you can afford to lose.</p>
      </section>
    </>
  );
}

// ---------- Video ----------

export function VideoPage({ coin, live, mounted, siteUrl, shareText, onCols, cols }) {
  const ex = Boolean(coin.example);
  const enc = encodeURIComponent;
  return (
    <>
      <section className={`${s.section} ${s.rv}`}>
        <h2>{`$${coin.symbol} promo video`}</h2>
        <p className={s.lead}>
          A 15-second promo written from {ex ? "a coin's" : `$${coin.symbol}'s`} launch details and live figures. Play it, jump between scenes, pick vertical (Reels, Shorts,
          Status) or square (X), save it as an MP4 and post it with the script.
        </p>
        {mounted && (
          <PromoVideo mint={coin.mint} image={coin.image} name={coin.name} symbol={coin.symbol} description={coin.description} priceUsd={live.priceUsd} mcapUsd={live.mcapUsd} siteUrl={siteUrl} example={ex} />
        )}
      </section>
      <section className={`${s.section} ${s.rv}`}>
        <h2>Its logo, alive</h2>
        <p className={s.lead}>A 6-second loop of the logo for a profile picture or a status. Make the video and download it.</p>
        <div className={s.videoSolo}>
          <CoinVideo mint={coin.mint} image={coin.image} name={coin.name} symbol={coin.symbol} onColors={onCols} colors={cols} shareText={`${shareText}: ${siteUrl}`} tag={ex ? "Example website on CreateCrypto" : undefined} />
        </div>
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
        </div>
      </section>
    </>
  );
}
