import { useCallback, useMemo } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  fetchFollowedRegistros,
  fetchRegistros,
  removeRegistro,
  saveRegistro,
  saveWant,
  undoRegistro,
  type DataSupabaseClient,
  type FollowedRegistro,
  type RegistroResult,
  type RegistroTarget,
} from '@clube-do-jogo/data';
import { applyChange, type DiaryVisibility, type GameRegistros, type GameStatus, type RegistroChange } from '@clube-do-jogo/domain';
import { withoutRegistro } from '@/features/diary/registro-core';
import { getMobileSupabaseClient } from '@/platform';
import { useAppInternal } from './app-provider';
import { refreshAfterWrite } from './diary-queries';

type Context = ReturnType<typeof useAppInternal>;
type Answer = RegistroResult | null;

interface RegistroWrite {
  gameId: string;
  next?: GameRegistros;
  send: (supabase: DataSupabaseClient, target: RegistroTarget) => Promise<Answer>;
}

export interface WrittenRegistro {
  done: Promise<Answer>;
  undo: () => Promise<Answer>;
}

const NOTHING: GameRegistros = { status: null, registros: [] };
const WRITES = ['registro-writes'] as const;

function registrosKey({ sessionEpoch, userId }: Pick<Context, 'sessionEpoch' | 'userId'>, gameId: string | null | undefined) {
  return ['diary', sessionEpoch, userId, 'game', gameId] as const;
}

function account(): DataSupabaseClient {
  const client = getMobileSupabaseClient();
  if (!client) throw new Error('Entre na sua conta para continuar.');
  return client as DataSupabaseClient;
}

export function useGameRegistros(gameId: string | null | undefined) {
  const context = useAppInternal();
  const queryKey = registrosKey(context, gameId);
  return useQuery<GameRegistros, Error>({
    queryKey,
    enabled: context.ready && Boolean(context.userId) && Boolean(gameId),
    queryFn: () => (context.isDemo
      ? context.queryClient.getQueryData<GameRegistros>(queryKey) ?? NOTHING
      : fetchRegistros(account(), { userId: context.userId!, gameId: gameId! })),
  });
}

export function useFollowedRegistros(gameId: string) {
  const { ready, userId, isDemo, sessionEpoch } = useAppInternal();
  return useQuery<FollowedRegistro[], Error>({
    queryKey: ['diary', sessionEpoch, userId, 'followed', gameId],
    enabled: ready && Boolean(userId) && !isDemo,
    queryFn: () => fetchFollowedRegistros(account(), gameId),
  });
}

export function useRegistroWrites() {
  const { queryClient, sessionEpoch, userId, isDemo } = useAppInternal();
  const isLastWrite = () => queryClient.isMutating({ mutationKey: WRITES }) === 1;
  const { mutateAsync } = useMutation<Answer, Error, RegistroWrite, { previous?: GameRegistros }>({
    mutationKey: WRITES,
    scope: { id: 'registros' },
    mutationFn: async ({ gameId, next, send }) => {
      if (isDemo) return { ...(next ?? NOTHING), undo: null };
      if (!userId) throw new Error('Entre na sua conta para continuar.');
      return send(account(), { userId, gameId });
    },
    onMutate: async ({ gameId, next }) => {
      const queryKey = registrosKey({ sessionEpoch, userId }, gameId);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<GameRegistros>(queryKey);
      if (next) queryClient.setQueryData<GameRegistros>(queryKey, next);
      return { previous };
    },
    onSuccess: (answer, { gameId }) => {
      if (answer && isLastWrite()) {
        queryClient.setQueryData<GameRegistros>(registrosKey({ sessionEpoch, userId }, gameId), { status: answer.status, registros: answer.registros });
      }
    },
    onError: (_error, { gameId }, rollback) => {
      if (rollback?.previous && isLastWrite()) queryClient.setQueryData(registrosKey({ sessionEpoch, userId }, gameId), rollback.previous);
    },
    onSettled: () => {
      if (!isDemo && isLastWrite()) refreshAfterWrite(queryClient);
    },
  });

  const read = useCallback(
    (gameId: string) => queryClient.getQueryData<GameRegistros>(registrosKey({ sessionEpoch, userId }, gameId)),
    [queryClient, sessionEpoch, userId],
  );

  const write = useCallback((gameId: string, change: (current: GameRegistros) => GameRegistros, send: RegistroWrite['send']): WrittenRegistro => {
    const previous = read(gameId);
    const done = mutateAsync({ gameId, next: previous && change(previous), send });
    return {
      done,
      undo: () => mutateAsync({
        gameId,
        next: previous,
        send: async supabase => {
          const undo = (await done)?.undo;
          if (!undo) throw new Error('Não foi possível desfazer.');
          return undoRegistro(supabase, undo);
        },
      }),
    };
  }, [mutateAsync, read]);

  const save = useCallback((gameId: string, change: RegistroChange, expectedStatus: GameStatus | null, visibility: DiaryVisibility) => write(
    gameId,
    ({ registros }) => applyChange(registros, change, { userId: userId ?? '', gameId, visibility, now: new Date().toISOString() }),
    (supabase, target) => saveRegistro(supabase, target, change, expectedStatus),
  ), [userId, write]);

  const remove = useCallback((gameId: string, registroId: string) => write(
    gameId,
    ({ registros }) => withoutRegistro(registros, registroId),
    (supabase, target) => removeRegistro(supabase, target, registroId),
  ), [write]);

  const want = useCallback((gameId: string, wanted: boolean) => write(
    gameId,
    current => ({ ...current, status: wanted ? 'want' : null }),
    async (supabase, target) => {
      await saveWant(supabase, target, wanted);
      return null;
    },
  ), [write]);

  return useMemo(() => ({ read, save, remove, want }), [read, remove, save, want]);
}
