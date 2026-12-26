"use client";

// The price outlook of one big coin: how far the price really went from days like today, for 1 day to 1 year. The
// engine (api/marketBrain.js) learned it from 648 coins' full daily history and was checked on past dates it had
// never seen. The ranges are the reliable part; up or down is close to a coin toss, and is shown as exactly that.
import { useMemo, useState } from "react";
import { LineChart } from "../vizKit";
import { Panel, Seg, Move, Table, Td, Tr, Wait, Nothing } from "../hub/ui";
import TokenLogo from "../TokenLogo";
import { DAY, SPAN, MoneySeg, signed, dateOf, useMoney, useOutlook } from "./common";

export function Fan({ o, days, height = 280 }) {
  const m = useMoney();
  const { series, bands, now } = useMemo(() => {
    const now = (o.day + 1) * DAY;
    const hs = o.horizons.filter((h) => h.h <= days);
    const at = (h, j) => o.close * (1 + h.q[j] / 100);
    const start = { t: now, lo: o.close, hi: o.close };
    const band = (name, a, b, opacity) => ({ name, opacity, points: [start, ...hs.map((h) => ({ t: now + h.h * DAY, lo: at(h, a), hi: at(h, b) }))] });
    return {
      now,
      series: [
        { name: "Real price", points: o.past.slice(-Math.max(45, Math.min(120, days))).map(([d, c]) => ({ t: (d + 1) * DAY, v: c })) },
        { name: "Middle past case", dash: true, points: [{ t: now, v: o.close }, ...hs.map((h) => ({ t: now + h.h * DAY, v: at(h, 2) }))] },
      ],
      bands: [band("8 in 10 cases", 0, 4, 0.13), band("Half of the cases", 1, 3, 0.2)],
    };
  }, [o, days]);
  return <LineChart series={series} bands={bands} split={now} splitName="last close" height={height} fmt={m.about} log={days >= 180} label={`${o.name}: price range over the next ${SPAN[days]}`} />;
}

export default function Outlook({ id, name, sym, price }) {
  const { data: o, err } = useOutlook(id);
  const [days, setDays] = useState(30);
  const [more, setMore] = useState(false);
  const m = useMoney();
  if (!id || (err && !o))
    return (
      <Panel title="Price outlook">
        <Nothing>{sym} has no long daily history on the exchanges we follow yet, so there is no tested outlook for it.</Nothing>
      </Panel>
    );
  if (!o) return <Panel title="Price outlook"><Wait h={260} text="Reading this coin's history…" /></Panel>;
  const h = o.horizons.find((x) => x.h === days);
  const rec = Object.fromEntries((o.record?.h || []).map((x) => [x.h, x]));
  const own = Object.fromEntries((o.own || []).map((x) => [x.h, x]));
  const at = (q) => m.about(o.close * (1 + q / 100));
  const strong = o.rank?.[30] && o.rankOf ? o.rank[30] / o.rankOf : null;
  return (
    <Panel
      title={`${name || o.name} long term: weeks to a year`}
      note={`From the last daily close (${m.fmt(o.close)}, ${dateOf(o.day * 86400)})${price > 0 ? `; the price now is ${m.fmt(price)}` : ""}. Learned from ${o.record.coins} coins' full daily history (${o.record.candles.toLocaleString("en-US")} days of prices) and checked on past dates it had never seen.`}
      right={
        <>
          <Seg label="How far ahead" value={String(days)} onChange={(v) => setDays(Number(v))} options={[["7", "1 week"], ["30", "1 month"], ["90", "3 months"], ["180", "6 months"], ["365", "1 year"]]} />
          <MoneySeg />
        </>
      }
    >
      <p className="text-[15px] sm:text-[17px] font-bold text-white leading-snug mb-3">
        In 8 of 10 past cases like today, the price {SPAN[days]} later was between <span className="text-emerald-300">{at(h.q[0])}</span> and <span className="text-emerald-300">{at(h.q[4])}</span>.
        <span className="block text-[12.5px] font-medium text-emerald-100/65 mt-1">
          Middle case {at(h.q[2])} ({signed(h.q[2])}).
          {rec[days] ? ` On past dates this range held ${rec[days].in8}% of the time.` : ""}
          {strong != null ? ` Strength: #${o.rank[30]} of ${o.rankOf} big coins for the next month${strong <= 0.2 ? " (strongest fifth)" : strong >= 0.8 ? " (weakest fifth)" : ""}.` : ""}
        </span>
      </p>
      <Fan o={o} days={days} />
      <div className="mt-3">
        <Table min={680} head={[["When"], ["1 in 10 lower than", "r"], ["Middle case", "r"], ["1 in 10 higher than", "r"], ["Chance of being higher", "r"], ["Range held in tests", "r"], [`${sym}'s own past`, "r"]]}>
          {o.horizons.filter((x) => x.h >= 7).map((x) => (
            <Tr key={x.h}>
              <Td><b className="text-white">{SPAN[x.h]}</b></Td>
              <Td r>{at(x.q[0])} <span className="text-emerald-200/50">{signed(x.q[0])}</span></Td>
              <Td r><b className="text-white">{at(x.q[2])}</b> <span className="text-emerald-200/50">{signed(x.q[2])}</span></Td>
              <Td r>{at(x.q[4])} <span className="text-emerald-200/50">{signed(x.q[4])}</span></Td>
              <Td r>{x.up != null ? `${x.up}%` : <span className="text-emerald-200/45" title="Too close to a coin toss this far ahead to show as a chance">not shown</span>}</Td>
              <Td r>{rec[x.h] ? `${rec[x.h].in8}%` : "—"}</Td>
              <Td r>{own[x.h] ? <span title={`${own[x.h].n.toLocaleString("en-US")} past stretches`}>{own[x.h].up}% higher, middle {signed(own[x.h].mid)}</span> : "—"}</Td>
            </Tr>
          ))}
        </Table>
      </div>
      <p className="text-[12px] text-emerald-100/60 mt-2 leading-snug">
        How to use it: the range is the reliable part. Up or down is close to a coin toss ({rec[1]?.right}% right for 1 day), so treat the middle line as a guess and the range as the size of the move to be ready for.
      </p>
      <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="mt-2 text-[12.5px] font-bold text-emerald-300 hover:text-white underline underline-offset-2">
        {more ? "Hide the past days most like today" : "See the past days most like today, in any coin"}
      </button>
      {more && o.like && (
        <div className="mt-2">
          <p className="text-[12.5px] text-emerald-100/75 mb-2">
            {o.like.stat.map((s) => `${SPAN[s.h]} later ${s.up}% were higher (middle ${signed(s.mid)})`).join(" · ")}. From the {o.like.n} closest of {o.like.looked.toLocaleString("en-US")} past days.
          </p>
          <Table min={560} head={[["Coin"], ["Day"], ["Price then", "r"], ["1 week later", "r"], ["1 month later", "r"], ["3 months later", "r"]]}>
            {o.like.list.slice(0, 12).map((x) => (
              <Tr key={`${x.id}${x.day}`}>
                <Td>
                  <span className="flex items-center gap-2">
                    <TokenLogo src={x.img} mint={x.id} symbol={x.sym} sizeClass="w-5 h-5" /> <b className="text-white">{x.sym}</b>
                  </span>
                </Td>
                <Td>{dateOf(x.day * 86400)}</Td>
                <Td r>{m.fmt(x.close)}</Td>
                {[0, 1, 2].map((i) => (
                  <Td r key={i}>{x.r[i] == null ? "—" : <Move v={x.r[i]} />}</Td>
                ))}
              </Tr>
            ))}
          </Table>
        </div>
      )}
    </Panel>
  );
}
