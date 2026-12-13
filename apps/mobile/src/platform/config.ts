import { absoluteImageUrl, cloudflareBackend, type CloudflareBackend } from '@clube-do-jogo/domain';

export const AUTH_CALLBACK_URL = 'clubedojogo://auth/callback';

const expoApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
const expoApiUrl = process.env.EXPO_PUBLIC_API_URL;
const expoSiteUrl = process.env.EXPO_PUBLIC_SITE_URL;
const expoRankingFormula = process.env.EXPO_PUBLIC_RANKING_FORMULA;
const expoAutoOpenProductUpdate = process.env.EXPO_PUBLIC_AUTO_OPEN_PRODUCT_UPDATE;

export interface SupabaseConfig {
  url: string;
  publishableKey: string;
}

function environmentValue(...values: Array<string | undefined>) {
  for (const value of values) {
    const normalized = value?.trim();
    if (normalized) return normalized;
  }
  return undefined;
}

export function isLocalHost(hostname: string): boolean {
  return (
    ['localhost', '127.0.0.1', '10.0.2.2', '::1', '[::1]'].includes(hostname) ||
    /^(10|192\.168)\.\d+\.\d+(\.\d+)?$/.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(hostname) ||
    /\.(local|ts\.net)$/.test(hostname)
  );
}

export function devBuildMayUse(hostname: string, isDev: boolean): boolean {
  return !isDev || isLocalHost(hostname);
}

function plainHttpAllowed(hostname: string, isDev: boolean): boolean {
  return isDev ? isLocalHost(hostname) : ['localhost', '127.0.0.1'].includes(hostname);
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = environmentValue(process.env.EXPO_PUBLIC_SUPABASE_URL);
  const publishableKey = environmentValue(process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
  if (!url || !publishableKey) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && plainHttpAllowed(parsed.hostname, __DEV__))) return null;
    if (!devBuildMayUse(parsed.hostname, __DEV__)) return null;
    return { url: parsed.toString().replace(/\/$/, ''), publishableKey };
  } catch {
    return null;
  }
}

function reachable(value: string): boolean {
  const { protocol, hostname } = new URL(value);
  if (protocol !== 'https:' && !(protocol === 'http:' && plainHttpAllowed(hostname, __DEV__))) return false;
  return devBuildMayUse(hostname, __DEV__);
}

export function getCloudflareBackend(): CloudflareBackend | null {
  const backend = cloudflareBackend(process.env.EXPO_PUBLIC_CF_API_URL, process.env.EXPO_PUBLIC_NEON_DATA_API_URL);
  if (!backend || !reachable(backend.apiUrl) || !reachable(backend.dataApiUrl)) return null;
  return backend;
}

export function getApiBaseUrl() {
  return environmentValue(expoApiBaseUrl, expoApiUrl);
}

export function getRankingFormula() {
  return environmentValue(expoRankingFormula) === 'legacy' ? 'legacy' as const : 'preference' as const;
}

export function isProductUpdateAutoOpenEnabled() {
  return environmentValue(expoAutoOpenProductUpdate) !== 'false';
}

export function getMobileSiteUrl(): string | null {
  const value = environmentValue(expoSiteUrl);
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && plainHttpAllowed(parsed.hostname, __DEV__))) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function imageUrl(src: string | null | undefined): string | null {
  return absoluteImageUrl(src, getMobileSiteUrl());
}

export function mediaUploadsEnabled() {
  return process.env.EXPO_PUBLIC_MEDIA_UPLOADS === '1';
}
