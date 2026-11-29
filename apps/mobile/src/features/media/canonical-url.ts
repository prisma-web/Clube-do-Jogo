import { getMobileSiteUrl } from '../../platform/config';

export function getCanonicalGameUrl(gameId: string): string | null {
  const base = getMobileSiteUrl();
  return base ? `${base}/jogos/${encodeURIComponent(gameId)}` : null;
}

export function getCanonicalProfileUrl(profileId: string): string | null {
  const base = getMobileSiteUrl();
  return base ? `${base}/perfil/${encodeURIComponent(profileId)}` : null;
}

export function getCanonicalRetrospectiveUrl(year: number, memberId?: string | null): string | null {
  const base = getMobileSiteUrl();
  if (!base) return null;
  const query = memberId ? `?modo=pessoal&membro=${encodeURIComponent(memberId)}` : '';
  return `${base}/retrospectiva/${year}${query}`;
}
