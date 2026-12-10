import { useEffect, useRef } from 'react';
import { Image } from 'expo-image';
import { imageUrl } from '@/platform/config';
import { useFavoriteActions, useRegistroActions } from '@clube-do-jogo/client';
import { canWant, diaryErrorMessage, GAME_STATUS_LABELS, gameActions, gameActionShortLabels, latestRegistro, registroLabels, type GameRegistros, type GameStatus } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon } from '@/ui/base';
import type { QuickItem, QuickMenu } from '@/ui/hold-press';
import { toast } from '@/ui/overlayStore';
import { actionIcons } from './game-icons';
import type { RegistroGame } from './registro-store';
import { useGameActions } from './use-game-actions';

export interface GameMenuSubject {
  game: RegistroGame;
  status: GameStatus | null;
  favorite: boolean;
}

function Hub({ game }: { game: RegistroGame }) {
  const cover = imageUrl(game.image_url);
  return cover ? <Image source={cover} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="gamepad-2" size={24} color="accent-fg" />;
}

export interface GameExtra {
  key: string;
  label: string;
  short?: string;
  icon: QuickItem['icon'];
  onPick: () => void;
}

export function withExtras(menu: QuickMenu, extra?: readonly GameExtra[]): QuickMenu {
  if (!extra?.length) return menu;
  return {
    ...menu,
    items: [...menu.items, ...extra.map(({ key, label, short, icon }) => ({ key, label, short, icon }))],
    onPick: (key, next) => {
      const picked = extra.find((item) => item.key === key);
      if (picked) picked.onPick();
      else menu.onPick(key, next);
    },
  };
}

export const LISTS_LATER = 'Listas chegam ao app em breve.';
export const registrosHref = (gameId: string) => `/jogos/${encodeURIComponent(gameId)}/registros`;
export const notesHref = (gameId: string) => `/jogos/${encodeURIComponent(gameId)}/anotacoes`;

function useMenuTools() {
  const registros = useRegistroActions();
  const favorites = useFavoriteActions();
  const { run, want } = useGameActions();
  const { clubs, isDemo, club } = useApp();
  return { registros, favorites, run, want, clubs, isDemo, club };
}

function gameMenu({ game, status, favorite }: GameMenuSubject, { registros, favorites, run, want, clubs, isDemo, club }: ReturnType<typeof useMenuTools>): QuickMenu {
  const registroMenu = (state: GameRegistros): QuickMenu => {
    const choices = gameActions(state.status, latestRegistro(state.registros));
    const wanted = state.status === 'want';
    return {
      shape: 'half',
      title: state.status ? GAME_STATUS_LABELS[state.status] : 'Registrar',
      hub: <Hub game={game} />,
      items: [
        ...(canWant(state.status) ? [{ key: 'want', label: GAME_STATUS_LABELS.want, icon: 'bookmark' as const, fill: wanted, active: wanted }] : []),
        ...(state.registros.length ? [{ key: 'registros', label: registroLabels.section, short: 'Registros', icon: 'history' as const }] : []),
        ...choices.map<QuickItem>(({ id, label }) => ({ key: id, label, short: gameActionShortLabels[id], icon: actionIcons[id] })),
      ],
      onPick: (key) => {
        const action = choices.find(({ id }) => id === key);
        if (action) void run(game, action);
        else if (key === 'want') void want(game, !wanted);
        else go(registrosHref(game.id));
      },
    };
  };
  const suggest = () => {
    if (isDemo) return void toast({ message: 'A votação fica nos clubes de verdade.' });
    const target = club ?? clubs[0];
    if (target) go(`/c/${target.slug}?aba=votacao`);
  };
  const loading = registros.load(game.id);
  loading.catch(() => undefined);
  return {
    shape: 'full',
    title: game.title,
    hub: <Hub game={game} />,
    items: [
      { key: 'log', label: 'Registrar', hint: status ? GAME_STATUS_LABELS[status] : undefined, icon: 'notebook-pen' },
      { key: 'favorite', label: favorite ? 'Remover dos favoritos' : 'Favoritar', short: 'Favorito', icon: 'heart', fill: favorite, active: favorite },
      { key: 'list', label: 'Adicionar a uma lista', short: 'Lista', icon: 'list-plus' },
      ...(clubs.length || isDemo ? [{ key: 'vote', label: 'Jogaria na votação', short: 'Votação', icon: 'circle-check' as const }] : []),
    ],
    onPick: (key, next) => {
      if (key === 'log') {
        const known = registros.cached(game.id);
        if (known) next(registroMenu(known));
        else loading.then((state) => next(registroMenu(state)), (error) => toast({ message: diaryErrorMessage(error), tone: 'error' }));
      } else if (key === 'list') toast({ message: LISTS_LATER });
      else if (key === 'favorite') void favorites.setFavorite(game, !favorite);
      else if (key === 'vote') suggest();
    },
  };
}

export function useGameMenu() {
  const tools = useMenuTools();
  const latest = useRef(tools);
  useEffect(() => {
    latest.current = tools;
  });
  return (subject: GameMenuSubject) => gameMenu(subject, latest.current);
}

