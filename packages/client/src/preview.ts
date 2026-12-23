import { useCallback } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { gameQuery } from './games';
import { publicProfileQuery } from './profile';
import { useClientSession, type ClientSession } from './session';

export interface GamePreview {
  id: string;
  title: string;
  image_url: string | null;
  release_year: number | null;
}

export interface PersonPreview {
  id: string;
  name: string | null;
  avatar_url: string | null;
  avatar_crop?: { x: number; y: number; zoom: number } | null;
}

const PREVIEW_LIMIT = 200;

function store<T>() {
  const entries = new Map<string, T>();
  return {
    write(id: string, value: T) {
      entries.delete(id);
      entries.set(id, value);
      if (entries.size > PREVIEW_LIMIT) entries.delete(entries.keys().next().value as string);
    },
    read: (id: string) => entries.get(id) ?? null,
  };
}

const games = store<GamePreview>();
const people = store<PersonPreview>();

export function writeGamePreview(game: { id: string; title: string; image_url?: string | null; release_year?: number | null }) {
  games.write(game.id, { id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year ?? null });
}

export function gamePreview(id: string): GamePreview | null {
  return games.read(id);
}

export function writePersonPreview(person: PersonPreview) {
  people.write(person.id, { id: person.id, name: person.name, avatar_url: person.avatar_url, avatar_crop: person.avatar_crop ?? null });
}

export function personPreview(id: string): PersonPreview | null {
  return people.read(id);
}

export function prefetchGame(client: QueryClient, session: ClientSession, game: { id: string; title: string; image_url?: string | null; release_year?: number | null }) {
  writeGamePreview(game);
  const options = gameQuery(session, game.id);
  if (options.enabled) void client.prefetchQuery(options);
}

export function prefetchPerson(client: QueryClient, session: ClientSession, person: PersonPreview) {
  writePersonPreview(person);
  const options = publicProfileQuery(session, person.id);
  if (options.enabled && session.userId) void client.prefetchQuery(options);
}

export function usePrefetchGame() {
  const client = useQueryClient();
  const session = useClientSession();
  return useCallback((game: Parameters<typeof prefetchGame>[2]) => prefetchGame(client, session, game), [client, session]);
}

export function usePrefetchPerson() {
  const client = useQueryClient();
  const session = useClientSession();
  return useCallback((person: PersonPreview) => prefetchPerson(client, session, person), [client, session]);
}
