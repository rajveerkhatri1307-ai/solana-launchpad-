"use client";

import React, { useState } from "react";
import { FileJson, Search } from "lucide-react";

export default function TokenMetadataViewer() {
  const [uri, setUri] = useState("");
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadMeta = async (e) => {
    e.preventDefault();
    if (!uri.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(uri.trim());
      setMeta(await res.json());
    } catch {
      alert("Could not load metadata JSON—check the IPFS URI.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="my-8 rounded-2xl bg-[#07150f] border border-emerald-800/60 p-6 text-xs">
      <div className="flex items-center gap-2 text-emerald-400 font-black text-sm mb-3">
        <FileJson className="w-4 h-4" /> IPFS METADATA & LOGO VERIFIER
      </div>
      <form onSubmit={loadMeta} className="flex flex-col sm:flex-row gap-2.5 mb-3">
        <input value={uri} onChange={(e) => setUri(e.target.value)} placeholder="Paste Pinata / IPFS Metadata URI..." className="flex-1 bg-[#040a07] border border-emerald-900/70 rounded-xl px-4 py-2.5 text-white outline-none" />
        <button type="submit" disabled={loading} className="inline-flex items-center justify-center gap-1.5 bg-emerald-500 text-black font-black px-5 py-2.5 rounded-xl">
          <Search className="w-3.5 h-3.5" /> {loading ? "Loading..." : "Verify URI"}
        </button>
      </form>
      {meta && (
        <div className="flex items-center gap-4 bg-[#040a07] border border-emerald-900/60 rounded-xl p-3">
          {meta.image && <img src={meta.image} alt={meta.name} className="w-12 h-12 rounded-lg object-cover border border-emerald-500/40" />}
          <div>
            <b className="text-white block">{meta.name} (${meta.symbol})</b>
            <span className="text-emerald-200/70">{meta.description || "No description"}</span>
          </div>
        </div>
      )}
    </div>
  );
}
