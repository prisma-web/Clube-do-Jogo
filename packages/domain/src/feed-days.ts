import { daysBetween, dayKey, SHORT_MONTHS } from './dates';
import type { PersonCard } from './diary';
import type { CommunityLog, GameCardData, PlayingNow } from './explore';
import { countGames, friendActionLabel } from './labels';

export const FEED_GAMES_SHOWN = 4;
export const FEED_PLAYING_FACES = 3;

export interface FeedDay {
  key: string;
  lead: string;
  weekday: string;
  title: string;
  items: CommunityLog[];
}

export interface PlayingGroup {
  game: GameCardData;
  people: Array<{ user: PersonCard; since: string }>;
}

const weekdayFormat = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' });
const NAME_SLOT = '\u0000';

function weekdayOf(key: string): string {
  return weekdayFormat.format(new Date(`${key}T12:00:00Z`)).replace('-feira', '');
}

function dateOf(key: string, today: string): string {
  const [year, month, day] = key.split('-').map(Number);
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return `${day} de ${SHORT_MONTHS[month - 1]}.${sameYear ? '' : ` de ${year}`}`;
}

function relativeDay(key: string, today: string): string {
  const days = daysBetween(key, today);
  if (days === 0) return 'Hoje';
  if (days === 1) return 'Ontem';
  return dateOf(key, today);
}

export function feedDayTitle(key: string, today: string): string {
  return `${relativeDay(key, today)} · ${weekdayOf(key)}`;
}

function feedDay(key: string, today: string): FeedDay {
  return { key, lead: relativeDay(key, today), weekday: weekdayOf(key), title: feedDayTitle(key, today), items: [] };
}

export function sinceLabel(since: string, now: Date = new Date()): string {
  const today = dayKey(now);
  const key = dayKey(since);
  const days = daysBetween(key, today);
  return `Desde ${days === 0 ? 'hoje' : days === 1 ? 'ontem' : dateOf(key, today)}`;
}

export function groupActivityByDay(items: readonly CommunityLog[], now: Date = new Date()): FeedDay[] {
  const today = dayKey(now);
  const days = new Map<string, FeedDay>();
  for (const item of items) {
    const key = dayKey(item.created_at);
    const day = days.get(key) ?? feedDay(key, today);
    day.items.push(item);
    days.set(key, day);
  }
  return [...days.values()];
}

export function splitFeedGames<T>(items: readonly T[], shown: number = FEED_GAMES_SHOWN): { visible: T[]; rest: T[] } {
  return { visible: items.slice(0, shown), rest: items.slice(shown) };
}

export const feedMoreLabel = (hidden: number) => `Ver mais ${countGames(hidden)}`;
export const feedLessLabel = 'Ver menos';

export function activityVerb(log: Parameters<typeof friendActionLabel>[1]): string {
  return friendActionLabel(NAME_SLOT, log).slice(NAME_SLOT.length + 1);
}

export function playingGroups(playing: readonly PlayingNow[]): PlayingGroup[] {
  const groups = new Map<string, PlayingGroup>();
  for (const { game, user, since } of playing) {
    const group = groups.get(game.id) ?? { game, people: [] };
    if (!group.people.some((person) => person.user.id === user.id)) group.people.push({ user, since });
    groups.set(game.id, group);
  }
  return [...groups.values()];
}

export const firstName = (name: string | null | undefined) => name?.trim().split(' ')[0] || 'Alguém';

export function playingNames(people: readonly PlayingGroup['people'][number][]): string {
  const names = people.map(({ user }) => firstName(user.name));
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : (names[0] ?? '');
}

export function playingPeopleLabel(count: number): string {
  return `${count} ${count === 1 ? 'amigo jogando' : 'amigos jogando'}`;
}

export const playingOpenGameLabel = 'Abrir o jogo';
