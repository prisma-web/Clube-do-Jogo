import { GAME_STATUS_LABELS, type FriendActivityItem, type PersonCard } from './diary';
import { formatShortDay } from './diary-view';
import type { FollowPersonState } from './follow';
import { gamesOrderLabels } from './labels';
import type { GameAnnouncement } from './announcement';
import { daysBetween, dayKey, SHORT_MONTHS } from './dates';
import type { Game } from './types';

export type CommunityLog = Extract<FriendActivityItem, { kind: 'log' }>;
export type CommunityList = Extract<FriendActivityItem, { kind: 'list' }>;
export type GameCardData = CommunityLog['game'];

export type SuggestionReason =
  | { kind: 'follows_me' }
  | { kind: 'club'; name: string }
  | { kind: 'followed_by'; name: string; others: number }
  | { kind: 'favorite'; title: string };

export interface CommunityPerson extends PersonCard, FollowPersonState {
  bio: string | null;
  is_self: boolean;
  follows_me: boolean;
  favorites: CommunityList['list']['covers'];
  reason?: SuggestionReason | null;
}

export interface TrendingGame {
  game: GameCardData;
  people: number | null;
}

export interface PlayingNow {
  user: PersonCard;
  game: GameCardData;
  since: string;
}

export interface StaffPost {
  id: string;
  title: string;
  summary: string | null;
  cover_url: string | null;
  body: string;
  link: string | null;
  published_at: string | null;
}

export type StaffPostCard = Omit<StaffPost, 'body'>;

export interface ExplorePage<T> {
  items: T[];
  hasMore: boolean;
}

export interface GameReview {
  id: string;
  created_at: string;
  user: PersonCard;
  rating: number | null;
  review: string;
  spoiler: boolean;
}

export interface ExploreSearch {
  games: ExplorePage<Game>;
  lists: ExplorePage<CommunityList>;
  people: ExplorePage<CommunityPerson>;
}

export interface CommunityHome {
  posts: StaffPostCard[];
  trending: TrendingGame[];
  reviews: CommunityLog[];
  lists: CommunityList[];
  people: CommunityPerson[];
}

export interface AnnouncedGame {
  game: Game;
  announcement: GameAnnouncement;
}

export interface ExploreHome extends CommunityHome {
  recent: Game[];
  upcoming: Game[];
  announced: AnnouncedGame[];
}

export interface ExploreFriends {
  friends: number;
  playing: PlayingNow[];
  activity: CommunityLog[];
  lists: CommunityList[];
}

export const PEOPLE_SUGGESTIONS = { title: 'Sugestões para você', limit: 30 } as const;
export const ACTIVE_PEOPLE = { title: 'Ativos recentemente', limit: 12 } as const;

function suggestionReasonLabel(reason: SuggestionReason): string {
  switch (reason.kind) {
    case 'follows_me': return 'Segue você';
    case 'club': return `Do clube ${reason.name}`;
    case 'followed_by': return `Seguido por ${reason.name}${reason.others > 0 ? ` e mais ${reason.others}` : ''}`;
    case 'favorite': return `Também gosta de ${reason.title}`;
  }
}

export function personDetail({ reason, bio, follows_me }: Pick<CommunityPerson, 'reason' | 'bio' | 'follows_me'>): string | null {
  if (reason) return suggestionReasonLabel(reason);
  return bio || (follows_me ? suggestionReasonLabel({ kind: 'follows_me' }) : null);
}

export const HOME_SECTION_MINIMUM: Record<keyof ExploreHome, number> = {
  posts: 1,
  recent: 4,
  upcoming: 4,
  announced: 4,
  trending: 4,
  reviews: 2,
  lists: 2,
  people: 2,
};

export function isWorthShowing(section: keyof ExploreHome, items: readonly unknown[]): boolean {
  return items.length >= HOME_SECTION_MINIMUM[section];
}

export function trendingFromCatalog(popular: readonly Game[]): TrendingGame[] {
  return popular.map(({ id, title, image_url, release_year }) => ({
    game: { id, title, image_url: image_url ?? null, release_year: release_year ?? null },
    people: null,
  }));
}

export function withoutThinSections(home: ExploreHome): ExploreHome {
  const sections = Object.entries(home) as Array<[keyof ExploreHome, unknown[]]>;
  return Object.fromEntries(sections.map(([section, items]) => [section, isWorthShowing(section, items) ? items : []])) as unknown as ExploreHome;
}

export interface HomeGame {
  id: string;
  title: string;
  image_url: string | null;
  release_year?: number | null;
}

export interface HomeShelfEntry {
  key: string;
  game: HomeGame;
  meta: string | null;
}

export type HomeSection =
  | { kind: 'posts'; key: 'posts'; posts: StaffPostCard[] }
  | { kind: 'games'; key: 'recent' | 'trending' | 'upcoming' | 'announced' | 'playing'; title: string; href: string | null; games: HomeShelfEntry[] }
  | { kind: 'logs'; key: 'reviews' | 'activity'; title: string; items: CommunityLog[] }
  | { kind: 'lists'; key: 'lists'; title: string; href: string; lists: CommunityList[] }
  | { kind: 'people'; key: 'people'; title: string; href: string; people: CommunityPerson[] };

export const HOME_REVIEWS = 4;
export const HOME_PEOPLE = 5;
export const HOME_ROWS_MAX = 12;
export const ACTIVITY_GROUP_MAX = 50;

export const homeSectionTitles = {
  recent: 'Lançamentos',
  trending: 'Em alta',
  reviews: 'Resenhas',
  lists: 'Listas',
  upcoming: 'Vêm aí',
  announced: gamesOrderLabels.announced,
  people: 'Pessoas para seguir',
  activity: 'Notas e resenhas',
  newLists: 'Listas novas',
} as const;

export const homeSectionLinks = {
  recent: '/jogos',
  lists: '/jogos?em=listas',
  upcoming: '/jogos?ordem=anticipated',
  announced: '/jogos?ordem=announced',
  people: '/jogos?em=pessoas',
} as const;

function homeGame(game: HomeGame): HomeGame {
  return { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year };
}

function datedEntry(game: Game): HomeShelfEntry {
  const date = game.release_date;
  return { key: game.id, game: homeGame(game), meta: date?.length === 10 ? formatShortDay(date) : null };
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

const plural = (count: number, one: string, many: string) => `há ${count} ${count === 1 ? one : many}`;

export function announcementMeta(announcedAt: string, now: Date | string = new Date()): string | null {
  const month = MONTH_PATTERN.exec(announcedAt);
  if (month) return `em ${SHORT_MONTHS[Number(announcedAt.slice(5, 7)) - 1]}.`;
  if (!DAY_PATTERN.test(announcedAt)) return null;
  const today = typeof now === 'string' ? now : dayKey(now);
  const days = daysBetween(announcedAt, today);
  if (!Number.isFinite(days) || days < 0) return null;
  if (days === 0) return 'hoje';
  if (days === 1) return 'ontem';
  if (days < 7) return `há ${days} dias`;
  if (days < 30) return plural(Math.floor(days / 7), 'semana', 'semanas');
  if (days < 365) return plural(Math.floor(days / 30), 'mês', 'meses');
  return plural(Math.floor(days / 365), 'ano', 'anos');
}

export function announcedEntry({ game, announcement }: AnnouncedGame, now: Date | string = new Date()): HomeShelfEntry {
  return { key: game.id, game: homeGame(game), meta: announcementMeta(announcement.announced_at, now) };
}

export function peopleCount(people: number): string {
  return `${people} ${people === 1 ? 'pessoa' : 'pessoas'}`;
}

export function playingEntries(playing: readonly PlayingNow[]): HomeShelfEntry[] {
  const games = new Map<string, { game: PlayingNow['game']; names: string[] }>();
  for (const { game, user } of playing) {
    const group = games.get(game.id) ?? { game, names: [] };
    group.names.push(user.name?.split(' ')[0] || 'Alguém');
    games.set(game.id, group);
  }
  return [...games.values()].map(({ game, names }) => ({ key: game.id, game, meta: names.join(', ') }));
}

export function everyoneSections(home: ExploreHome, signedIn: boolean): HomeSection[] {
  const sections: HomeSection[] = [];
  if (home.posts.length) sections.push({ kind: 'posts', key: 'posts', posts: home.posts });
  if (home.recent.length)
    sections.push({ kind: 'games', key: 'recent', title: homeSectionTitles.recent, href: homeSectionLinks.recent, games: home.recent.map(datedEntry) });
  if (home.announced.length)
    sections.push({
      kind: 'games',
      key: 'announced',
      title: homeSectionTitles.announced,
      href: homeSectionLinks.announced,
      games: home.announced.map((item) => announcedEntry(item)),
    });
  if (home.upcoming.length)
    sections.push({ kind: 'games', key: 'upcoming', title: homeSectionTitles.upcoming, href: homeSectionLinks.upcoming, games: home.upcoming.map(datedEntry) });
  if (home.trending.length)
    sections.push({
      kind: 'games',
      key: 'trending',
      title: homeSectionTitles.trending,
      href: null,
      games: home.trending.map(({ game, people }) => ({ key: game.id, game: homeGame(game), meta: people ? peopleCount(people) : null })),
    });
  if (home.reviews.length) sections.push({ kind: 'logs', key: 'reviews', title: homeSectionTitles.reviews, items: home.reviews.slice(0, HOME_REVIEWS) });
  if (home.lists.length) sections.push({ kind: 'lists', key: 'lists', title: homeSectionTitles.lists, href: homeSectionLinks.lists, lists: home.lists });
  if (signedIn && home.people.length)
    sections.push({ kind: 'people', key: 'people', title: homeSectionTitles.people, href: homeSectionLinks.people, people: home.people.slice(0, HOME_PEOPLE) });
  return sections;
}

export function friendSections(friends: Pick<ExploreFriends, 'playing' | 'activity' | 'lists'>): HomeSection[] {
  const sections: HomeSection[] = [];
  if (friends.playing.length)
    sections.push({ kind: 'games', key: 'playing', title: GAME_STATUS_LABELS.playing, href: null, games: playingEntries(friends.playing) });
  if (friends.activity.length) sections.push({ kind: 'logs', key: 'activity', title: homeSectionTitles.activity, items: friends.activity });
  if (friends.lists.length) sections.push({ kind: 'lists', key: 'lists', title: homeSectionTitles.newLists, href: homeSectionLinks.lists, lists: friends.lists });
  return sections;
}

export function friendsEmptyState(followsSomeone: boolean): { title: string; message: string; action: string; href: string } {
  return {
    title: followsSomeone ? 'Nada novo por enquanto' : 'Siga pessoas para ver o que elas jogam',
    message: 'Jogos, notas, resenhas e listas de quem você segue e dos seus clubes aparecem aqui.',
    action: 'Encontrar pessoas',
    href: homeSectionLinks.people,
  };
}
