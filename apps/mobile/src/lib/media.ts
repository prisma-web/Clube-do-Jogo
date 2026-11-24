import { gameCoverUrl as domainCoverUrl } from '@clube-do-jogo/domain';
import { getApiBaseUrl } from '@/platform/config';

/**
 * Catalog media can be a path on the web app (`/api/local-catalog/<id>/cover`), which a browser resolves
 * against its own origin; the app resolves it against the API origin it already talks to.
 */
export function mediaUrl(url: string | null | undefined): string | null {
  const value = url?.trim();
  if (!value) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return value;
  const base = getApiBaseUrl();
  return base ? `${base.replace(/\/$/, '')}${value}` : value;
}

/** The cover to show for a game (the shared fallback when it has none), absolute on the app. */
export function gameCoverUrl(imageUrl?: string | null): string {
  return mediaUrl(domainCoverUrl(imageUrl)) ?? domainCoverUrl(null);
}
