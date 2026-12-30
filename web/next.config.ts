import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // La pastille de Next.js ne s'affiche plus en développement. Les erreurs, si.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
