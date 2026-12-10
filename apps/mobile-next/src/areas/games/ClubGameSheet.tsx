import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useClubGameAdmin, useGame, type ClubGameDeps } from '@clube-do-jogo/client';
import type { ClubGameChangeMode, ClubGameChangePreview, ClubGameUndoPreview } from '@clube-do-jogo/data';
import { clubGameAdminLabels, clubGameConfirmParts, clubGameDescription, userErrorMessage, type ClubGamePhase, type Game } from '@clube-do-jogo/domain';
import { createMobileApiTransport, getMobileClubSupabaseClient, getMobileSupabaseClient } from '@/platform';
import { dispatchClubGamePush } from '@/platform/club-push';
import { Icon, Press, Text, haptic, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { Skeleton } from '@/ui/feedback';
import { Notice } from '@/ui/form';
import { Card } from '@/ui/list';
import { Poster } from '@/ui/media';
import { toast } from '@/ui/overlayStore';
import { Sheet } from '@/ui/sheet';

const deps: ClubGameDeps = {
  clientFor: (clubId) => getMobileClubSupabaseClient(clubId),
  push: (input) => void dispatchClubGamePush(() => createMobileApiTransport(getMobileSupabaseClient()), input),
};

type State = {
  phase: ClubGamePhase;
  active: ClubGameChangePreview['activeCycle'] | undefined;
  change: ClubGameChangePreview | null;
  undoPreview: ClubGameUndoPreview | null;
  eventId: string | null;
  previousEventId: string | null;
};

const START: State = { phase: 'choose', active: undefined, change: null, undoPreview: null, eventId: null, previousEventId: null };

function Choice({ icon, title, description, disabled, onPress }: { icon: IconName; title: string; description: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Press feedback="row" disabled={disabled} label={title} onPress={onPress} className={`min-h-16 flex-row items-center gap-3 px-4 py-3 ${disabled ? 'opacity-70' : ''}`}>
      <Icon name={icon} size={20} color="accent-text" />
      <View className="min-w-0 flex-1">
        <Text className="text-body font-semibold">{title}</Text>
        <Text className="mt-0.5 text-footnote text-label-2">{description}</Text>
      </View>
      <Icon name="chevron-right" size={16} color="label-4" />
    </Press>
  );
}

function GamePreview({ game }: { game: Game }) {
  return (
    <Card>
      <View className="flex-row items-center gap-3 p-3">
        <Poster src={game.image_url} title={game.title} thumb width={44} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={2} className="text-headline">
            {game.title}
          </Text>
          {game.release_year ? <Text className="tabular text-footnote text-label-2">{game.release_year}</Text> : null}
        </View>
      </View>
    </Card>
  );
}

function ClubGameBody({ game, club, onClose, onPhase }: { game: Game; club: { id: string; name: string }; onClose: () => void; onPhase: (phase: ClubGamePhase) => void }) {
  const admin = useClubGameAdmin(club.id, deps);
  const [state, setState] = useState<State>(START);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const activeGame = useGame(state.active?.gameId ?? '');
  const activeTitle = state.active?.gameId === game.id ? game.title : (activeGame.data?.title ?? null);
  const hasCycle = !!state.active;
  const isCurrent = state.active?.gameId === game.id;
  const known = state.active !== undefined;

  useEffect(() => onPhase(state.phase), [onPhase, state.phase]);

  useEffect(() => {
    let alive = true;
    admin.preview(game.id, 'current').then(
      (preview) => alive && setState((now) => ({ ...now, active: preview.activeCycle })),
      (error) => alive && toast({ message: userErrorMessage(error), tone: 'error' }),
    );
    return () => {
      alive = false;
    };
  }, [admin, game.id]);

  const step = async (work: () => Promise<Partial<State> | null>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const next = await work();
      if (next) setState((now) => ({ ...now, ...next }));
    } catch (error) {
      toast({ message: userErrorMessage(error), tone: 'error' });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const choose = (mode: ClubGameChangeMode) =>
    step(async () => {
      const change = await admin.preview(game.id, mode);
      return { phase: mode === 'next' ? 'confirm-next' : 'confirm-current', change, active: change.activeCycle };
    });
  const confirm = () =>
    step(async () => {
      if (!state.change) return null;
      const result = await admin.set(state.change);
      haptic.done();
      return { phase: 'done', eventId: result.undoEventId ?? null, previousEventId: null };
    });
  const beginUndo = (eventId: string) =>
    step(async () => {
      const undoPreview = await admin.previewUndo(eventId);
      return undoPreview ? { phase: 'confirm-undo', undoPreview, eventId } : null;
    });
  const undo = () =>
    step(async () => {
      if (!state.undoPreview) return null;
      const result = await admin.undo(state.undoPreview);
      return { phase: 'undone', undoPreview: null, eventId: result.redoEventId, previousEventId: result.previousUndoEventId ?? null };
    });
  const redo = () =>
    step(async () => {
      if (!state.eventId) return null;
      const result = await admin.redo(state.eventId);
      return { phase: 'done', eventId: result.undoEventId ?? null, previousEventId: null };
    });

  const { phase } = state;
  const mode: ClubGameChangeMode = phase === 'confirm-next' ? 'next' : 'current';
  const removesCycle = state.undoPreview?.action === 'created';

  return (
    <View className="gap-4">
      <Text className="px-1 text-subhead text-label-2">{clubGameDescription(phase, club.name)}</Text>
      {phase !== 'confirm-undo' && phase !== 'undone' ? <GamePreview game={game} /> : null}
      {phase === 'choose' ? (
        known ? (
          <Card>
            <Choice icon="refresh-cw" disabled={isCurrent || busy} title={clubGameAdminLabels.currentChoiceTitle(hasCycle)} description={clubGameAdminLabels.currentChoiceDescription(game.title, isCurrent, activeTitle, hasCycle)} onPress={() => void choose('current')} />
            <View className="ml-4 h-hairline bg-separator" />
            <Choice icon="calendar-plus-2" disabled={busy} title={clubGameAdminLabels.nextChoiceTitle(game.title, hasCycle)} description={clubGameAdminLabels.nextChoiceDescription(hasCycle)} onPress={() => void choose('next')} />
          </Card>
        ) : (
          <Skeleton className="h-36 w-full rounded-card" />
        )
      ) : null}
      {phase === 'confirm-current' || phase === 'confirm-next' ? (
        <>
          <Text className="px-1 text-body text-label-2">
            {clubGameConfirmParts(mode, game.title, activeTitle, hasCycle).map((part, index) => (
              <Text key={index} className={part.strong ? 'font-semibold text-label' : undefined}>
                {part.text}
              </Text>
            ))}
          </Text>
          <View className="flex-row gap-3">
            <Button grow={1} variant="gray" title={clubGameAdminLabels.back} onPress={() => setState((now) => ({ ...now, phase: 'choose', change: null }))} />
            <Button grow={1} loading={busy} title={clubGameAdminLabels.confirm} onPress={() => void confirm()} />
          </View>
        </>
      ) : null}
      {phase === 'done' ? (
        <>
          <Notice tone="success" title={clubGameAdminLabels.doneTitle}>
            {clubGameAdminLabels.doneMessage}
          </Notice>
          <View className="flex-row gap-3">
            <Button grow={1} variant="gray" icon="undo-2" disabled={!state.eventId} loading={busy} title={clubGameAdminLabels.undo} onPress={() => state.eventId && void beginUndo(state.eventId)} />
            <Button grow={1} title={clubGameAdminLabels.finish} onPress={onClose} />
          </View>
        </>
      ) : null}
      {phase === 'confirm-undo' && state.undoPreview ? (
        <>
          <Notice tone="warning" title={removesCycle ? clubGameAdminLabels.removesCycleTitle : clubGameAdminLabels.restoresGameTitle}>
            {removesCycle ? clubGameAdminLabels.removesCycleMessage : clubGameAdminLabels.restoresGameMessage}
          </Notice>
          {state.undoPreview.blocked ? (
            <Notice tone="error" title={clubGameAdminLabels.blockedTitle}>
              {clubGameAdminLabels.blockedMessage(state.undoPreview)}
            </Notice>
          ) : null}
          <View className="flex-row gap-3">
            <Button grow={1} variant="gray" title={clubGameAdminLabels.back} onPress={() => setState((now) => ({ ...now, phase: 'done' }))} />
            <Button grow={1} variant="destructive" loading={busy} disabled={!!state.undoPreview.blocked} title={clubGameAdminLabels.undoDecision} onPress={() => void undo()} />
          </View>
        </>
      ) : null}
      {phase === 'undone' ? (
        <>
          <Notice tone="info" title={clubGameAdminLabels.undoneTitle}>
            {clubGameAdminLabels.undoneMessage}
          </Notice>
          <View className="flex-row gap-3">
            <Button grow={1} variant="gray" icon="rotate-ccw" disabled={!state.eventId || busy} title={clubGameAdminLabels.redo} onPress={() => void redo()} />
            {state.previousEventId ? <Button grow={1} variant="gray" icon="undo-2" disabled={busy} title={clubGameAdminLabels.keepGoingBack} onPress={() => state.previousEventId && void beginUndo(state.previousEventId)} /> : <View className="flex-1" />}
          </View>
          <Button block title={clubGameAdminLabels.finish} onPress={onClose} />
        </>
      ) : null}
    </View>
  );
}

export function ClubGameSheet({ game, club, open, onClose }: { game: Game; club: { id: string; name: string } | null; open: boolean; onClose: () => void }) {
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<ClubGamePhase>('choose');
  return (
    <Sheet
      open={open && !!club}
      onClose={onClose}
      onClosed={() => {
        setRound((n) => n + 1);
        setPhase('choose');
      }}
      title={clubGameAdminLabels.titles[phase]}
    >
      {club ? <ClubGameBody key={`${club.id}:${round}`} onPhase={setPhase} game={game} club={club} onClose={onClose} /> : null}
    </Sheet>
  );
}
