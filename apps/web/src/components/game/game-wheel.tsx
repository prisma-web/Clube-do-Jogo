"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Bookmark, CircleCheck, Gamepad2, Heart, History, ListPlus, NotebookPen } from "lucide-react";
import {
  addToVoteLabels,
  canWant,
  GAME_STATUS_LABELS,
  gameActions,
  gameActionShortLabels,
  latestRegistro,
  registroLabels,
  type GameRegistros,
  type GameStatus,
} from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-context";
import { actionIcons } from "@/components/diary/game-icons";
import { registrosHref } from "@/components/diary/parts";
import { personal, useDiary } from "@/components/diary/scope";
import { useDiaryActions } from "@/components/diary/use-diary-actions";
import { useShelves } from "@/components/diary/use-shelves";
import { AddToListSheet } from "@/components/game/add-to-list-sheet";
import { AddToVoteLayer, useAddToVote } from "@/components/game/add-to-vote";
import { RegistroSheet } from "@/components/registros/registro-sheet";
import { useGameActions } from "@/components/registros/use-game-actions";
import { useRegistroActions } from "@/components/registros/use-registros";
import type { QuickItem, QuickMenu } from "@/components/ui/hold-press";
import { useAppRouter } from "@/hooks/use-app-router";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { diaryKeys, fetchFavorites, type DiaryGame, type FavoriteEntry } from "@/lib/diary";

type ListRequest = { game: DiaryGame | null; open: boolean };
let listRequest: ListRequest = { game: null, open: false };
const listListeners = new Set<() => void>();
const setListRequest = (next: ListRequest) => {
  listRequest = next;
  listListeners.forEach((listener) => listener());
};
const subscribeList = (callback: () => void) => {
  listListeners.add(callback);
  return () => void listListeners.delete(callback);
};
const getListRequest = () => listRequest;

export const GameSheetsLayer = personal(function GameSheetsLayer() {
  const { game, open } = useSyncExternalStore(subscribeList, getListRequest, getListRequest);
  return (
    <>
      <RegistroSheet />
      <AddToVoteLayer />
      {game && (
        <AddToListSheet key={game.id} open={open} onOpenChange={(next) => !next && setListRequest({ game, open: false })} game={game} />
      )}
    </>
  );
});

export interface ExtraGameAction {
  key: string;
  label: string;
  short?: string;
  icon: React.ReactNode;
  onPick: () => void;
}

export interface GameMenuSubject {
  game: DiaryGame;
  status: GameStatus | null;
  favorite: boolean;
  extra?: readonly ExtraGameAction[];
}

export function useGameMarks() {
  const { supabase, userId, isDemo } = useDiary();
  const shelves = useShelves();
  const favorites = useStaleQuery<FavoriteEntry[]>(
    diaryKeys.favorites(userId || ""),
    () => (isDemo ? Promise.resolve([]) : fetchFavorites(supabase, userId!)),
    Boolean(userId),
    { isEmpty: (entries) => entries.length === 0 },
  );
  return useMemo(
    () => ({
      status: new Map((shelves.data || []).map((entry) => [entry.game.id, entry.status])),
      favorites: new Set((favorites.data || []).map((entry) => entry.game.id)),
    }),
    [favorites.data, shelves.data],
  );
}

const icon = (Icon: typeof Bookmark, props?: { fill?: boolean }) => (
  <Icon aria-hidden strokeWidth={2.1} className={props?.fill ? "fill-current" : undefined} />
);

function Hub({ game }: { game: DiaryGame }) {
  return game.image_url ? (
    <img src={game.image_url} alt="" draggable={false} className="size-full object-cover" />
  ) : (
    <Gamepad2 aria-hidden />
  );
}

function useMenuTools() {
  const actions = useDiaryActions();
  const registros = useRegistroActions();
  const { run, want } = useGameActions();
  const router = useAppRouter();
  const { clubs } = useClub();
  const { showError } = useApp();
  const addToVote = useAddToVote();
  return { actions, registros, run, want, router, clubs, showError, addToVote };
}

function gameMenu(
  { game, status, favorite, extra = [] }: GameMenuSubject,
  { actions, registros, run, want, router, clubs, showError, addToVote }: ReturnType<typeof useMenuTools>,
): QuickMenu {
  const registroMenu = (state: GameRegistros): QuickMenu => {
    const choices = gameActions(state.status, latestRegistro(state.registros));
    const wanted = state.status === "want";
    return {
      shape: "half",
      title: state.status ? GAME_STATUS_LABELS[state.status] : "Registrar",
      hub: <Hub game={game} />,
      items: [
        ...(canWant(state.status) ? [{ key: "want", label: GAME_STATUS_LABELS.want, icon: icon(Bookmark, { fill: wanted }), active: wanted }] : []),
        ...(state.registros.length ? [{ key: "registros", label: registroLabels.section, short: "Registros", icon: icon(History) }] : []),
        ...choices.map<QuickItem>(({ id, label }) => ({ key: id, label, short: gameActionShortLabels[id], icon: icon(actionIcons[id]) })),
      ],
      onPick: (key) => {
        const action = choices.find(({ id }) => id === key);
        if (action) void run(game, action);
        else if (key === "want") void want(game, !wanted);
        else router.push(registrosHref(game.id));
      },
    };
  };

  const loading = registros.load(game.id);
  loading.catch(() => undefined);
  return {
    shape: "full",
    title: game.title,
    hub: <Hub game={game} />,
    items: [
      { key: "log", label: "Registrar", hint: status ? GAME_STATUS_LABELS[status] : undefined, icon: icon(NotebookPen) },
      {
        key: "favorite",
        label: favorite ? "Remover dos favoritos" : "Favoritar",
        short: "Favorito",
        icon: icon(Heart, { fill: favorite }),
        active: favorite,
      },
      { key: "list", label: "Adicionar a uma lista", short: "Lista", icon: icon(ListPlus) },
      ...(clubs.length
        ? [{ key: "vote", label: addToVoteLabels.action, short: addToVoteLabels.short, icon: icon(CircleCheck) }]
        : []),
      ...extra.map(({ key, label, short, icon: node }) => ({ key, label, short, icon: node })),
    ],
    onPick: (key, next) => {
      const own = extra.find((action) => action.key === key);
      if (own) own.onPick();
      else if (key === "log") {
        const known = registros.cached(game.id);
        if (known) next(registroMenu(known));
        else loading.then((state) => next(registroMenu(state)), showError);
      } else if (key === "list") setListRequest({ game, open: true });
      else if (key === "favorite") void actions.setFavorite(game, !favorite);
      else if (key === "vote") void addToVote(game);
    },
  };
}

export function useGameMenu() {
  const tools = useMenuTools();
  const latest = useRef(tools);
  useEffect(() => {
    latest.current = tools;
  });
  return useCallback((subject: GameMenuSubject) => gameMenu(subject, latest.current), []);
}
