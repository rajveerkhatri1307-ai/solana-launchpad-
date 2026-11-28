"use client";

import React, { useMemo } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { clusterApiUrl } from "@solana/web3.js";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./globals.css";

export default function RootLayout({ children }) {
  const endpoint = useMemo(
    () => process.env.NEXT_PUBLIC_SOLANA_RPC_URL || clusterApiUrl("devnet"),
    new Array()
  );
  const wallets = useMemo(() => new Array(), new Array());

  return (
    <html lang="en">
      <head>
        <title>pump.royal — Non-Custodial Solana SPL Token Creator</title>
        <meta name="description" content="Create Solana SPL tokens in 10 seconds with revoked Mint & Freeze authorities. 100% non-custodial Web3 utility." />
        <meta name="theme-color" content="#040a07" />
        <meta property="og:title" content="pump.royal — Solana SPL Token Launchpad" />
        <meta property="og:description" content="Mint 100% of your Solana token supply directly to your wallet for 0.04 SOL." />
        <meta property="og:image" content="/icon.svg" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/icon.svg" />
        <link rel="manifest" href="/manifest.json" />
      </head>
      <body className="bg-[#040a07] text-white font-mono antialiased">
        <ConnectionProvider endpoint={endpoint}>
          <WalletProvider wallets={wallets} autoConnect>
            <WalletModalProvider>{children}</WalletModalProvider>
          </WalletProvider>
        </ConnectionProvider>
      </body>
    </html>
  );
}
