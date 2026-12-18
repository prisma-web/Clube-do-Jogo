import type { NextConfig } from "next";
import { catalogEdge } from "./src/lib/catalog-edge";
import { cfBackend, cfConnectSources } from "./src/lib/cf-backend";
import { localPreviewRefusal } from "./src/lib/local-preview";
import { mediaConfig, mediaOrigins, mediaPrivateConfig, privateMediaOrigins } from "./src/lib/media-config";

const localPreview =
  process.env.LOCAL_PREVIEW_BUILD === "1" || process.env.NEXT_PUBLIC_LOCAL_PREVIEW_BUILD === "1";
if (localPreview) {
  const refusal = localPreviewRefusal(process.env);
  if (refusal) throw new Error(refusal);
}
const authOrigin = new URL(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
).origin;
const authSocket = authOrigin.replace(/^http/, "ws");

function originOf(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

const imageSources = [
  "'self'",
  "data:",
  "blob:",
  "https://images.igdb.com",
  "https://images.unsplash.com",
  "https://lh3.googleusercontent.com",
  "https://cdn.discordapp.com",
  "https://avatars.githubusercontent.com",
  "https://i.ytimg.com",
  "https://raw.githubusercontent.com",
  originOf(process.env.CATALOG_MEDIA_PUBLIC_URL),
  ...mediaOrigins(),
  ...privateMediaOrigins(),
  ...(localPreview ? [authOrigin] : []),
  ...(process.env.NEXT_PUBLIC_SUPABASE_URL
    ? []
    : ["https://i.pravatar.cc", "https://images.ctfassets.net"]),
].filter((source, index, all) => source && all.indexOf(source) === index);

const sessionCookie = `sb-${new URL(authOrigin).hostname.split(".")[0]}-auth-token`;

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src ${imageSources.join(" ")}`,
  "font-src 'self'",
  `connect-src ${[...new Set(["'self'", authOrigin, authSocket, ...cfConnectSources(cfBackend), ...(catalogEdge ? [catalogEdge] : [])])].join(" ")}`,
  "frame-src https://www.youtube.com https://www.youtube-nocookie.com https://challenges.cloudflare.com",
  "media-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  agentRules: false,
  transpilePackages: ["@clube-do-jogo/domain", "@clube-do-jogo/data", "@clube-do-jogo/client"],
  env: {
    NEXT_PUBLIC_MEDIA_UPLOADS: mediaConfig() ? "1" : "",
    NEXT_PUBLIC_NOTE_UPLOADS: mediaPrivateConfig() ? "1" : "",
  },
  images: {
    remotePatterns: mediaOrigins().map((origin) => new URL(`${origin}/**`)),
  },
  experimental: {
    staleTimes: { dynamic: 180 },
    optimizePackageImports: ["@clube-do-jogo/domain", "@clube-do-jogo/data", "@clube-do-jogo/client"],
    webpackMemoryOptimizations:
      process.env.LOCAL_CATALOG_MVP === "true" ||
      process.env.LOCAL_LOW_MEMORY === "true",
  },
  ...(process.env.LOCAL_CATALOG_MVP === "true"
    ? { devIndicators: false as const }
    : {}),
  async redirects() {
    const tabs = { ranking: "votacao", membros: "membros", estante: "estante", ciclos: "estante" };
    return [
      ...[sessionCookie, `${sessionCookie}.0`].map((key) => ({
        source: "/",
        has: [{ type: "cookie" as const, key }],
        destination: "/inicio",
        permanent: false,
      })),
      ...Object.entries(tabs).map(([route, tab]) => ({
        source: `/c/:slug/${route}`,
        destination: `/c/:slug?aba=${tab}`,
        permanent: false,
      })),
      { source: "/c/:slug/goty", destination: "/goty-2026", permanent: false },
      { source: "/biblioteca/anotacoes", destination: "/biblioteca", permanent: false },
    ];
  },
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
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
        ],
      },
    ];
  },
  distDir:
    process.env.NEXT_DIST_DIR ||
    (process.env.NODE_ENV === "development"
      ? process.env.LOCAL_CATALOG_MVP === "true"
        ? ".next-mvp"
        : ".next-dev"
      : ".next"),
  ...(process.env.NEXT_ALLOWED_DEV_ORIGINS
    ? {
        allowedDevOrigins: process.env.NEXT_ALLOWED_DEV_ORIGINS.split(",").map((host) => host.trim()),
        devIndicators: false as const,
      }
    : {}),
};

export default nextConfig;
