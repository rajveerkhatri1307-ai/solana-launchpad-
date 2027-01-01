"use client";

// "Open in Phantom / Solflare": the coin's CreateCrypto page inside the wallet app's own browser, using the wallets'
// documented browse links (Phantom https://phantom.app/ul/browse/<url>?ref=<ref>, Solflare
// https://solflare.com/ul/v1/browse/<url>?ref=<ref>). There the site connects the wallet by itself (walletApp.js) and
// the coin is one tap from Buy; on a computer the link opens the wallet's page to install or open the app.
export function walletLinks(mint, site = "https://createcrypto.in") {
  const url = encodeURIComponent(`${site}/?coin=${mint}`);
  const ref = encodeURIComponent(site);
  return { phantom: `https://phantom.app/ul/browse/${url}?ref=${ref}`, solflare: `https://solflare.com/ul/v1/browse/${url}?ref=${ref}` };
}

export default function WalletOpen({ mint, compact = false, className = "" }) {
  if (!mint) return null;
  const l = walletLinks(mint);
  const btn = `inline-flex items-center justify-center gap-1.5 rounded-lg font-black ${compact ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-2 text-xs"}`;
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      <a href={l.phantom} target="_blank" rel="noreferrer" className={`${btn} bg-[#ab9ff2] text-[#1c1c33] hover:brightness-110`} title="Opens this coin inside Phantom's own browser">
        Open in Phantom
      </a>
      <a href={l.solflare} target="_blank" rel="noreferrer" className={`${btn} bg-[#fc7227] text-black hover:brightness-110`} title="Opens this coin inside Solflare's own browser">
        Open in Solflare
      </a>
    </div>
  );
}
