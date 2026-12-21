/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  // Pages must never be cached for long, or visitors keep seeing an old version after a
  // deploy. Hashed files under /_next/static stay cached (their names change each build).
  // The Android app's site link (Digital Asset Links)
  async rewrites() {
    return [{ source: "/.well-known/assetlinks.json", destination: "/api/assetlinks" }];
  },
  async headers() {
    return [
      {
        source: "/((?!_next/static|_next/image|api/|favicon).*)",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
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
