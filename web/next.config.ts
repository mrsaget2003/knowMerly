import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // La pastille de Next.js ne s'affiche plus en développement. Les erreurs, si.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Le tableau de bord ne doit pas pouvoir s'afficher, caché, dans la page d'un autre site.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
  ],
};

export default nextConfig;
