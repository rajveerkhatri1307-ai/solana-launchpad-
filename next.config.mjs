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
  // A coin's free website on its own subdomain (dogwif.createcrypto.in) once a wildcard DNS record points there: only the
  // address "/" is turned into its page (/site/dogwif); its scripts and the API answer as usual. www stays the main site.
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/",
          has: [{ type: "host", value: "(?<coinsite>(?!www\\.)[a-z0-9][a-z0-9-]*)\\.createcrypto\\.in" }],
          destination: "/site/:coinsite",
        },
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
