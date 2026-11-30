import "./globals.css";
import WalletProviders from "./WalletProviders";

export const metadata = {
  title: "pump.royal — 0.01 SOL Solana Token Creator & Live Screener",
  description:
    "Mint a 1,000,000,000 supply Solana SPL token in 10 seconds for 0.01 SOL with free authority revocation and instant Meteora liquidity.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "pump.royal",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#040a07",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="bg-[#040a07] text-white antialiased overflow-x-hidden selection:bg-emerald-500 selection:text-black">
        <WalletProviders>{children}</WalletProviders>
      </body>
    </html>
  );
}
