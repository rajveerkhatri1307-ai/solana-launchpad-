"use client";

// Coin page: the real post on X or Instagram the coin was made from (its makers put it in the coin's profile; the post
// robot checks it, /api/social?coin=). Drawn by X or Instagram itself. Nothing is shown when the coin has none.
import React, { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { ago } from "../WorldFeed";
import { postLink } from "../socialLinks";
import { XPost, InstaEmbed } from "./embeds";

export default function CoinPosts({ addr, chain = "solana", sym }) {
  const [got, setGot] = useState(null); // { of, posts }: always kept with the coin it belongs to
  const of = `${chain}:${addr}`;
  useEffect(() => {
    if (!addr) return undefined;
    let on = true;
    // the chart and the trade box go first
    const t = setTimeout(() => {
      fetch(`/api/social?coin=${encodeURIComponent(addr)}&chain=${encodeURIComponent(chain)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => on && Array.isArray(j?.posts) && setGot({ of, posts: j.posts }))
        .catch(() => {});
    }, 2500);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [addr, chain, of]);
  const posts = got?.of === of ? got.posts : [];
  if (!posts.length) return null;
  return (
    <section className="bg-[#06100b] border border-emerald-900/60 rounded-2xl p-3.5">
      <h3 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-200/80 mb-2.5">
        <Sparkles className="w-3.5 h-3.5 text-emerald-400" /> The post behind {sym ? `$${sym}` : "this coin"}
      </h3>
      <div className="space-y-2.5">
        {posts.slice(0, 2).map((p) => (
          <div key={p.key} className="rounded-xl overflow-hidden border border-emerald-900/50 bg-[#030806]">
            {p.k === "x" ? <XPost post={p} /> : <InstaEmbed link={postLink(p)} />}
            <p className="px-3 py-1.5 text-[11px] text-emerald-200/55 border-t border-emerald-900/40">
              {p.n > 1 ? `${p.n} coins were made from this post` : `Posted ${p.at ? `${ago(p.at)} ago` : "earlier"}`}. Its writer may have nothing to do with the coin.
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
