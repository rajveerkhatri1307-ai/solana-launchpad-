/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  experimental: {
    serverComponentsExternalPackages: [
      "@mercurial-finance/dynamic-amm-sdk",
      "@coral-xyz/anchor",
      "@solana-developers/helpers",
    ],
  },
};

export default nextConfig;
