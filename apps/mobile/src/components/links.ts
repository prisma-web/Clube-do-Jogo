import { useCallback } from 'react';
import { usePrefetchGame, usePrefetchPerson, type PersonPreview } from '@clube-do-jogo/client';
import { gameHref } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';

export interface GameLink {
  id: string;
  title: string;
  image_url?: string | null;
  release_year?: number | null;
}

export function useGameLink() {
  const prefetch = usePrefetchGame();
  return useCallback((game: GameLink, href?: string) => ({ onPressIn: () => prefetch(game), onPress: () => go(href ?? gameHref(game.id)) }), [prefetch]);
}

export function usePersonLink() {
  const prefetch = usePrefetchPerson();
  return useCallback((person: PersonPreview, href?: string) => ({ onPressIn: () => prefetch(person), onPress: () => go(href ?? `/perfil/${encodeURIComponent(person.id)}`) }), [prefetch]);
}
