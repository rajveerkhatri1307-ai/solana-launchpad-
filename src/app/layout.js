import "./globals.css";
import "./lightTheme.css";
import AmbientGlow from "./AmbientGlow";
import WalletContextProvider from "./WalletContextProvider";

export const metadata = {
  manifest: "/manifest.json",
  icons: { icon: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }, { url: "/icon.svg", type: "image/svg+xml" }], apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "CreateCrypto", statusBarStyle: "black-translucent" },
  title: "CreateCrypto | No-Code Solana Token Creator & Live DEX Terminal (0.01 SOL)",
  description:
    "Create your own Solana SPL token in 60 seconds with no coding for a flat 0.01 SOL fee. 100% self-custodial token minting, automatic mint & freeze authority revocation, live charts, and creator tools.",
  keywords: [
    "create your own crypto token",
    "no code solana token creator",
    "mint solana spl token",
    "create meme coin solana",
    "solana token generator",
    "create crypto",
    "solana launchpad",
  ],
  openGraph: {
    title: "CreateCrypto — Create Your Own Solana Token in 60 Seconds",
    description:
      "Self-serve, non-custodial Solana SPL token generator for 0.01 SOL with real-time candlestick charts and creator utilities.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "CreateCrypto | No-Code Solana Token Creator (0.01 SOL)",
    description:
      "Launch your own 1,000,000,000 supply Solana SPL token in 60 seconds with automatic authority revocation.",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#040a07",
};

const SCHEMA_JSON = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "CreateCrypto",
  applicationCategory: "FinanceApplication",
  operatingSystem: "Web",
  description:
    "Self-serve, non-custodial Solana SPL token creator and real-time DEX market terminal.",
  offers: {
    "@type": "Offer",
    price: "0.01",
    priceCurrency: "SOL",
  },
});

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Light or dark mode before the first paint, so the page never flashes the other one */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("pr_theme")==="light"){var d=document.documentElement;d.classList.add("light");d.style.colorScheme="light"}}catch(e){}`,
          }}
        />
        {/* App mode: the offline screen when there is no internet (pages and data are never served from a cache) */}
        <script
          dangerouslySetInnerHTML={{
            __html: `if("serviceWorker"in navigator){addEventListener("load",function(){navigator.serviceWorker.register("/sw.js").catch(function(){})})}`,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: SCHEMA_JSON }}
        />
      </head>
      <body className="bg-[#040a07] text-white antialiased selection:bg-emerald-500 selection:text-black relative">
        <AmbientGlow />
        <div className="relative z-10">
          <WalletContextProvider>{children}</WalletContextProvider>
        </div>
      </body>
    </html>
  );
}
