import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { keys, useClientSession, voteLedger } from '@clube-do-jogo/client';
import { addGameToClubVote, readAddToVoteTarget, removeGameFromClubVote, type ClubMembership, type DataClient } from '@clube-do-jogo/data';
import {
  addToVoteConfirmLabel,
  addToVoteLabels,
  addToVoteState,
  addToVoteStateLabel,
  addToVoteStep,
  addToVoteToast,
  canAddToVote,
  clubErrorMessage,
  initialAddToVoteSelection,
  knownAddToVoteOutcome,
  trackVote,
  voteBallot,
  type AddToVoteOutcome,
  type AddToVoteTarget,
} from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { getMobileClubSupabaseClient } from '@/platform/supabase';
import { haptic, Icon, Press, Text, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { Skeleton } from '@/ui/feedback';
import { box, toast } from '@/ui/overlayStore';
import { Sheet } from '@/ui/sheet';
import { ClubMark } from '../club/ClubSwitcher';
import { useTones, type Tone } from './tone';

export interface VoteGame {
  id: string;
  title: string;
}

type Request = { game: VoteGame; open: boolean; clubId: string | null; seq: number };
const request = box<Request | null>(null);

function supabaseFor(clubId: string) {
  const client = getMobileClubSupabaseClient(clubId);
  if (!client) throw new Error('Configure o Supabase para votar.');
  return client;
}

function readTarget(club: ClubMembership, game: VoteGame, userId: string) {
  return readAddToVoteTarget(supabaseFor(club.id), { clubId: club.id, userId, gameId: game.id });
}

async function addToClub(club: ClubMembership, game: VoteGame, userId: string, voteMonth: string, dataClient: DataClient): Promise<AddToVoteOutcome> {
  try {
    const result = await trackVote(voteLedger, voteBallot(club.id, userId, voteMonth), game.id, 'would_play', () =>
      addGameToClubVote(supabaseFor(club.id), { clubId: club.id, userId, gameId: game.id, voteMonth }),
    );
    dataClient.sendVoteSideEffects(result.effects);
    return result.outcome;
  } catch {
    return 'failed';
  }
}

function removeFromClub(club: ClubMembership, game: VoteGame, userId: string, voteMonth: string) {
  return trackVote(voteLedger, voteBallot(club.id, userId, voteMonth), game.id, null, () =>
    removeGameFromClubVote(supabaseFor(club.id), { clubId: club.id, userId, gameId: game.id, voteMonth }),
  );
}

export function useAddToVote() {
  const app = useApp();
  const session = useClientSession();
  const queryClient = useQueryClient();
  const latest = useRef({ app, session, queryClient });
  useEffect(() => {
    latest.current = { app, session, queryClient };
  });
  return async (game: VoteGame) => {
    const { app, session, queryClient } = latest.current;
    const { userId, isDemo, clubs, club } = app;
    const step = addToVoteStep({ isDemo, signedIn: !!userId, clubCount: clubs.length });
    if (step === 'demo') return void toast({ message: addToVoteLabels.demo });
    if (step === 'no-clubs' || !userId) return void toast({ message: addToVoteLabels.noClubs });
    if (step === 'pick') return request.set({ game, open: true, clubId: club?.id ?? null, seq: (request.get()?.seq ?? 0) + 1 });
    const [only] = clubs;
    let target: AddToVoteTarget;
    try {
      target = await readTarget(only, game, userId);
    } catch (error) {
      return void toast({ message: clubErrorMessage(error), tone: 'error' });
    }
    const known = knownAddToVoteOutcome(addToVoteState(target));
    const outcome = known ?? (await addToClub(only, game, userId, target.voteMonth!, session.dataClient));
    const message = addToVoteToast(outcome, game.title, only.name);
    if (outcome !== 'added') return void toast({ message, tone: outcome === 'failed' ? 'error' : 'default' });
    haptic.done();
    void queryClient.invalidateQueries({ queryKey: ['club'] });
    toast({
      message,
      undo: () =>
        void removeFromClub(only, game, userId, target.voteMonth!).then(({ error }) => {
          if (error) toast({ message: clubErrorMessage(error), tone: 'error' });
          void queryClient.invalidateQueries({ queryKey: keys.club(session) });
        }),
    });
  };
}

type Row = { status: 'loading' } | { status: 'error' } | { status: 'ready'; target: AddToVoteTarget };

const OUTCOMES: Record<AddToVoteOutcome, { icon: IconName; tone: Tone | null }> = {
  added: { icon: 'check', tone: 'positive' },
  already: { icon: 'circle-check', tone: null },
  limit: { icon: 'circle-slash', tone: 'warning' },
  blocked: { icon: 'ban', tone: 'warning' },
  failed: { icon: 'triangle-alert', tone: 'negative' },
};

function OutcomeBadge({ outcome }: { outcome: AddToVoteOutcome }) {
  const tones = useTones();
  const { icon, tone } = OUTCOMES[outcome];
  const color = tone ? tones[tone].text : undefined;
  return (
    <View className="flex-row items-center gap-1.5">
      <Icon name={icon} size={16} strokeWidth={2.4} color={color ?? 'label-2'} />
      <Text className="text-subhead font-semibold text-label-2" style={color ? { color } : undefined}>
        {addToVoteLabels.outcomes[outcome]}
      </Text>
    </View>
  );
}

export function AddToVoteLayer() {
  const current = request.useValue();
  if (!current) return null;
  return <AddToVoteSheet key={`${current.game.id}:${current.seq}`} current={current} />;
}

function AddToVoteSheet({ current: { game, open, clubId, seq } }: { current: Request }) {
  const { userId, clubs } = useApp();
  const session = useClientSession();
  const queryClient = useQueryClient();
  const tones = useTones();
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(clubs.map((club) => [club.id, { status: 'loading' }])));
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const [results, setResults] = useState<Record<string, AddToVoteOutcome> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void Promise.all(
      clubs.map((club) =>
        readTarget(club, game, userId).then(
          (target): [string, Row] => [club.id, { status: 'ready', target }],
          (): [string, Row] => [club.id, { status: 'error' }],
        ),
      ),
    ).then((entries) => {
      if (!alive) return;
      setRows(Object.fromEntries(entries));
      const targets = entries.flatMap(([, row]) => (row.status === 'ready' ? [row.target] : []));
      setSelected((chosen) => chosen ?? new Set(initialAddToVoteSelection(targets, clubId)));
    });
    return () => {
      alive = false;
    };
  }, [clubId, clubs, game, userId]);

  const loading = Object.values(rows).some((row) => row.status === 'loading');
  const chosen = selected ?? new Set<string>();

  const toggle = (id: string) => {
    haptic.tick();
    setSelected((current) => {
      const next = new Set(current ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const confirm = async () => {
    if (!userId || !chosen.size) return;
    setSaving(true);
    const entries = await Promise.all(
      clubs
        .filter((club) => chosen.has(club.id))
        .map(async (club): Promise<[string, AddToVoteOutcome]> => {
          const row = rows[club.id];
          if (row?.status !== 'ready') return [club.id, 'failed'];
          if (!canAddToVote(row.target)) return [club.id, knownAddToVoteOutcome(addToVoteState(row.target)) ?? 'blocked'];
          return [club.id, await addToClub(club, game, userId, row.target.voteMonth!, session.dataClient)];
        }),
    );
    setResults(Object.fromEntries(entries));
    setSaving(false);
    if (entries.some(([, outcome]) => outcome === 'added')) {
      haptic.done();
      void queryClient.invalidateQueries({ queryKey: ['club'] });
    }
  };

  const close = () => request.set({ game, open: false, clubId, seq });

  const footer = results ? (
    <Button block title={addToVoteLabels.done} onPress={close} />
  ) : (
    <Button block title={addToVoteConfirmLabel(chosen.size)} loading={saving} disabled={loading || chosen.size === 0} onPress={() => void confirm()} />
  );

  return (
    <Sheet open={open} onClose={close} onClosed={() => request.set(null)} title={addToVoteLabels.title} description={game.title} footer={footer}>
      <View className="gap-3">
        <Text className="px-1 text-subhead text-label-2">{addToVoteLabels.description}</Text>
        <View className="overflow-hidden rounded-card bg-surface-card">
          {clubs.map((club, index) => {
            const row = rows[club.id] ?? { status: 'loading' };
            const outcome = results?.[club.id];
            const target = row.status === 'ready' ? row.target : null;
            const state = target ? addToVoteState(target) : null;
            const selectable = !results && state === 'open';
            const checked = selectable && chosen.has(club.id);
            const status =
              row.status === 'loading' ? (
                <Skeleton className="mt-1 h-3.5 w-28" />
              ) : row.status === 'error' ? (
                <Text className="mt-0.5 text-subhead" style={{ color: tones.negative.text }}>
                  {addToVoteLabels.loadFailed}
                </Text>
              ) : (
                <View className="mt-0.5 flex-row items-center gap-1">
                  {state === 'locked' ? <Icon name="lock" size={14} color="label-2" /> : null}
                  <Text className="text-subhead text-label-2">{addToVoteStateLabel(state!, target!.myChoice)}</Text>
                </View>
              );
            const body = (
              <>
                <ClubMark club={club} />
                <View className="min-w-0 flex-1 py-2.5">
                  <Text numberOfLines={1} className="text-body">
                    {club.name}
                  </Text>
                  {!(results && outcome) ? status : null}
                </View>
              </>
            );
            const divider = index ? 'border-t-hairline border-separator' : '';
            if (results)
              return (
                <View key={club.id} className={`min-h-[60px] flex-row items-center gap-3 px-4 ${divider}`}>
                  {body}
                  {outcome ? <OutcomeBadge outcome={outcome} /> : null}
                </View>
              );
            return (
              <Press
                key={club.id}
                feedback="row"
                disabled={!selectable}
                accessibilityRole="checkbox"
                accessibilityState={{ checked, disabled: !selectable }}
                label={club.name}
                onPress={() => toggle(club.id)}
                className={`min-h-[60px] flex-row items-center gap-3 px-4 ${divider}`}
              >
                {body}
                <View
                  className={`size-6 items-center justify-center rounded-full ${checked ? 'bg-accent-solid' : 'border-2 border-separator'}`}
                  style={{ opacity: selectable ? 1 : 0 }}
                >
                  {checked ? <Icon name="check" size={16} strokeWidth={3} color="accent-fg" /> : null}
                </View>
              </Press>
            );
          })}
        </View>
      </View>
    </Sheet>
  );
}
