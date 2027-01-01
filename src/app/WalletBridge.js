"use client";

import React, { memo, useEffect, useMemo, useState } from "react";
import { ConnectionProvider, WalletProvider, useWallet, useConnection } from "@solana/wallet-adapter-react";
import { rpcFetch, patchConfirm } from "./rpcFallback";
import { clusterApiUrl } from "@solana/web3.js";
import "./walletAdapter.css";
import WalletPickerModal from "./WalletPickerModal";
import { walletApp } from "./walletApp";

// The real wallet connection (WalletContextProvider.js loads it right after the first screen). It runs the
// wallet library and hands what it knows up to the site's own contexts, so the page itself is never wrapped
// again (that would draw every section anew).
//
// Wallets that support Wallet Standard (Phantom, Solflare, Backpack, OKX, Magic Eden, Glow, Bitget, Binance,
// Exodus, ...) are detected automatically when installed. The adapters below add wallets that still need one;
// duplicates of a Standard wallet are dropped by the provider. They load a moment later still.
let adaptersJob = null;
const loadAdapters = () =>
  (adaptersJob ||= import("@solana/wallet-adapter-wallets").then((w) => [
    new w.PhantomWalletAdapter(),
    new w.SolflareWalletAdapter(),
    new w.CoinbaseWalletAdapter(),
    new w.TrustWalletAdapter(),
    new w.LedgerWalletAdapter(),
    new w.Coin98WalletAdapter(),
    new w.BitKeepWalletAdapter(),
    new w.SafePalWalletAdapter(),
    new w.TokenPocketWalletAdapter(),
    new w.MathWalletAdapter(),
    new w.NightlyWalletAdapter(),
  ]));
const NO_WALLETS = [];

// the site's RPC first, the free public servers when it refuses (out of its allowance, rate limit, refused key)
const RPC_CONFIG = { commitment: "confirmed", fetch: rpcFetch };

function Report({ onWallet, onConnection }) {
  const wallet = useWallet();
  const connection = useConnection();
  // confirmations by asking, through the same fallback as every request (rpcFallback.js)
  patchConfirm(connection?.connection);
  useEffect(() => onWallet(wallet), [wallet, onWallet]);
  useEffect(() => onConnection(connection), [connection, onConnection]);
  return null;
}

// Inside a wallet app's own browser the visitor came from that wallet: select it, and the provider's autoConnect asks
// it to connect (its own approval the first time, silent after). Once per page load, so a visitor who disconnects
// stays disconnected.
let picked = false;
function PickWalletApp() {
  const { wallets, wallet, select, connected, connecting } = useWallet();
  useEffect(() => {
    if (picked || wallet || connected || connecting) return;
    const app = walletApp();
    if (!app) return;
    const ok = (x) => x.readyState === "Installed" || x.readyState === "Loadable";
    const hit =
      wallets.find((x) => x.adapter.name === app && ok(x)) ||
      wallets.find((x) => x.readyState === "Installed" && !/mobile wallet adapter/i.test(x.adapter.name));
    if (!hit) return;
    picked = true;
    select(hit.adapter.name);
  }, [wallets, wallet, select, connected, connecting]);
  return null;
}

function WalletBridge({ onWallet, onConnection, pickerOpen, closePicker }) {
  const endpoint = useMemo(() => process.env.NEXT_PUBLIC_SOLANA_RPC_URL || clusterApiUrl("mainnet-beta"), []);
  const [wallets, setWallets] = useState(NO_WALLETS);
  useEffect(() => {
    let on = true;
    // The older adapters (WalletConnect, Ledger, Trust…: ~1 MB) are needed only to list them in the wallet window
    // or to reconnect a visitor who last used one of them. Wallet Standard wallets (Phantom, Solflare, Backpack…)
    // and phones' Mobile Wallet Adapter connect without them, so a first visit no longer downloads them.
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem("walletName") || "null");
    } catch {}
    if (!pickerOpen && !saved && !adaptersJob) return () => (on = false);
    const t = setTimeout(
      () => loadAdapters().then((list) => on && setWallets(list)).catch(() => (adaptersJob = null)),
      pickerOpen ? 0 : 800
    );
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [pickerOpen]);
  return (
    <ConnectionProvider endpoint={endpoint} config={RPC_CONFIG}>
      <WalletProvider wallets={wallets} autoConnect={true}>
        <Report onWallet={onWallet} onConnection={onConnection} />
        <PickWalletApp />
        <WalletPickerModal open={pickerOpen} onClose={closePicker} />
      </WalletProvider>
    </ConnectionProvider>
  );
}

export default memo(WalletBridge);
