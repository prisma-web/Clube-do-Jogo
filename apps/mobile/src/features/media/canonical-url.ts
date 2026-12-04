import { getMobileSiteUrl } from '../../platform/config';

export function getCanonicalGameUrl(gameId: string): string | null {
  const base = getMobileSiteUrl();
  return base ? `${base}/jogos/${encodeURIComponent(gameId)}` : null;
}

export function getCanonicalProfileUrl(profileId: string): string | null {
  const base = getMobileSiteUrl();
  return base ? `${base}/perfil/${encodeURIComponent(profileId)}` : null;
}

export function getCanonicalMeetingUrl(clubSlug: string, meetingId: string): string | null {
  const base = getMobileSiteUrl();
  return base ? `${base}/c/${encodeURIComponent(clubSlug)}/encontros/${encodeURIComponent(meetingId)}` : null;
}

export function getCanonicalRetrospectiveUrl(year: number, memberId?: string | null, compare?: string | null): string | null {
  const base = getMobileSiteUrl();
  if (!base) return null;
  const params = memberId
    ? [['modo', 'pessoal'], ['membro', memberId], ...(compare && compare !== memberId ? [['comparar', compare]] : [])]
    : [];
  const query = params.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return `${base}/retrospectiva/${year}${query ? `?${query}` : ''}`;
}
