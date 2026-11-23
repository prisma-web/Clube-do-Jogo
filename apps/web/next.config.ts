import type { NextConfig } from "next";
const authOrigin = new URL(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
).origin;
const authSocket = authOrigin.replace(/^http/, "ws");

const nextConfig: NextConfig = {
  transpilePackages: ["@clube-do-jogo/domain", "@clube-do-jogo/data"],
  experimental: {
    webpackMemoryOptimizations:
      process.env.LOCAL_CATALOG_MVP === "true" ||
      process.env.LOCAL_LOW_MEMORY === "true",
  },
  ...(process.env.LOCAL_CATALOG_MVP === "true"
    ? { devIndicators: false as const }
    : {}),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            key: "Content-Security-Policy",
            value: `default-src 'self'; script-src 'self' 'unsafe-inline' ${process.env.NODE_ENV === "development" ? "'unsafe-eval'" : ""} https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://images.unsplash.com https://avatars.githubusercontent.com https://cdn.discordapp.com https://lh3.googleusercontent.com https://*.r2.dev; font-src 'self'; connect-src 'self' ${authOrigin} ${authSocket}; frame-src https://www.youtube.com https://www.youtube-nocookie.com https://challenges.cloudflare.com; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`,
          },
        ],
      },
    ];
  },
  // Keep the long-running local preview isolated while preserving Next's
  // standard production output, which Vercel expects at `.next`.
  distDir:
    process.env.NODE_ENV === "development"
      ? process.env.LOCAL_CATALOG_MVP === "true"
        ? ".next-mvp"
        : ".next-dev"
      : ".next",
};

export default nextConfig;
