import { gameCoverUrl as domainCoverUrl } from '@clube-do-jogo/domain';
import { getApiBaseUrl } from '@/platform/config';

export function mediaUrl(url: string | null | undefined): string | null {
  const value = url?.trim();
  if (!value) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return value;
  const base = getApiBaseUrl();
  return base ? `${base.replace(/\/$/, '')}${value}` : value;
}

export function gameCoverUrl(imageUrl?: string | null): string {
  return mediaUrl(domainCoverUrl(imageUrl)) ?? domainCoverUrl(null);
}
