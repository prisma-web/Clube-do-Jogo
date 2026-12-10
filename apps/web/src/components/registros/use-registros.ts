"use client";

import { useMemo, useSyncExternalStore } from "react";
import { fetchRegistros, removeRegistro, saveRegistro, saveWant, undoRegistro, type RegistroResult, queryKeys, queryInvalidations } from "@clube-do-jogo/data";
import {
  applyChange,
  compareEntries,
  formChange,
  GAME_STATUS_LABELS,
  instantChange,
  latestRegistro,
  registroMessages,
  todayISO,
  type DiaryVisibility,
  type GameLog,
  type GameRegistros,
  type GameStatus,
  type InstantActionId,
  type RegistroForm,
} from "@clube-do-jogo/domain";
import { patchQuery, refreshQuery, useDiary } from "@/components/diary/scope";
import { useToast } from "@/components/ui/toast";
import { getQueryData, invalidateStaleQueries, prefetchStaleQuery, setQueryData, useStaleQuery } from "@/hooks/use-stale-query";
import { demoRegistros, keepDemoRegistros } from "@/lib/demo-registros";
import { diaryErrorMessage } from "@/lib/diary";
import { fetchDiaryVisibility, fetchProfileStats, shelfRatings, type DiaryGame, type DiaryPage, type ShelfEntry } from "@clube-do-jogo/data";

const turns = new Map<string, number>();
const queue = new Map<string, Promise<unknown>>();
const saved = new Map<string, number>();
const savedListeners = new Set<() => void>();

const bump = (counter: Map<string, number>, gameId: string) => {
  const next = (counter.get(gameId) ?? 0) + 1;
  counter.set(gameId, next);
  return next;
};

export function useSavedRegistros(gameId: string | null | undefined) {
  return useSyncExternalStore(
    (listener) => {
      savedListeners.add(listener);
      return () => void savedListeners.delete(listener);
    },
    () => (gameId && saved.get(gameId)) || 0,
    () => 0,
  );
}

export function useGameRegistros(gameId: string) {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<GameRegistros>(
    queryKeys.diary.registros(gameId),
    () => (isDemo ? Promise.resolve(demoRegistros(gameId)) : fetchRegistros(supabase, { userId: userId!, gameId })),
    Boolean(userId),
  );
}

function shelfWith(entries: ShelfEntry[], game: DiaryGame, { status, registros }: GameRegistros): ShelfEntry[] {
  const known = entries.find((entry) => entry.game.id === game.id);
  const rest = entries.filter((entry) => entry.game.id !== game.id);
  if (!status) return rest;
  const entry = { game: known?.game ?? game, status, ...shelfRatings(registros) };
  if (known?.status === status) return entries.map((item) => (item === known ? { ...entry, updated_at: known.updated_at } : item));
  return [{ ...entry, updated_at: new Date().toISOString() }, ...rest];
}

function diaryWith(page: DiaryPage, game: DiaryGame, registros: readonly GameLog[]): DiaryPage {
  const known = page.entries.find((entry) => entry.game_id === game.id)?.game ?? game;
  const oldest = page.entries.at(-1);
  const entries = registros
    .map((registro) => ({ ...registro, game: known }))
    .filter((entry) => !page.hasMore || !oldest || compareEntries(entry, oldest) <= 0);
  return { ...page, entries: [...page.entries.filter((entry) => entry.game_id !== game.id), ...entries].sort(compareEntries) };
}

export interface SaveOptions {
  onFail?: (error: string) => void;
  quiet?: boolean;
}

type Undo = () => Promise<unknown>;

export function useRegistroActions() {
  const { supabase, userId, isDemo, cacheKey } = useDiary();
  const { show, dismiss } = useToast();

  return useMemo(() => {
    const me = userId || "";
    const keyOf = (gameId: string) => cacheKey(queryKeys.diary.registros(gameId));
    const target = (gameId: string) => ({ userId: me, gameId });
    const read = (gameId: string) => (isDemo ? Promise.resolve(demoRegistros(gameId)) : fetchRegistros(supabase, target(gameId)));
    const load = (gameId: string) => prefetchStaleQuery<GameRegistros>(keyOf(gameId), () => read(gameId));
    const cached = (gameId: string) => getQueryData<GameRegistros>(keyOf(gameId));

    function place(game: DiaryGame, next: GameRegistros) {
      const state: GameRegistros = { status: next.status, registros: next.registros };
      if (isDemo) keepDemoRegistros(game, state);
      setQueryData<GameRegistros>(keyOf(game.id), state);
      void patchQuery<ShelfEntry[]>(cacheKey(queryKeys.diary.shelves(me)), (entries) => shelfWith(entries, game, state));
      void patchQuery<DiaryPage>(cacheKey(queryKeys.diary.logs(me)), (page) => diaryWith(page, game, state.registros));
    }

    function settle(gameId: string) {
      bump(saved, gameId);
      savedListeners.forEach((listener) => listener());
      if (isDemo) return;
      queryInvalidations.afterRegistroSaved(me).forEach(invalidateStaleQueries);
      void refreshQuery(cacheKey(queryKeys.diary.stats(me)), () => fetchProfileStats(supabase, me));
    }

    async function commit<T>(game: DiaryGame, before: GameRegistros, next: GameRegistros, send: () => Promise<T>, onSaved: (result: T) => GameRegistros) {
      const turn = bump(turns, game.id);
      place(game, next);
      const sending = (queue.get(game.id) ?? Promise.resolve()).then(send);
      queue.set(
        game.id,
        sending.catch(() => undefined),
      );
      try {
        const result = await sending;
        if (turns.get(game.id) === turn) place(game, onSaved(result));
        settle(game.id);
        return result;
      } catch (error) {
        place(game, await read(game.id).catch(() => before));
        throw error;
      }
    }

    function change(
      game: DiaryGame,
      before: GameRegistros,
      next: GameRegistros,
      send: () => Promise<RegistroResult>,
      message: string,
      { onFail, quiet }: SaveOptions = {},
    ): Undo {
      const fail = (error: unknown) => show({ message: diaryErrorMessage(error), tone: "error" });
      const sending = commit(game, before, next, isDemo ? () => Promise.resolve({ ...next, undo: null }) : send, (result) => result);
      sending.catch((error) => {
        if (!onFail) return fail(error);
        dismiss();
        onFail(diaryErrorMessage(error));
      });
      const undo = () =>
        commit(
          game,
          next,
          before,
          async () => {
            const done = await sending.catch(() => null);
            return done?.undo ? undoRegistro(supabase, done.undo) : isDemo ? before : read(game.id);
          },
          (result) => result,
        ).catch(fail);
      if (!quiet) show({ message, undo: () => void undo() });
      return undo;
    }

    function saveForm(game: DiaryGame, form: RegistroForm, before: GameRegistros, options?: SaveOptions): Undo {
      const registro = formChange(form);
      const next = applyChange(before.registros, registro, {
        userId: me,
        gameId: game.id,
        visibility: form.visibility,
        now: new Date().toISOString(),
      });
      return change(game, before, next, () => saveRegistro(supabase, target(game.id), registro, form.expectedStatus), registroMessages.saved, options);
    }

    async function act(game: DiaryGame, action: InstantActionId, options?: SaveOptions & { status?: "paused" }): Promise<Undo> {
      const before = await load(game.id);
      const latest = latestRegistro(before.registros);
      const registro = { ...instantChange(action, { latest, newId: crypto.randomUUID(), today: todayISO() }), ...(options?.status && { status_after: options.status }) };
      const next = applyChange(before.registros, registro, {
        userId: me,
        gameId: game.id,
        visibility: getQueryData<DiaryVisibility>(cacheKey(queryKeys.diary.visibility)) ?? "public",
        now: new Date().toISOString(),
      });
      const expected = latest?.id === registro.id ? latest.status_after : null;
      return change(game, before, next, () => saveRegistro(supabase, target(game.id), registro, expected), registroMessages[action], options);
    }

    function remove(game: DiaryGame, registro: GameLog, before: GameRegistros): Undo {
      const registros = before.registros.filter(({ id }) => id !== registro.id);
      const status = latestRegistro(registros)?.status_after ?? null;
      return change(game, before, { status, registros }, () => removeRegistro(supabase, target(game.id), registro.id), registroMessages.removed);
    }

    async function setWant(game: DiaryGame, want: boolean, options: SaveOptions = {}): Promise<void> {
      const before = await load(game.id);
      if (before.status && before.status !== "want") return;
      const status: GameStatus | null = want ? "want" : null;
      if (!options.quiet)
        show({
          message: want ? GAME_STATUS_LABELS.want : `Saiu de ${GAME_STATUS_LABELS.want}`,
          undo: () => void setWant(game, !want, { quiet: true }),
        });
      const next = { ...before, status };
      await commit(game, before, next, () => (isDemo ? Promise.resolve() : saveWant(supabase, target(game.id), want)), () => next).catch((error) =>
        show({ message: diaryErrorMessage(error), tone: "error" }),
      );
    }

    const defaultVisibility = () =>
      isDemo
        ? Promise.resolve<DiaryVisibility>("public")
        : prefetchStaleQuery(cacheKey(queryKeys.diary.visibility), () => fetchDiaryVisibility(supabase, me), 300_000).catch((): DiaryVisibility => "public");

    return { load, cached, act, saveForm, remove, setWant, defaultVisibility };
  }, [cacheKey, dismiss, isDemo, show, supabase, userId]);
}
