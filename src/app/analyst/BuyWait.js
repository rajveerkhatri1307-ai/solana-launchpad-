"use client";

// "Buying or selling in the next day: now, or wait for a level?" (analyst/levels.js + levelModel.json). Each answer
// shows the level, the chance it is touched within 24 hours and what really happened in past cases like now; where
// the past shows no reliable edge it says so. Timing help for a trade already decided, never a forecast.
import { Clock, ShoppingCart, HandCoins } from "lucide-react";
import { AlertBtn } from "./ReportTools";
import { useMoney } from "./common";

const day = (t) => new Date(t * 1000).toLocaleDateString([], { day: "numeric", month: "short" });

function Side({ kind, s, price, coin, onAddAlert, m, where }) {
  const buy = kind === "buy";
  const r = s.rec;
  const gap = Math.abs((s.at / price - 1) * 100);
  const lean = s.act !== "either" && !s.sure ? "Leans: " : "";
  const big = s.act === "wait" ? `${lean}wait for ${m.fmt(s.at)}` : s.act === "now" ? `${lean}${buy ? "buy" : "sell"} now` : "No edge either way";
  const tone = s.act === "either" ? "text-white" : buy ? "text-emerald-300" : "text-red-300";
  const lvl = s.swing ? `a price ${coin.sym} turned at on ${day(s.swing.t)}` : buy ? "its typical daily dip" : "its typical daily rise";
  const fill = s.fill != null ? (s.fill >= 99 ? "very likely" : s.fill < 1 ? "under 1%" : `about ${Math.round(s.fill)}%`) : null;
  const pct = r ? Math.abs(r.mean).toFixed(2) : null;
  let why;
  if (!r) why = "There is no past record for cases like now.";
  else if (s.act === "wait")
    why = `In past cases like now (${where}), waiting for this level got a price ${pct}% better on average than ${buy ? "buying" : "selling"} at once, counting the times it never got there.${s.sure ? " Every year agreed." : " Every year agreed, but the gap is small enough that it could still be luck."}`;
  else if (s.act === "now")
    why = `In past cases like now (${where}), waiting for ${m.fmt(s.at)} came out ${pct}% worse on average: the price more often ${buy ? "ran up without coming back" : "fell without coming back"}.${s.sure ? " Every year agreed." : " Every year agreed, but the gap is small enough that it could still be luck."}`;
  else why = `In past cases like now (${where}), ${buy ? "buying" : "selling"} at once or at ${m.fmt(s.at)} came out about the same (the years didn't agree).`;
  const Icon = buy ? ShoppingCart : HandCoins;
  return (
    <div className="rounded-xl border border-emerald-900/60 bg-[#040a07] p-3 min-w-0">
      <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-emerald-200/55">
        <Icon className="w-3.5 h-3.5" /> If you are {buy ? "buying" : "selling"}
      </p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <p className={`text-[19px] sm:text-[21px] font-black leading-tight tabular-nums ${tone}`}>{big.charAt(0).toUpperCase() + big.slice(1)}</p>
        <AlertBtn coin={coin} target={s.at} price={price} onAddAlert={onAddAlert} label={m.fmt(s.at)} />
      </div>
      <p className="mt-1 text-[12.5px] text-emerald-100/75 leading-snug">
        {buy ? "Buy" : "Sell"} level <b className="text-white">{m.fmt(s.at)}</b> ({gap.toFixed(gap < 1 ? 2 : 1)}% {buy ? "below" : "above"} now, {lvl})
        {fill ? `: ${fill} chance it gets there within 24 hours.` : "."}
      </p>
      <p className="mt-1.5 text-[12px] text-emerald-100/60 leading-snug">{why}</p>
      {r && (
        <p className="mt-1 text-[11px] text-emerald-200/45">
          {r.n.toLocaleString("en-US")} past cases, filled {Math.round(r.fill)}% of the time · by year {r.years.map((y) => `${y >= 0 ? "+" : ""}${y.toFixed(2)}%`).join(" / ")}
        </p>
      )}
    </div>
  );
}

export default function BuyWait({ rep, coin, onAddAlert }) {
  const m = useMoney();
  const p = rep.a?.plan;
  const price = rep.a?.price;
  if (!p || !(price > 0)) return null;
  const away = Math.abs(p.trend * 100);
  const where = `price ${away.toFixed(1)}% ${p.trend >= 0 ? "above" : "under"} its 20-day average`;
  const meta = p.model || {};
  const years = meta.files?.length ? `${meta.files[0].from.slice(0, 4)} to ${meta.files.at(-1).to.slice(0, 4)}` : "three years";
  return (
    <div className="mt-4">
      <p className="flex items-center gap-1.5 text-[13px] font-black text-white">
        <Clock className="w-4 h-4 text-emerald-400" /> Buy now or wait? Sell now or wait? The next 24 hours
      </p>
      <p className="mt-0.5 text-[12px] text-emerald-100/60">
        {rep.sym}&apos;s price is {away.toFixed(1)}% {p.trend >= 0 ? "above" : "under"} its 20-day average. For someone who has already decided to trade, this is what worked better in past cases like that.
      </p>
      <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-3">
        <Side kind="buy" s={p.buy} price={price} coin={coin} onAddAlert={onAddAlert} m={m} where={where} />
        <Side kind="sell" s={p.sell} price={price} coin={coin} onAddAlert={onAddAlert} m={m} where={where} />
      </div>
      <p className="mt-2 text-[11px] text-emerald-200/45 leading-snug">
        Tested on {meta.coins || 30} big coins over {years} ({(meta.cases || 0).toLocaleString("en-US")} moments, a falling, a mixed and a rising market), only with candles from before each moment. The edges are
        a fraction of a percent: they help with timing a trade, they don&apos;t say where the price is going, and the past is never a promise.
      </p>
    </div>
  );
}
