import { GAME_STATUS_LABELS, type FriendActivityItem, type PersonCard } from './diary';
import { formatShortDay } from './diary-view';
import type { FollowPersonState } from './follow';
import { friendActionLabel, gamesOrderLabels } from './labels';
import { gameGalleryImages } from './game-page';
import { nextMeeting, type ClubMeetingSummary } from './meetings';
import type { GameAnnouncement } from './announcement';
import { daysBetween, dayKey, SHORT_MONTHS } from './dates';
import type { Game } from './types';
import { firstName, playingGroups, type PlayingGroup } from './feed-days';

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
  genres?: string[] | null;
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

export interface HomeGame {
  id: string;
  title: string;
  image_url: string | null;
  release_year?: number | null;
}

export type HomeSceneGame = HomeGame & Pick<Game, 'release_date' | 'screenshot_urls'> & Partial<Pick<Game, 'description'>>;

type HomeAnnounced = Pick<AnnouncedGame, 'announcement'> & { game: HomeGame };

export interface ExploreHome extends CommunityHome {
  recent: HomeSceneGame[];
  upcoming: HomeSceneGame[];
  announced: HomeAnnounced[];
  featured?: HomeSceneGame | null;
}

export type HomeShelfKey = Exclude<keyof ExploreHome, 'featured'>;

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

export const HOME_SECTION_MINIMUM: Record<HomeShelfKey, number> = {
  posts: 1,
  recent: 4,
  upcoming: 4,
  announced: 4,
  trending: 4,
  reviews: 2,
  lists: 2,
  people: 2,
};

export function isWorthShowing(section: HomeShelfKey, items: readonly unknown[]): boolean {
  return items.length >= HOME_SECTION_MINIMUM[section];
}

export function trendingFromCatalog(popular: readonly Game[]): TrendingGame[] {
  return popular.map(({ id, title, image_url, release_year }) => ({
    game: { id, title, image_url: image_url ?? null, release_year: release_year ?? null },
    people: null,
  }));
}

export function withoutThinSections(home: ExploreHome): ExploreHome {
  const { featured, ...shelves } = home;
  const sections = Object.entries(shelves) as Array<[HomeShelfKey, unknown[]]>;
  const worthy = Object.fromEntries(sections.map(([section, items]) => [section, isWorthShowing(section, items) ? items : []]));
  return { ...worthy, ...(featured !== undefined && { featured }) } as unknown as ExploreHome;
}

export const HOME_RANKED = 6;

export function gameScene(game: Pick<Game, 'screenshot_urls' | 'image_url'>): string | null {
  return gameGalleryImages(game)[0]?.trim() || null;
}

function firstWithScene(home: Pick<ExploreHome, 'recent' | 'upcoming'>): HomeSceneGame | null {
  return [...home.recent, ...home.upcoming].find((game) => gameScene(game)) ?? null;
}

export function withFeatured(home: ExploreHome, ranked: readonly Game[]): ExploreHome {
  const known = new Map(ranked.map((game) => [game.id, game]));
  return {
    ...home,
    trending: home.trending.map((entry) => {
      const game = known.get(entry.game.id);
      return game ? { ...entry, genres: game.genres ?? null } : entry;
    }),
    featured: known.get(home.trending[0]?.game.id ?? '') ?? firstWithScene(home),
  };
}

function withScene(game: HomeSceneGame): HomeSceneGame {
  const scene = gameScene(game);
  return { ...homeGame(game), screenshot_urls: scene ? [scene] : [] };
}

export function homePayload(home: ExploreHome): ExploreHome {
  const { featured } = home;
  return {
    ...home,
    recent: home.recent.map((game) => ({ ...homeGame(game), release_date: game.release_date })),
    upcoming: home.upcoming.map((game) => ({ ...withScene(game), release_date: game.release_date })),
    announced: home.announced.map(({ game, announcement }) => ({ game: homeGame(game), announcement })),
    featured: featured && { ...withScene(featured), description: featured.description },
  };
}

export interface HomeHighlight {
  game: HomeSceneGame | null;
  trending: boolean;
  ranked: Array<TrendingGame & { rank: number }>;
}

export function homeHighlight(home: ExploreHome): HomeHighlight {
  const game = home.featured ?? firstWithScene(home);
  const ranks = home.trending.map((entry, index) => ({ ...entry, rank: index + 1 }));
  const trending = Boolean(game) && ranks[0]?.game.id === game?.id;
  return { game, trending, ranked: (trending ? ranks.slice(1) : ranks).slice(0, HOME_RANKED - 1) };
}

const SENTENCE_END = /[.!?…](?=\s+["“'(]?\p{Lu})/gu;
const SENTENCE_MINIMUM = 40;

export function firstSentence(text: string | null | undefined): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  for (const { index } of clean.matchAll(SENTENCE_END)) if (index >= SENTENCE_MINIMUM) return clean.slice(0, index + 1);
  return clean;
}

export interface ClubMeetings {
  clubId: string;
  meetings: readonly ClubMeetingSummary[];
}

export function soonestMeeting(clubs: readonly ClubMeetings[], now: number = Date.now()): { clubId: string; meeting: ClubMeetingSummary } | null {
  const next = clubs.flatMap(({ clubId, meetings }) => {
    const meeting = nextMeeting(meetings, now);
    return meeting ? [{ clubId, meeting }] : [];
  });
  const at = ({ meeting }: { meeting: ClubMeetingSummary }) => (meeting.starts_at ? Date.parse(meeting.starts_at) : Number.POSITIVE_INFINITY);
  return next.reduce<(typeof next)[number] | null>((first, item) => (first && at(first) <= at(item) ? first : item), null);
}

export interface FriendMoment {
  key: string;
  at: string;
  user: PersonCard;
  game: GameCardData;
  action: string;
  rating: number | null;
  review: string | null;
  spoiler: boolean;
  more: number;
}

export const FRIEND_GROUP_SPREAD = 4;

export function friendMoments(activity: readonly CommunityLog[]): FriendMoment[] {
  return activity.flatMap((item) => {
    const group = item.group ? item.group.items.slice(0, FRIEND_GROUP_SPREAD) : [];
    const entries = group.length ? group : [item];
    const more = item.group ? Math.max(0, item.group.count - entries.length) : 0;
    return entries.map(({ id, created_at, game, log }, index) => ({
      key: id,
      at: created_at,
      user: item.user,
      game,
      action: friendActionLabel(firstName(item.user.name), log),
      rating: log.rating,
      review: log.review,
      spoiler: log.spoiler,
      more: index === entries.length - 1 ? more : 0,
    }));
  });
}

export function friendShelf({ activity, playing }: Pick<ExploreFriends, 'activity' | 'playing'>): FriendMoment[] {
  const seen = new Set<string>();
  const now = playing.map(({ user, game, since }): FriendMoment => ({
    key: `${user.id}:${game.id}`,
    at: since,
    user,
    game,
    action: friendActionLabel(firstName(user.name), { status_after: 'playing', replay: false, rating: null, review: null }),
    rating: null,
    review: null,
    spoiler: false,
    more: 0,
  }));
  return [...friendMoments(activity), ...now]
    .filter(({ user, game }) => {
      const key = `${user.id}:${game.id}`;
      return !seen.has(key) && Boolean(seen.add(key));
    })
    .slice(0, HOME_ROWS_MAX);
}

export function playingPeople(playing: readonly PlayingNow[]): Array<{ user: PersonCard; game: GameCardData; more: number }> {
  const people = new Map<string, { user: PersonCard; game: GameCardData; more: number }>();
  for (const { user, game } of playing) {
    const known = people.get(user.id);
    if (known) known.more += 1;
    else people.set(user.id, { user, game, more: 0 });
  }
  return [...people.values()];
}

export interface FriendPeriod {
  key: 'recent' | 'week' | 'earlier';
  title: string;
  reviews: FriendMoment[];
  games: FriendMoment[];
}

export function friendPeriods(moments: readonly FriendMoment[], now: Date = new Date()): FriendPeriod[] {
  const today = dayKey(now);
  const periods = (['recent', 'week', 'earlier'] as const).map((key): FriendPeriod => ({ key, title: friendPeriodTitles[key], reviews: [], games: [] }));
  for (const moment of moments) {
    const days = daysBetween(dayKey(new Date(moment.at)), today);
    const period = periods[days <= 1 ? 0 : days < 7 ? 1 : 2];
    period[moment.review ? 'reviews' : 'games'].push(moment);
  }
  return periods.filter(({ reviews, games }) => reviews.length || games.length);
}

export interface HomeShelfEntry {
  key: string;
  game: HomeGame;
  meta: string | null;
}

export type HomeSection =
  | { kind: 'posts'; key: 'posts'; posts: StaffPostCard[] }
  | { kind: 'games'; key: 'recent' | 'trending' | 'upcoming' | 'announced'; title: string; href: string | null; games: HomeShelfEntry[] }
  | { kind: 'playing'; key: 'playing'; title: string; groups: PlayingGroup[] }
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
  reviews: 'Análises',
  lists: 'Listas',
  upcoming: 'Vêm aí',
  announced: gamesOrderLabels.announced,
  people: 'Pessoas para seguir',
  activity: 'Notas e análises',
  newLists: 'Listas novas',
  trendingNow: 'Em alta esta semana',
  highlight: 'Destaque',
  friends: 'Entre amigos',
  friendLists: 'Listas de amigos',
  playingNow: 'Jogando agora',
} as const;

const friendPeriodTitles = { recent: 'Hoje e ontem', week: 'Esta semana', earlier: 'Antes' } as const;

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

function datedEntry(game: HomeSceneGame): HomeShelfEntry {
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

export function announcedEntry({ game, announcement }: HomeAnnounced, now: Date | string = new Date()): HomeShelfEntry {
  return { key: game.id, game: homeGame(game), meta: announcementMeta(announcement.announced_at, now) };
}

export function peopleCount(people: number): string {
  return `${people} ${people === 1 ? 'pessoa' : 'pessoas'}`;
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
    sections.push({ kind: 'playing', key: 'playing', title: GAME_STATUS_LABELS.playing, groups: playingGroups(friends.playing) });
  if (friends.activity.length) sections.push({ kind: 'logs', key: 'activity', title: homeSectionTitles.activity, items: friends.activity });
  if (friends.lists.length) sections.push({ kind: 'lists', key: 'lists', title: homeSectionTitles.newLists, href: homeSectionLinks.lists, lists: friends.lists });
  return sections;
}

export function friendsEmptyState(followsSomeone: boolean): { title: string; message: string; action: string; href: string } {
  return {
    title: followsSomeone ? 'Nada novo por enquanto' : 'Siga pessoas para ver o que elas jogam',
    message: 'Jogos, notas, análises e listas de quem você segue e dos seus clubes aparecem aqui.',
    action: 'Encontrar pessoas',
    href: homeSectionLinks.people,
  };
}
