import { cloudflareBackend, type CloudflareBackend } from "@clube-do-jogo/domain/auth";

const loopback = new Set(["localhost", "127.0.0.1"]);

function servable(value: string, production: boolean) {
  const { protocol, hostname } = new URL(value);
  if (hostname.startsWith("[")) return false;
  return protocol === "https:" || (!production && loopback.has(hostname));
}

function webCloudflareBackend(
  apiUrl: string | undefined,
  dataApiUrl: string | undefined,
  nodeEnv: string | undefined,
): CloudflareBackend | null {
  const backend = cloudflareBackend(apiUrl, dataApiUrl);
  const production = nodeEnv === "production";
  return backend && servable(backend.apiUrl, production) && servable(backend.dataApiUrl, production) ? backend : null;
}

export function cfConnectSources(backend: CloudflareBackend | null): string[] {
  if (!backend) return [];
  const api = new URL(backend.apiUrl).origin;
  return [...new Set([api, new URL(backend.dataApiUrl).origin, api.replace(/^http/, "ws")])];
}

export const cfBackend = webCloudflareBackend(
  process.env.NEXT_PUBLIC_CF_API_URL,
  process.env.NEXT_PUBLIC_NEON_DATA_API_URL,
  process.env.NODE_ENV,
);
