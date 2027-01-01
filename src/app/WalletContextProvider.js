"use client";

import { onFirstUse } from "./firstUse";
import { walletApp } from "./walletApp";
import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { WalletContext } from "cc-wallet-context";
import { ConnectionContext } from "cc-connection-context";
import { WalletModalContext } from "cc-wallet-modal-context";
import BuyWithUpi from "./BuyWithUpi";
import { setWalletReady } from "./walletReady";

// The wallet around the whole site. Only the contexts are in the first screen's code (next.config.mjs
// aliases them to the wallet library's own files, so every part of the site reads the same ones); the
// wallet library itself (WalletBridge.js, with Solana's web3.js) is a big download, so it loads right
// after, in parallel with the table, and fills these contexts in. Until then every wallet reads as "not
// connected", and the big sections (trade boxes and the like) wait for it (walletReady.js, lazyPart.js).
let bridgeJob = null;
const loadBridge = () =>
  (bridgeJob ||= import("./WalletBridge").catch((e) => {
    bridgeJob = null;
    throw e;
  }));
// "No wallet yet", like the library's own value but without its console warnings on every read
const stillLoading = () => Promise.reject(new Error("The wallet is still loading. Try again in a moment."));
const BLANK_WALLET = {
  autoConnect: false,
  wallets: [],
  wallet: null,
  publicKey: null,
  connecting: false,
  connected: false,
  disconnecting: false,
  select() {},
  connect: stillLoading,
  disconnect: () => Promise.resolve(),
  sendTransaction: stillLoading,
  signTransaction: stillLoading,
  signAllTransactions: stillLoading,
  signMessage: stillLoading,
  signIn: stillLoading,
};

export const preloadWallet = () => loadBridge().then(() => {}, () => {});

export default function WalletContextProvider({ children }) {
  const blankConnection = useContext(ConnectionContext);
  const [wallet, setWallet] = useState(null);
  const [connection, setConnection] = useState(null);
  const [Bridge, setBridge] = useState(null);
  const [visible, setVisible] = useState(false);
  const [want, setWant] = useState(false);
  useEffect(() => {
    // The wallet library (with Solana's web3.js) is heavy to start. It starts at once for a visitor who connected a
    // wallet before (to reconnect it) or who came by a link to a section; anyone else gets it at the first touch,
    // click or scroll, or when they open the wallet window, or after 20 s, so the first screen draws without it.
    let saved = false;
    try {
      saved = Boolean(localStorage.getItem("walletName")) || Boolean(window.location.search) || Boolean(walletApp());
    } catch {}
    if (saved) {
      setWant(true);
      return undefined;
    }
    // some wallet apps put their wallet on the page a moment after it opens
    const late = [300, 1200, 3000].map((ms) => setTimeout(() => walletApp() && setWant(true), ms));
    const off = onFirstUse(() => setWant(true), 20000);
    return () => {
      late.forEach(clearTimeout);
      off?.();
    };
  }, []);
  useEffect(() => {
    if (!want && !visible) return undefined;
    let on = true;
    let tries = 0;
    const go = () =>
      loadBridge().then(
        (m) => on && setBridge(() => m.default),
        () => on && ++tries < 4 && setTimeout(go, 1500 * tries)
      );
    go();
    return () => {
      on = false;
    };
  }, [want, visible]);
  useEffect(() => {
    if (wallet && connection) setWalletReady();
  }, [wallet, connection]);

  const close = useCallback(() => setVisible(false), []);
  const modal = useMemo(() => ({ visible, setVisible }), [visible]);

  return (
    <ConnectionContext.Provider value={connection || blankConnection}>
      <WalletContext.Provider value={wallet || BLANK_WALLET}>
        <WalletModalContext.Provider value={modal}>
          {children}
          {Bridge && <Bridge onWallet={setWallet} onConnection={setConnection} pickerOpen={visible} closePicker={close} />}
          <BuyWithUpi />
        </WalletModalContext.Provider>
      </WalletContext.Provider>
    </ConnectionContext.Provider>
  );
}
