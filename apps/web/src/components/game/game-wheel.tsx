"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Bookmark, CircleCheck, Gamepad2, Heart, History, ListPlus, NotebookPen } from "lucide-react";
import {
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
import { ClubMark } from "@/components/club/club-mark";
import { useClub, type Club } from "@/components/club-context";
import { actionIcons } from "@/components/diary/game-icons";
import { registrosHref } from "@/components/diary/parts";
import { personal, useDiary } from "@/components/diary/scope";
import { useDiaryActions } from "@/components/diary/use-diary-actions";
import { useShelves } from "@/components/diary/use-shelves";
import { AddToListSheet } from "@/components/game/add-to-list-sheet";
import { RegistroSheet } from "@/components/registros/registro-sheet";
import { useGameActions } from "@/components/registros/use-game-actions";
import { useRegistroActions } from "@/components/registros/use-registros";
import type { QuickItem, QuickMenu } from "@/components/ui/hold-press";
import { useToast } from "@/components/ui/toast";
import { useAppRouter } from "@/hooks/use-app-router";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { apiFetch } from "@/lib/api-client";
import { diaryKeys, fetchFavorites, type DiaryGame, type FavoriteEntry } from "@/lib/diary";
import { createClient } from "@/lib/supabase/client";
import { trackVote, voteBallot } from "@/lib/vote-ledger";
import { upsertVote } from "@/lib/votes";
import { shiftMonth } from "@/lib/utils";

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

const openCycles = new Map<string, { month: string | null; at: number }>();

let openVotes: { at: number; clubs: string; value: Array<{ club: Club; month: string }> } | null = null;

function knownOpenVotes(clubs: Club[]) {
  const ids = clubs.map((club) => club.id).join();
  return openVotes && openVotes.clubs === ids && Date.now() - openVotes.at < 60_000 ? openVotes.value : null;
}

async function loadOpenVotes(clubs: Club[]) {
  const known = knownOpenVotes(clubs);
  if (known) return known;
  const ids = clubs.map((club) => club.id).join();
  const months = await Promise.all(clubs.map((club) => openCycleMonth(club)));
  const value = clubs.flatMap((club, index) => (months[index] ? [{ club, month: months[index]! }] : []));
  openVotes = { at: Date.now(), clubs: ids, value };
  return value;
}

async function openCycleMonth(club: Club): Promise<string | null> {
  const cached = openCycles.get(club.id);
  if (cached && Date.now() - cached.at < 60_000) return cached.month;
  const { data, error } = await createClient(club.id)
    .from("club_cycles")
    .select("month")
    .eq("status", "active")
    .order("month", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const month = (data?.month as string | undefined) ?? null;
  openCycles.set(club.id, { month, at: Date.now() });
  return month;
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
  const { userId, isDemo } = useDiary();
  const { clubs } = useClub();
  const { showError } = useApp();
  const { show } = useToast();
  return { actions, registros, run, want, router, userId, isDemo, clubs, showError, show };
}

function gameMenu(
  { game, status, favorite, extra = [] }: GameMenuSubject,
  { actions, registros, run, want, router, userId, isDemo, clubs, showError, show }: ReturnType<typeof useMenuTools>,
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

  async function vote(club: Club, month: string) {
    const voteMonth = shiftMonth(month, 1);
    const supabase = createClient(club.id);
    const ballot = voteBallot(club.id, userId, voteMonth);
    const { error } = await trackVote(ballot, game.id, "would_play", () =>
      upsertVote(supabase, { clubId: club.id, userId: userId!, gameId: game.id, voteMonth, choice: "would_play" }),
    );
    if (error) return showError(error);
    void apiFetch("/api/push/voting-threshold", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clubId: club.id, action: "vote-saved", voteMonth, gameId: game.id }),
    }).catch(() => {});
    show({
      message: `“Jogaria” em ${game.title} · ${club.name}`,
      undo: () =>
        void trackVote(ballot, game.id, null, () =>
          supabase.from("votes").delete().eq("user_id", userId!).eq("game_id", game.id).eq("vote_month", voteMonth),
        ).then(({ error: undoError }) => undoError && showError(undoError)),
    });
  }

  async function suggest(next: (menu: QuickMenu) => void) {
    if (isDemo) return void show({ message: "A votação fica nos clubes de verdade." });
    let open = knownOpenVotes(clubs);
    if (!open)
      try {
        open = await loadOpenVotes(clubs);
      } catch (error) {
        return showError(error);
      }
    if (!open.length) return void show({ message: "Nenhum dos seus clubes está com votação aberta." });
    if (open.length === 1) return void vote(open[0].club, open[0].month);
    next({
      shape: "full",
      title: "Jogaria em qual clube?",
      hub: icon(CircleCheck),
      items: open.slice(0, 8).map(({ club }) => ({
        key: club.id,
        label: club.name,
        icon: <ClubMark club={club} className="size-6 text-[0.5625rem]" />,
      })),
      onPick: (key) => {
        const target = open!.find((item) => item.club.id === key);
        if (target) void vote(target.club, target.month);
      },
    });
  }

  if (clubs.length && !isDemo) void loadOpenVotes(clubs).catch(() => undefined);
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
        ? [{ key: "vote", label: "Jogaria na votação", short: "Votação", icon: icon(CircleCheck) }]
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
      else if (key === "vote") void suggest(next);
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
