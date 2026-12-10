import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { addToChosenClubs, useAddToVote as useSharedAddToVote, useAddToVoteActions, type AddToVoteDeps, type VoteGame } from '@clube-do-jogo/client';
import {
  addToVoteConfirmLabel,
  addToVoteLabels,
  addToVoteState,
  addToVoteStateLabel,
  canAddToVote,
  initialAddToVoteSelection,
  userErrorMessage,
  type AddToVoteOutcome,
  type AddToVoteTarget,
} from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { createMobileApiTransport, getMobileClubSupabaseClient, getMobileSupabaseClient } from '@/platform';
import { voteLedgerStore } from '@/state/vote-ledger';
import { Icon, Press, Text, haptic, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { ClubMark } from '@/components/club-mark';
import { Skeleton } from '@/ui/feedback';
import { Card } from '@/ui/list';
import { box, toast } from '@/ui/overlayStore';
import { Sheet } from '@/ui/sheet';

const deps: AddToVoteDeps = {
  clientFor: (clubId) => getMobileClubSupabaseClient(clubId),
  ledger: voteLedgerStore,
  request: (path, init) => createMobileApiTransport(getMobileSupabaseClient()).request(path, init),
};

type Request = { game: VoteGame; open: boolean; clubId: string | null; seq: number };
const request = box<Request | null>(null);

const showError = (error: unknown) => void toast({ message: userErrorMessage(error, addToVoteLabels.outcomes.failed), tone: 'error' });

export function useAddToVote() {
  const { clubs, club } = useApp();
  return useSharedAddToVote(deps, {
    clubs,
    currentClubId: club?.id ?? null,
    openPicker: (game, clubId) => request.set({ game, clubId, open: true, seq: (request.get()?.seq ?? 0) + 1 }),
    showError,
  });
}

type Row = { status: 'loading' } | { status: 'error' } | { status: 'ready'; target: AddToVoteTarget };

const OUTCOME_LOOK: Record<AddToVoteOutcome, { icon: IconName; color: string }> = {
  added: { icon: 'check', color: 'sys-green' },
  already: { icon: 'circle-check', color: 'label-2' },
  limit: { icon: 'circle-slash', color: 'sys-orange' },
  blocked: { icon: 'ban', color: 'sys-orange' },
  failed: { icon: 'triangle-alert', color: 'sys-red' },
};

const OUTCOME_TEXT: Record<AddToVoteOutcome, string> = {
  added: 'text-sys-green',
  already: 'text-label-2',
  limit: 'text-sys-orange',
  blocked: 'text-sys-orange',
  failed: 'text-sys-red',
};

function OutcomeBadge({ outcome }: { outcome: AddToVoteOutcome }) {
  const look = OUTCOME_LOOK[outcome];
  return (
    <View className="shrink-0 flex-row items-center gap-1.5">
      <Icon name={look.icon} size={16} strokeWidth={2.4} color={look.color} />
      <Text className={`text-subhead font-semibold ${OUTCOME_TEXT[outcome]}`}>{addToVoteLabels.outcomes[outcome]}</Text>
    </View>
  );
}

function Check({ checked, visible }: { checked: boolean; visible: boolean }) {
  return (
    <View collapsable={false} className={`size-6 shrink-0 items-center justify-center rounded-full ${checked ? 'bg-accent-solid' : 'border-2 border-separator'}`} style={{ opacity: visible ? 1 : 0 }}>
      {checked ? <Icon name="check" size={16} strokeWidth={3} color="accent-fg" /> : null}
    </View>
  );
}

function AddToVoteBody({ current }: { current: Request }) {
  const { game, clubId } = current;
  const { clubs } = useApp();
  const actions = useAddToVoteActions(deps);
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(clubs.map((club) => [club.id, { status: 'loading' } as Row])));
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const [results, setResults] = useState<Record<string, AddToVoteOutcome> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!actions) return;
    let alive = true;
    void Promise.all(
      clubs.map((club) =>
        actions.readTarget(club.id, game.id).then(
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
  }, [actions, clubId, clubs, game.id]);

  const loading = Object.values(rows).some((row) => row.status === 'loading');
  const chosen = selected ?? new Set<string>();
  const close = () => {
    const now = request.get();
    if (now && now.seq === current.seq) request.set({ ...now, open: false });
  };

  const toggle = (id: string) => {
    haptic.tick();
    setSelected((was) => {
      const next = new Set(was ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const submit = async () => {
    if (!actions || !chosen.size || saving) return;
    setSaving(true);
    const targets = new Map(clubs.map((club) => [club.id, rows[club.id]?.status === 'ready' ? (rows[club.id] as { target: AddToVoteTarget }).target : null]));
    const entries = await addToChosenClubs(
      actions,
      game.id,
      clubs.filter((club) => chosen.has(club.id)).map((club) => club.id),
      targets,
    );
    setResults(Object.fromEntries(entries));
    setSaving(false);
    if (entries.some(([, outcome]) => outcome === 'added')) haptic.done();
  };

  const footer = results ? (
    <Button block title={addToVoteLabels.done} onPress={close} />
  ) : (
    <Button block loading={saving} disabled={loading || chosen.size === 0} title={addToVoteConfirmLabel(chosen.size)} onPress={() => void submit()} />
  );

  return (
    <Sheet open={current.open} onClose={close} title={addToVoteLabels.title} description={game.title} footer={footer} onClosed={() => request.get()?.seq === current.seq && !request.get()?.open && request.set(null)}>
      <View className="gap-3">
        <Text className="px-1 text-subhead text-label-2">{addToVoteLabels.description}</Text>
        <Card>
          {clubs.map((club, index) => {
            const row = rows[club.id] ?? { status: 'loading' };
            const outcome = results?.[club.id];
            const target = row.status === 'ready' ? row.target : null;
            const state = target ? addToVoteState(target) : null;
            const selectable = !results && !!target && canAddToVote(target);
            const checked = selectable && chosen.has(club.id);
            const status =
              row.status === 'loading' ? (
                <Skeleton className="mt-1 h-3.5 w-28" />
              ) : row.status === 'error' ? (
                <Text className="mt-0.5 text-subhead text-sys-red">{addToVoteLabels.loadFailed}</Text>
              ) : (
                <View className="mt-0.5 flex-row items-center gap-1">
                  {state === 'locked' ? <Icon name="lock" size={14} color="label-2" /> : null}
                  <Text className="text-subhead text-label-2">{addToVoteStateLabel(state!, target!.myChoice)}</Text>
                </View>
              );
            const body = (
              <>
                <ClubMark club={club} size={36} />
                <View className="min-w-0 flex-1 py-2.5">
                  <Text numberOfLines={1} className="text-body">
                    {club.name}
                  </Text>
                  {!(results && outcome) ? status : null}
                </View>
              </>
            );
            const divider = index > 0 ? 'border-t border-separator' : '';
            if (results)
              return (
                <View key={club.id} className={`min-h-[3.75rem] flex-row items-center gap-3 px-4 ${divider}`}>
                  {body}
                  {outcome ? <OutcomeBadge outcome={outcome} /> : null}
                </View>
              );
            return (
              <Press
                key={club.id}
                feedback="row"
                disabled={!selectable}
                label={club.name}
                accessibilityRole="checkbox"
                accessibilityState={{ checked, disabled: !selectable }}
                onPress={() => toggle(club.id)}
                className={`min-h-[3.75rem] flex-row items-center gap-3 px-4 ${divider}`}
              >
                {body}
                <Check checked={checked} visible={selectable} />
              </Press>
            );
          })}
        </Card>
      </View>
    </Sheet>
  );
}

export function AddToVoteSheet() {
  const current = request.useValue();
  if (!current) return null;
  return <AddToVoteBody key={current.seq} current={current} />;
}
