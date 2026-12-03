import type { FriendActivityItem, PersonCard } from './diary';
import type { Game } from './types';

export type CommunityLog = Extract<FriendActivityItem, { kind: 'log' }>;
export type CommunityList = Extract<FriendActivityItem, { kind: 'list' }>;
export type GameCardData = CommunityLog['game'];

export interface CommunityPerson extends PersonCard {
  bio: string | null;
  is_self: boolean;
  i_follow: boolean;
  follows_me: boolean;
  favorites: CommunityList['list']['covers'];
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

export interface ExploreHome extends CommunityHome {
  recent: Game[];
  upcoming: Game[];
}

export interface ExploreFriends {
  friends: number;
  playing: PlayingNow[];
  activity: CommunityLog[];
  lists: CommunityList[];
}

export const HOME_SECTION_MINIMUM: Record<keyof ExploreHome, number> = {
  posts: 1,
  recent: 4,
  upcoming: 4,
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
