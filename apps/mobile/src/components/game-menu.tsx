import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { imageUrl } from '@/platform/config';
import { useFavoriteActions, useRegistroActions } from '@clube-do-jogo/client';
import { canWant, diaryErrorMessage, GAME_STATUS_LABELS, gameActions, gameMenuItems, gameActionShortLabels, latestRegistro, registroLabels, type GameRegistros, type GameStatus } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon } from '@/ui/base';
import { useCatalogSource } from '@/ui/catalog-image';
import type { QuickItem, QuickMenu } from '@/ui/hold-press';
import { toast } from '@/ui/overlayStore';
import { useAddToList } from './add-to-list';
import { useAddToVote } from './add-to-vote';
import { actionIcons } from './game-icons';
import type { RegistroGame } from './registro-store';
import { useGameActions } from './use-game-actions';

export interface GameMenuSubject {
  game: RegistroGame;
  status: GameStatus | null;
  favorite: boolean;
}

const HUB_COVER_WIDTH = 60;

function Hub({ game }: { game: RegistroGame }) {
  const cover = imageUrl(game.image_url);
  const { source, fallBack } = useCatalogSource(cover, HUB_COVER_WIDTH);
  return cover ? <Image source={source} onError={fallBack} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="gamepad-2" size={24} color="accent-fg" />;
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

const MENU_ICONS = { log: 'notebook-pen', favorite: 'heart', list: 'list-plus', vote: 'circle-check' } as const;

export const registrosHref = (gameId: string) => `/jogos/${encodeURIComponent(gameId)}/registros`;
export const notesHref = (gameId: string) => `/jogos/${encodeURIComponent(gameId)}/anotacoes`;

function useMenuTools() {
  const registros = useRegistroActions();
  const favorites = useFavoriteActions();
  const { run, want } = useGameActions();
  const { clubs, isDemo } = useApp();
  const addToVote = useAddToVote();
  const addToList = useAddToList();
  return { registros, favorites, run, want, inClubs: clubs.length > 0 || isDemo, addToVote, addToList };
}

function gameMenu({ game, status, favorite }: GameMenuSubject, { registros, favorites, run, want, inClubs, addToVote, addToList }: ReturnType<typeof useMenuTools>): QuickMenu {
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
  const loading = registros.load(game.id);
  loading.catch(() => undefined);
  return {
    shape: 'full',
    title: game.title,
    hub: <Hub game={game} />,
    items: gameMenuItems({ status, favorite, inClubs }).map((item) => ({ ...item, icon: MENU_ICONS[item.key], fill: item.key === 'favorite' ? favorite : undefined })),
    onPick: (key, next) => {
      if (key === 'log') {
        const known = registros.cached(game.id);
        if (known) next(registroMenu(known));
        else loading.then((state) => next(registroMenu(state)), (error) => toast({ message: diaryErrorMessage(error), tone: 'error' }));
      } else if (key === 'list') addToList(game);
      else if (key === 'favorite') void favorites.setFavorite(game, !favorite);
      else if (key === 'vote') void addToVote(game);
    },
  };
}

export type GameMenuOf = (subject: GameMenuSubject) => QuickMenu;

function useGameMenu(): GameMenuOf {
  const tools = useMenuTools();
  const latest = useRef(tools);
  useEffect(() => {
    latest.current = tools;
  });
  const [menuOf] = useState<GameMenuOf>(() => (subject: GameMenuSubject) => gameMenu(subject, latest.current));
  return menuOf;
}

const MenuScope = createContext<GameMenuOf | null>(null);

export function GameMenuScope({ children }: { children: ReactNode }) {
  return <MenuScope value={useGameMenu()}>{children}</MenuScope>;
}

export function useScopedGameMenu(): GameMenuOf {
  const menuOf = use(MenuScope);
  if (!menuOf) throw new Error('useScopedGameMenu precisa estar dentro de GameMenuScope.');
  return menuOf;
}
