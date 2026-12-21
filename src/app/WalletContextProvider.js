"use client";

import React, { useCallback, useMemo, useState } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalContext } from "@solana/wallet-adapter-react-ui";
import {
  PhantomWalletAdapter,
  SolflareWalletAdapter,
  CoinbaseWalletAdapter,
  TrustWalletAdapter,
  LedgerWalletAdapter,
  Coin98WalletAdapter,
  BitKeepWalletAdapter,
  SafePalWalletAdapter,
  TokenPocketWalletAdapter,
  MathWalletAdapter,
  NightlyWalletAdapter,
} from "@solana/wallet-adapter-wallets";
import { clusterApiUrl } from "@solana/web3.js";
import "./walletAdapter.css";
import BuyWithUpi from "./BuyWithUpi";
import WalletPickerModal from "./WalletPickerModal";

// Wallets that support Wallet Standard (Phantom, Solflare, Backpack, OKX, Magic Eden, Glow,
// Bitget, Binance, Exodus, ...) are detected automatically when installed. The adapters below
// add wallets that still need one; duplicates of a Standard wallet are dropped by the provider.
export default function WalletContextProvider({ children }) {
  const endpoint = useMemo(() => process.env.NEXT_PUBLIC_SOLANA_RPC_URL || clusterApiUrl("mainnet-beta"), []);

  const wallets = useMemo(
    () => [
      new PhantomWalletAdapter(),
      new SolflareWalletAdapter(),
      new CoinbaseWalletAdapter(),
      new TrustWalletAdapter(),
      new LedgerWalletAdapter(),
      new Coin98WalletAdapter(),
      new BitKeepWalletAdapter(),
      new SafePalWalletAdapter(),
      new TokenPocketWalletAdapter(),
      new MathWalletAdapter(),
      new NightlyWalletAdapter(),
    ],
    []
  );

  const [visible, setVisible] = useState(false);
  const close = useCallback(() => setVisible(false), []);
  const modal = useMemo(() => ({ visible, setVisible }), [visible]);

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect={true}>
        <WalletModalContext.Provider value={modal}>
          {children}
          <WalletPickerModal open={visible} onClose={close} />
          <BuyWithUpi />
        </WalletModalContext.Provider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
