import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  addGameToClubVote,
  apiRoutes,
  readAddToVoteTarget,
  removeGameFromClubVote,
  voteSideEffectRequest,
  type DataSupabaseClient,
} from '@clube-do-jogo/data';
import {
  addToVoteLabels,
  addToVoteState,
  addToVoteStep,
  addToVoteToast,
  canAddToVote,
  knownAddToVoteOutcome,
  voteFailed,
  voteSaved,
  voteStarted,
  type AddToVoteOutcome,
  type AddToVoteTarget,
  type VoteChoice,
  type VoteLedger,
  type VoteSideEffect,
} from '@clube-do-jogo/domain';
import { keys } from './keys';
import { useClientSession, type ClientSession } from './session';

export interface VoteGame {
  id: string;
  title: string;
}

export interface VoteClub {
  id: string;
  name: string;
}

export interface VoteLedgerStore {
  update(ballot: string, change: (ledger: VoteLedger) => VoteLedger): void;
}

export type ApiRequest = (path: string, init?: RequestInit) => Promise<Response>;

export interface AddToVoteDeps {
  clientFor: (clubId: string) => DataSupabaseClient | null;
  ledger: VoteLedgerStore;
  request: ApiRequest;
}

export function voteBallot(clubId: string | null | undefined, userId: string | null | undefined, voteMonth: string) {
  return `${clubId ?? 'none'}:${userId ?? 'anonymous'}:${voteMonth}`;
}

export async function trackVote<T extends { error: unknown }>(
  ledger: VoteLedgerStore,
  ballot: string,
  gameId: string,
  choice: VoteChoice | null,
  save: () => PromiseLike<T>,
): Promise<T> {
  ledger.update(ballot, (current) => voteStarted(current, gameId, choice));
  try {
    const result = await save();
    ledger.update(ballot, (current) => (result.error ? voteFailed(current, gameId) : voteSaved(current, gameId, choice)));
    return result;
  } catch (error) {
    ledger.update(ballot, (current) => voteFailed(current, gameId));
    throw error;
  }
}

export function sendVoteSideEffects(request: ApiRequest, effects: readonly VoteSideEffect[]) {
  for (const effect of effects) {
    const { route, body } = voteSideEffectRequest(effect);
    void request(apiRoutes[route].path, {
      method: apiRoutes[route].method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => undefined);
  }
}

export interface AddToVoteActions {
  readTarget(clubId: string, gameId: string): Promise<AddToVoteTarget>;
  add(clubId: string, gameId: string, voteMonth: string): Promise<AddToVoteOutcome>;
  remove(clubId: string, gameId: string, voteMonth: string): Promise<{ error: unknown }>;
}

const pendingAdds = new Map<string, Promise<AddToVoteOutcome>>();

export function addToVoteActions(userId: string, deps: AddToVoteDeps): AddToVoteActions {
  const client = (clubId: string) => {
    const supabase = deps.clientFor(clubId);
    if (!supabase) throw new Error('Entre na sua conta para continuar.');
    return supabase;
  };
  return {
    readTarget: (clubId, gameId) => readAddToVoteTarget(client(clubId), { clubId, userId, gameId }),
    add(clubId, gameId, voteMonth) {
      const key = `${userId}:${clubId}:${gameId}:${voteMonth}`;
      const running = pendingAdds.get(key);
      if (running) return running;
      const run = (async (): Promise<AddToVoteOutcome> => {
        try {
          const supabase = client(clubId);
          const result = await trackVote(deps.ledger, voteBallot(clubId, userId, voteMonth), gameId, 'would_play', () =>
            addGameToClubVote(supabase, { clubId, userId, gameId, voteMonth }),
          );
          sendVoteSideEffects(deps.request, result.effects);
          return result.outcome;
        } catch {
          return 'failed';
        }
      })();
      pendingAdds.set(key, run);
      void run.finally(() => pendingAdds.delete(key));
      return run;
    },
    remove(clubId, gameId, voteMonth) {
      return trackVote(deps.ledger, voteBallot(clubId, userId, voteMonth), gameId, null, () =>
        removeGameFromClubVote(client(clubId), { clubId, userId, gameId, voteMonth }),
      );
    },
  };
}

export type AddToVoteRowResult = [clubId: string, outcome: AddToVoteOutcome];

export function addToChosenClubs(
  actions: Pick<AddToVoteActions, 'add'>,
  gameId: string,
  chosen: readonly string[],
  targets: ReadonlyMap<string, AddToVoteTarget | null>,
): Promise<AddToVoteRowResult[]> {
  return Promise.all(
    chosen.map(async (clubId): Promise<AddToVoteRowResult> => {
      const target = targets.get(clubId);
      if (!target) return [clubId, 'failed'];
      if (!canAddToVote(target)) return [clubId, knownAddToVoteOutcome(addToVoteState(target)) ?? 'blocked'];
      return [clubId, await actions.add(clubId, gameId, target.voteMonth!)];
    }),
  );
}

export interface AddToVoteFlow {
  clubs: readonly VoteClub[];
  currentClubId: string | null;
  openPicker: (game: VoteGame, currentClubId: string | null) => void;
  showError: (error: unknown) => void;
}

export async function runAddToVote(
  session: Pick<ClientSession, 'isDemo' | 'userId' | 'notify'>,
  actions: AddToVoteActions | null,
  flow: AddToVoteFlow,
  game: VoteGame,
): Promise<void> {
  const { show } = session.notify;
  const step = addToVoteStep({ isDemo: session.isDemo, signedIn: Boolean(session.userId), clubCount: flow.clubs.length });
  if (step === 'demo') return void show({ message: addToVoteLabels.demo });
  if (step === 'no-clubs' || !actions) return void show({ message: addToVoteLabels.noClubs });
  if (step === 'pick') return flow.openPicker(game, flow.currentClubId);
  const [club] = flow.clubs;
  let target: AddToVoteTarget;
  try {
    target = await actions.readTarget(club.id, game.id);
  } catch (error) {
    return flow.showError(error);
  }
  const known = knownAddToVoteOutcome(addToVoteState(target));
  const outcome = known ?? (await actions.add(club.id, game.id, target.voteMonth!));
  const message = addToVoteToast(outcome, game.title, club.name);
  if (outcome !== 'added') return void show(outcome === 'failed' ? { message, tone: 'error' } : { message });
  show({
    message,
    undo: () =>
      void actions.remove(club.id, game.id, target.voteMonth!).then(
        ({ error }) => error && flow.showError(error),
        (error: unknown) => flow.showError(error),
      ),
  });
}

export function useAddToVoteActions(deps: AddToVoteDeps): AddToVoteActions | null {
  const session = useClientSession();
  const { userId, isDemo } = session;
  const queryClient = useQueryClient();
  return useMemo(() => {
    if (!userId || isDemo) return null;
    const actions = addToVoteActions(userId, deps);
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ['club'] });
      void queryClient.invalidateQueries({ queryKey: keys.pendingVotes(session) });
    };
    return {
      readTarget: actions.readTarget,
      add: (clubId, gameId, voteMonth) =>
        actions.add(clubId, gameId, voteMonth).then((outcome) => {
          if (outcome === 'added') refresh();
          return outcome;
        }),
      remove: (clubId, gameId, voteMonth) =>
        actions.remove(clubId, gameId, voteMonth).then((result) => {
          if (!result.error) refresh();
          return result;
        }),
    };
  }, [deps, isDemo, queryClient, session, userId]);
}

export function useAddToVote(deps: AddToVoteDeps, flow: AddToVoteFlow) {
  const session = useClientSession();
  const actions = useAddToVoteActions(deps);
  const state = useRef({ session, actions, flow });
  useEffect(() => {
    state.current = { session, actions, flow };
  });
  return useCallback((game: VoteGame) => runAddToVote(state.current.session, state.current.actions, state.current.flow, game), []);
}
