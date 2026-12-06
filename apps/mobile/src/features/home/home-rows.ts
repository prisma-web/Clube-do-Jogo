import { GAME_STATUS_LABELS } from '@clube-do-jogo/domain';
import type { CatalogDiscoverSource, CommunityList, CommunityLog, CommunityPerson, ExploreFriends, ExploreHome, StaffPostCard } from '@clube-do-jogo/domain';
import type { GameItem } from '@/components/GameCard';

export type HomeFilter = 'todos' | 'amigos';

export type SearchTarget = { em: 'listas' | 'pessoas' } | { ordem: CatalogDiscoverSource };

export type HomeRow = { key: string } & (
  | { kind: 'club' }
  | { kind: 'votes' }
  | { kind: 'goty' }
  | { kind: 'post'; post: StaffPostCard }
  | { kind: 'title'; title: string }
  | { kind: 'games'; title: string; items: GameItem[]; target?: SearchTarget }
  | { kind: 'log'; item: CommunityLog }
  | { kind: 'lists'; title: string; lists: CommunityList[] }
  | { kind: 'people'; people: CommunityPerson[] }
  | { kind: 'skeleton' }
);

const HOME_REVIEWS = 4;

const entries: HomeRow[] = [{ key: 'club', kind: 'club' }, { key: 'votes', kind: 'votes' }, { key: 'goty', kind: 'goty' }];
const skeletons: HomeRow[] = ['a', 'b', 'c'].map(key => ({ key: `skeleton:${key}`, kind: 'skeleton' }));

function games(key: string, title: string, items: GameItem[], target?: SearchTarget): HomeRow[] {
  return items.length ? [{ key, kind: 'games', title, items, target }] : [];
}

function logs(title: string, items: CommunityLog[]): HomeRow[] {
  return items.length
    ? [{ key: `title:${title}`, kind: 'title', title }, ...items.map((item): HomeRow => ({ key: `log:${item.id}`, kind: 'log', item }))]
    : [];
}

function lists(title: string, items: CommunityList[]): HomeRow[] {
  return items.length ? [{ key: 'lists', kind: 'lists', title, lists: items }] : [];
}

export function homeRows(home: ExploreHome | undefined, loading: boolean): HomeRow[] {
  if (!home) return loading ? [...entries, ...skeletons] : entries;
  return [
    ...entries,
    ...home.posts.map((post): HomeRow => ({ key: `post:${post.id}`, kind: 'post', post })),
    ...games('recent', 'Lançamentos', home.recent.map(game => ({ game })), { ordem: 'recent' }),
    ...games('trending', 'Em alta', home.trending.map(({ game }) => ({ game }))),
    ...logs('Resenhas', home.reviews.slice(0, HOME_REVIEWS)),
    ...lists('Listas', home.lists),
    ...games('upcoming', 'Vêm aí', home.upcoming.map(game => ({ game })), { ordem: 'anticipated' }),
    ...(home.people.length ? [{ key: 'people', kind: 'people', people: home.people } as const] : []),
  ];
}

export function friendRows(friends: ExploreFriends | undefined, loading: boolean): HomeRow[] {
  if (!friends) return loading ? skeletons : [];
  return [
    ...games('playing', GAME_STATUS_LABELS.playing, friends.playing.map(({ user, game }) => ({ key: `${user.id}:${game.id}`, game, note: user.name }))),
    ...logs('Notas e resenhas', friends.activity),
    ...lists('Listas novas', friends.lists),
  ];
}
