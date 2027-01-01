import fs from "fs";
import os from "os";
import path from "path";
/** @type {import('next').NextConfig} */
// One stamp per build, baked into the browser code and the server alike: an open tab compares its own with /api/build and offers
// a refresh when the site was updated after it loaded (UpdateBar.js)
// Next reads this file several times in one build (and again at start), so the stamp is kept in a file for 15 minutes: every read of one
// build gets the same stamp.
function buildStamp() {
  const f = path.join(os.tmpdir(), "createcrypto-build-stamp");
  try {
    const st = fs.statSync(f);
    if (Date.now() - st.mtimeMs < 15 * 60_000) return fs.readFileSync(f, "utf8").trim();
  } catch {}
  const v = String(Date.now());
  try {
    fs.writeFileSync(f, v);
  } catch {}
  return v;
}
const BUILD_STAMP = buildStamp();

// The wallet contexts alone (a few lines each), so the first screen's code can read and provide them without
// pulling in the whole wallet library: that loads a moment later (WalletContextProvider.js -> WalletBridge.js).
const SOLANA_ESM = (pkg, file) => path.join(process.cwd(), "node_modules", "@solana", pkg, "lib", "esm", file);
const WALLET_CONTEXTS = {
  "cc-wallet-context$": SOLANA_ESM("wallet-adapter-react", "useWallet.js"),
  "cc-connection-context$": SOLANA_ESM("wallet-adapter-react", "useConnection.js"),
  "cc-wallet-modal-context$": SOLANA_ESM("wallet-adapter-react-ui", "useWalletModal.js"),
};

const nextConfig = {
  env: { NEXT_PUBLIC_BUILD_STAMP: BUILD_STAMP },
  webpack(config) {
    config.resolve.alias = { ...(config.resolve.alias || {}), ...WALLET_CONTEXTS };
    return config;
  },
  images: { unoptimized: true },
  // Pages must never be cached for long, or visitors keep seeing an old version after a
  // deploy. Hashed files under /_next/static stay cached (their names change each build).
  async headers() {
    return [
      {
        source: "/((?!_next/static|_next/image|api/|favicon).*)",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
      // Security headers on every answer: no other site may show CreateCrypto inside a frame (a hidden frame over a
      // Buy button is the classic trick), browsers never guess a file's type, links don't leak the page address,
      // https always, no plugins, no <base> tricks, and features the site never uses are switched off.
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=15552000" },
          { key: "Permissions-Policy", value: "geolocation=(), usb=(), serial=(), hid=(), bluetooth=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
        ],
      },
    ];
  },
  // A coin's free website at its short address (createcrypto.in/dogwif): a one-word address that is no page or file of the site
  // is answered by /site/<word> (a coin's site, or "No coin website here"). Real pages (/admin, /launchpad...) and files come
  // first; siteData.js RESERVED keeps coins off their names.
  // the Privacy Policy and Risk Disclosure are sections of /terms
  async redirects() {
    return [
      { source: "/privacy", destination: "/terms#privacy", permanent: false },
      { source: "/risk", destination: "/terms#risks", permanent: false },
    ];
  },
  async rewrites() {
    return {
      afterFiles: [
        { source: "/:name([a-z0-9][a-z0-9-]{0,40})", destination: "/site/:name" },
        // a coin website's other pages (site/[slug]/[page]): only these page names, so no other address is taken
        { source: "/:name([a-z0-9][a-z0-9-]{0,40})/:page(chart|supply|holders|buy|video)", destination: "/site/:name/:page" },
      ],
    };
  },
  experimental: {
    instrumentationHook: true,
    serverComponentsExternalPackages: [
      "@mercurial-finance/dynamic-amm-sdk",
      "@coral-xyz/anchor",
      "@solana-developers/helpers",
    ],
  },
};

export default nextConfig;
