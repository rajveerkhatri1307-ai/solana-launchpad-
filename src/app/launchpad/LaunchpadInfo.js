"use client";
import { useEffect, useState } from "react";

const Row = ({ k, v }) =>
  v ? (
    <div className="flex flex-col sm:flex-row sm:gap-4 py-2 border-b border-white/5">
      <div className="text-zinc-400 sm:w-48 shrink-0">{k}</div>
      <div className="font-mono text-zinc-100 break-all">{v}</div>
    </div>
  ) : null;

export default function LaunchpadInfo() {
  const [d, setD] = useState(null);
  useEffect(() => {
    fetch("/api/launchpad").then((r) => r.json()).then(setD).catch(() => setD({ error: "Could not load" }));
  }, []);
  return (
    <main className="max-w-4xl mx-auto px-4 py-10 text-sm text-zinc-200">
      <div className="flex items-center gap-3 mb-2">
        <img src="/logo.png" alt="CreateCrypto" width={44} height={44} className="rounded-xl" />
        <h1 className="text-2xl font-bold text-white">CreateCrypto launchpad</h1>
      </div>
      <p className="text-zinc-400 mb-6">
        Every coin launched on CreateCrypto is a Meteora Dynamic Bonding Curve pool created with the config below, and graduates
        to a Meteora DAMM v2 pool. Trading apps and trackers can use these addresses (or the JSON feed) to label the coins as
        CreateCrypto.
      </p>
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 mb-6">
        <Row k="Name" v="CreateCrypto" />
        <Row k="Website" v={d?.website} />
        <Row k="Logo" v={d?.logo} />
        <Row k="Mechanism" v="Meteora Dynamic Bonding Curve → DAMM v2" />
        <Row k="DBC program" v={d?.dbcProgram} />
        <Row k="Config address(es)" v={d?.configs?.length ? d.configs.join(", ") : d ? "Being set up" : "…"} />
        <Row k="Fee claimer" v={d?.feeClaimer} />
        <Row k="Leftover receiver" v={d?.leftoverReceiver} />
        <Row k="Coin link" v={d?.coinLink} />
        <Row k="JSON feed" v={d?.website ? `${d.website}/api/launchpad` : null} />
      </section>
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 mb-6">
        <h2 className="text-base font-semibold text-white mb-2">Coin facts</h2>
        <ul className="list-disc pl-5 space-y-1 text-zinc-300">
          <li>1,000,000,000 supply, 6 decimals, mint and freeze authority removed.</li>
          <li>Graduates automatically at about $10,000 market cap; graduated pool liquidity is locked permanently.</li>
          <li>Supply: about 66% bonding curve, 26% Meteora pool, 4% creator (locked until graduation), 3.69% platform.</li>
          <li>1% trading fee on the curve; name, ticker and logo in Metaplex metadata on IPFS.</li>
        </ul>
      </section>
      {d?.coins?.length > 0 && (
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <h2 className="text-base font-semibold text-white mb-2">Coins launched here</h2>
          <div className="divide-y divide-white/5">
            {d.coins.map((c) => (
              <a key={c.mint} href={`/?coin=${c.mint}`} className="flex items-center gap-3 py-2 hover:bg-white/5 rounded">
                {c.image ? <img src={`/api/logo-proxy?url=${encodeURIComponent(c.image)}&mint=${c.mint}`} alt="" width={28} height={28} className="rounded-full" /> : <span className="w-7 h-7 rounded-full bg-white/10" />}
                <span className="font-semibold text-white">{c.name || c.mint.slice(0, 6)}</span>
                <span className="text-zinc-400">${c.symbol || "?"}</span>
                <span className="ml-auto text-xs text-zinc-400">{c.graduated ? "Graduated" : `${Math.round(c.progress * 100)}% to graduation`}</span>
              </a>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
