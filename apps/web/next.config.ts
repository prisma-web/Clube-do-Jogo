import type { NextConfig } from "next";
import { localPreviewRefusal } from "./src/lib/local-preview";
import { mediaConfig, mediaOrigins } from "./src/lib/media-config";

// A local preview build (lib/local-preview.ts) bakes its client twin into the bundle: refuse to build
// one anywhere the server-side opt-in would be refused (Vercel, a non-local Supabase).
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

// Every image host the app renders, and nothing user-controlled beyond them: avatars and platform
// logos are free-text URLs, so a wildcard such as *.r2.dev would let any member point one at a
// bucket they own and log the IP of everyone who views it.
const imageSources = [
  "'self'",
  "data:",
  "blob:",
  // Character mugshots (lib/igdb-characters.ts) and IGDB covers/screenshots of imported games.
  "https://images.igdb.com",
  // Fallback cover (packages/domain/src/game-cover.ts).
  "https://images.unsplash.com",
  // Avatars that OAuth sign-up copies into profiles.avatar_url.
  "https://lh3.googleusercontent.com",
  "https://cdn.discordapp.com",
  "https://avatars.githubusercontent.com",
  // Trailer thumbnails used as the game page backdrop (components/game-hero.tsx).
  "https://i.ytimg.com",
  "https://raw.githubusercontent.com",
  // Published catalog media (apps/catalog-worker requires this origin for every media URL).
  originOf(process.env.CATALOG_MEDIA_PUBLIC_URL),
  // The public media bucket (R2): catalog media by default, avatars and club pictures
  // (lib/media-config.ts). Its own origin only, never a shared host such as *.r2.dev.
  ...mediaOrigins(),
  // A local preview build may show images from its local Supabase (Storage), over the tailnet.
  ...(localPreview ? [authOrigin] : []),
  // Demo mode runs without Supabase and shows the sample avatars and screenshots.
  ...(process.env.NEXT_PUBLIC_SUPABASE_URL
    ? []
    : ["https://i.pravatar.cc", "https://images.ctfassets.net"]),
].filter((source, index, all) => source && all.indexOf(source) === index);

const contentSecurityPolicy = [
  "default-src 'self'",
  // 'unsafe-inline': Next's inline RSC payload scripts and the theme-init script (app/layout.tsx).
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src ${imageSources.join(" ")}`,
  "font-src 'self'",
  `connect-src 'self' ${authOrigin} ${authSocket}`,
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
  transpilePackages: ["@clube-do-jogo/domain", "@clube-do-jogo/data"],
  env: {
    // The picture editors upload files (/api/media/avatar, /api/clubs/<id>/picture) only when the
    // media bucket is configured; otherwise avatars stay links and club pictures data URLs.
    NEXT_PUBLIC_MEDIA_UPLOADS: mediaConfig() ? "1" : "",
  },
  images: {
    // Media is already compressed WebP (and Vercel Hobby limits image optimization): components
    // render it as is; these patterns only allow it should a next/image ever point there.
    remotePatterns: mediaOrigins().map((origin) => new URL(`${origin}/**`)),
  },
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
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
        ],
      },
    ];
  },
  // Keep the long-running local preview isolated while preserving Next's
  // standard production output, which Vercel expects at `.next`.
  // NEXT_DIST_DIR overrides it, so a second server (the smoke tests' own `next dev`, an isolated
  // `next build`/`next start`) can run in this checkout beside the long-running one.
  distDir:
    process.env.NEXT_DIST_DIR ||
    (process.env.NODE_ENV === "development"
      ? process.env.LOCAL_CATALOG_MVP === "true"
        ? ".next-mvp"
        : ".next-dev"
      : ".next"),
  // A local preview opened from another device (e.g. a phone over Tailscale) needs its host listed,
  // or `next dev` blocks its dev-only requests. Comma-separated hosts; unset everywhere else.
  ...(process.env.NEXT_ALLOWED_DEV_ORIGINS
    ? {
        allowedDevOrigins: process.env.NEXT_ALLOWED_DEV_ORIGINS.split(",").map((host) => host.trim()),
        // The dev badge sits over the phone tab bar.
        devIndicators: false as const,
      }
    : {}),
};

export default nextConfig;
