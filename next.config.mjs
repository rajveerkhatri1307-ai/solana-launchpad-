/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  // Pages must never be cached for long, or visitors keep seeing an old version after a
  // deploy. Hashed files under /_next/static stay cached (their names change each build).
  async headers() {
    return [
      {
        source: "/((?!_next/static|_next/image|api/|favicon).*)",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
  // A coin's free website at its short address (createcrypto.in/dogwif): a one-word address that is no page or file of the site
  // is answered by /site/<word> (a coin's site, or "No coin website here"). Real pages (/admin, /launchpad...) and files come
  // first; siteData.js RESERVED keeps coins off their names.
  async rewrites() {
    return {
      afterFiles: [{ source: "/:name([a-z0-9][a-z0-9-]{0,40})", destination: "/site/:name" }],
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
