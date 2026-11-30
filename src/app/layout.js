import "./globals.css";
import WalletProviders from "./WalletProviders";

export const metadata = {
  title: "pump.royal — 0.01 SOL Solana Token Creator & Live Screener",
  description:
    "Mint a 1,000,000,000 supply Solana SPL token in 10 seconds for 0.01 SOL with free authority revocation and instant Meteora liquidity.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="bg-[#040a07] text-white antialiased selection:bg-emerald-500 selection:text-black">
        <WalletProviders>{children}</WalletProviders>
      </body>
    </html>
  );
}
