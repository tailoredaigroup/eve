import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  eslint: {
    // ESLint runs separately via `npm run lint`; skip during build to avoid
    // Windows-specific module resolution issues with eslint-config-next.
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
