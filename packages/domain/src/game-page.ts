import { platformId } from './catalog-taxonomy';
import { cycleGameName, cyclePeriod } from './cycle-name';
import { platformLabel } from './game-facts';
import type { Game } from './types';

export function youtubeVideoId(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) return parsed.pathname.slice(1) || null;
    return parsed.searchParams.get('v') || parsed.pathname.split('/').filter(Boolean).pop() || null;
  } catch {
    return null;
  }
}

export const youtubeThumbnailUrl = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

export const youtubeWatchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`;

export const YOUTUBE_PLACEHOLDER_MAX_WIDTH = 120;

export function gameNeedsMedia(game: Pick<Game, 'custom_club_id' | 'screenshot_urls' | 'genres' | 'platforms' | 'platform_ids'>): boolean {
  if (game.custom_club_id) return false;
  return !((game.screenshot_urls?.length || 0) >= 3 && game.genres?.length && game.platforms?.length && game.platform_ids?.length);
}

export function gameGalleryImages(game: Pick<Game, 'screenshot_urls' | 'image_url'>): string[] {
  return Array.from(new Set((game.screenshot_urls || []).filter((url): url is string => Boolean(url) && url !== game.image_url)));
}

export interface GamePlatformChip {
  label: string;
  owned: boolean;
  index: number;
}

export function orderedGamePlatforms(game: Pick<Game, 'platforms' | 'platform_ids'>, ownedPlatformIds: ReadonlySet<number>): GamePlatformChip[] {
  const byLabel = new Map<string, GamePlatformChip>();
  (game.platforms || []).forEach((name, index) => {
    const label = platformLabel(name);
    const owned = ownedPlatformIds.has(platformId(name) ?? game.platform_ids?.[index] ?? -1);
    const seen = byLabel.get(label);
    if (!seen) byLabel.set(label, { label, owned, index });
    else if (owned) seen.owned = true;
  });
  return Array.from(byLabel.values()).sort((first, second) => Number(second.owned) - Number(first.owned) || first.index - second.index);
}

export interface GameClubRelationSource {
  kind: 'current' | 'voting' | 'past';
  club_id: string;
  club_name: string;
  club_slug: string;
  month: string;
  started_at?: string | null;
  ends_at?: string | null;
  would_play: number | null;
}

export interface GameClubRelationView {
  key: string;
  kind: GameClubRelationSource['kind'];
  title: string;
  clubName: string;
  detail: string;
  href: string;
}

const SHORT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const;

export function shortMonthLabel(month: string): string {
  const [year, index] = month.split('-').map(Number);
  return `${SHORT_MONTHS[(index || 1) - 1] ?? SHORT_MONTHS[0]} ${year}`;
}

export const gameClubRelationsTitle = 'Nos seus clubes';

export function gameClubRelationHref(relation: Pick<GameClubRelationSource, 'kind' | 'club_slug' | 'month'>): string {
  const club = `/c/${encodeURIComponent(relation.club_slug)}`;
  if (relation.kind === 'current') return club;
  if (relation.kind === 'voting') return `${club}?aba=votacao`;
  return `${club}/ciclos/${relation.month}`;
}

export function gameClubRelationView(relation: GameClubRelationSource): GameClubRelationView {
  const base = { key: `${relation.kind}:${relation.club_id}:${relation.month}`, kind: relation.kind, clubName: relation.club_name, href: gameClubRelationHref(relation) };
  if (relation.kind === 'current') return { ...base, title: cycleGameName(relation), detail: 'Ciclo atual' };
  if (relation.kind === 'voting') {
    const count = relation.would_play || 0;
    return { ...base, title: 'Na votação', detail: `${count} ${count === 1 ? 'jogaria' : 'jogariam'}` };
  }
  const monthly = cyclePeriod(relation.started_at, relation.ends_at) === 'month';
  return { ...base, title: cycleGameName(relation, { withYear: true }), detail: monthly ? 'Ciclo encerrado' : shortMonthLabel(relation.month) };
}
