import type { FriendActivityItem, PersonCard } from './diary';
import type { FollowPersonState } from './follow';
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
