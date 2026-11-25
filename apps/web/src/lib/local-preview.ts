/**
 * Local preview build: a production build (`next build` + `next start`) of a developer's checkout,
 * opened from another of their devices (a phone over Tailscale). It runs the development-only local
 * pieces (file catalog, local artwork, the full-stack catalog UI) without `next dev`.
 *
 * One explicit opt-in, read at runtime on the server: LOCAL_PREVIEW_BUILD=1. Client code reads its
 * build-time twin NEXT_PUBLIC_LOCAL_PREVIEW_BUILD=1 (next.config.ts refuses a build that sets it
 * where this helper refuses). It can never turn on in real production:
 * - refused on Vercel (VERCEL or VERCEL_ENV set);
 * - refused unless the Supabase URL is loopback or a Tailscale (*.ts.net) host, which a production
 *   project never is.
 * scripts/phone-preview.mjs is the only intended caller.
 */
type Env = Record<string, string | undefined>;

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const tailnetHost = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+ts\.net$/i;

/** A local Supabase (loopback) or one reached over the developer's tailnet (`*.ts.net`). */
export function previewSupabaseUrlAllowed(value: string | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    if (url.username || url.password || !["http:", "https:"].includes(url.protocol)) return false;
    return loopbackHosts.has(url.hostname) || (url.protocol === "https:" && tailnetHost.test(url.hostname));
  } catch {
    return false;
  }
}

/** Why the preview opt-in is refused in this environment, or null when it may turn on. */
export function localPreviewRefusal(env: Env) {
  if (env.VERCEL || env.VERCEL_ENV) return "LOCAL_PREVIEW_BUILD não pode ser usado na Vercel.";
  if (!previewSupabaseUrlAllowed(env.NEXT_PUBLIC_SUPABASE_URL))
    return "LOCAL_PREVIEW_BUILD exige um Supabase local (loopback) ou na tailnet (*.ts.net).";
  return null;
}

/** Server, at runtime: this process is an opted-in local preview build. */
export function localPreviewBuild(env: Env = process.env) {
  return env.LOCAL_PREVIEW_BUILD === "1" && localPreviewRefusal(env) === null;
}

/** Server: `next dev`, or a local preview build. Gates every development-only local feature. */
export function localDevelopment(env: Env = process.env) {
  return env.NODE_ENV === "development" || localPreviewBuild(env);
}

/**
 * Client components: same answer, from build-time values. Literal `process.env.X` reads are what
 * Next inlines into client bundles, so this cannot take an env object.
 */
export function clientLocalDevelopment() {
  return (
    process.env.NODE_ENV === "development" ||
    (process.env.NEXT_PUBLIC_LOCAL_PREVIEW_BUILD === "1" &&
      previewSupabaseUrlAllowed(process.env.NEXT_PUBLIC_SUPABASE_URL))
  );
}

/** The request's host is one of the developer's preview devices' addresses (NEXT_ALLOWED_DEV_ORIGINS). */
export function previewDeviceHost(hostHeader: string | null, env: Env = process.env) {
  if (!hostHeader || !localDevelopment(env)) return false;
  const hosts = (env.NEXT_ALLOWED_DEV_ORIGINS || "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  return hosts.includes(hostHeader.replace(/:\d{1,5}$/, "").toLowerCase());
}

/** Loopback Host header (the developer's own machine). */
export const loopbackHostHeader = (hostHeader: string | null) =>
  /^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(hostHeader || "");
