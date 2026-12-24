import { useCallback } from 'react';
import { usePrefetchGame, usePrefetchPerson, type PersonPreview } from '@clube-do-jogo/client';
import { gameHref, linkPath } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';

export interface GameLink {
  id: string;
  slug?: string | null;
  title: string;
  image_url?: string | null;
  release_year?: number | null;
}

export function useGameLink() {
  const prefetch = usePrefetchGame();
  return useCallback((game: GameLink, href?: string) => ({ onPressIn: () => prefetch(game), onPress: () => go(href ?? gameHref(game)) }), [prefetch]);
}

export function usePersonLink() {
  const prefetch = usePrefetchPerson();
  return useCallback((person: PersonPreview, href?: string) => ({ onPressIn: () => prefetch(person), onPress: () => go(href ?? linkPath('perfil', person)) }), [prefetch]);
}
