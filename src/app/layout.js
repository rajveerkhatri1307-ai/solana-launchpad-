"use client";

import React, { useMemo } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { clusterApiUrl } from "@solana/web3.js";
import "@solana/wallet-adapter-react-ui/styles.css";

export default function RootLayout({ children }) {
  const endpoint = useMemo(
    () => process.env.NEXT_PUBLIC_SOLANA_RPC_URL || clusterApiUrl("devnet"),
    new Array()
  );

  const wallets = useMemo(() => new Array(), new Array());

  return (
    <html lang="en">
      <head>
        <title>PumpLaunch // Solana Movers & SPL Token Creator</title>
        <script src="https://tailwindcss.com"></script>
      </head>
      <body className="bg-[#0b0e11] text-white font-mono antialiased">
        <ConnectionProvider endpoint={endpoint}>
          <WalletProvider wallets={wallets} autoConnect>
            <WalletModalProvider>{children}</WalletModalProvider>
          </WalletProvider>
        </ConnectionProvider>
      </body>
    </html>
  );
}
