type Env = Record<string, string | undefined>;

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const tailnetHost = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+ts\.net$/i;
export const hostedSupabase = /(?:^|\.)supabase\.(?:co|com|in)$/i;

export function previewSupabaseUrlAllowed(
  value: string | undefined,
  exposedHost: string | undefined = process.env.NEXT_PUBLIC_LOCAL_PREVIEW_HOST,
) {
  if (!value) return false;
  try {
    const url = new URL(value);
    if (url.username || url.password || !["http:", "https:"].includes(url.protocol)) return false;
    if (loopbackHosts.has(url.hostname)) return true;
    if (url.protocol !== "https:" || hostedSupabase.test(url.hostname)) return false;
    const exposed = (exposedHost || "").trim().toLowerCase();
    return tailnetHost.test(url.hostname) || (exposed !== "" && url.hostname.toLowerCase() === exposed);
  } catch {
    return false;
  }
}

export function localPreviewRefusal(env: Env) {
  if (env.VERCEL || env.VERCEL_ENV) return "LOCAL_PREVIEW_BUILD não pode ser usado na Vercel.";
  if (!previewSupabaseUrlAllowed(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_LOCAL_PREVIEW_HOST))
    return "LOCAL_PREVIEW_BUILD exige um Supabase local (loopback), na tailnet (*.ts.net) ou no host de demonstração (NEXT_PUBLIC_LOCAL_PREVIEW_HOST).";
  return null;
}

export function localPreviewBuild(env: Env = process.env) {
  return env.LOCAL_PREVIEW_BUILD === "1" && localPreviewRefusal(env) === null;
}

export function localDevelopment(env: Env = process.env) {
  return env.NODE_ENV === "development" || localPreviewBuild(env);
}

export function clientLocalDevelopment() {
  return (
    process.env.NODE_ENV === "development" ||
    (process.env.NEXT_PUBLIC_LOCAL_PREVIEW_BUILD === "1" &&
      previewSupabaseUrlAllowed(process.env.NEXT_PUBLIC_SUPABASE_URL))
  );
}

export function previewDeviceHost(hostHeader: string | null, env: Env = process.env) {
  if (!hostHeader || !localDevelopment(env)) return false;
  const hosts = (env.NEXT_ALLOWED_DEV_ORIGINS || "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  return hosts.includes(hostHeader.replace(/:\d{1,5}$/, "").toLowerCase());
}

export const loopbackHostHeader = (hostHeader: string | null) =>
  /^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(hostHeader || "");
