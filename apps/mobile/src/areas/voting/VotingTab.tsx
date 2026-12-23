import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useClientSession, useCustomGameIds, useRanking, useVoteActions, useVoteLimit, useVotePrivacy, voteLedger } from '@clube-do-jogo/client';
import {
  allVoted,
  ballotProgress,
  justFinishedVoting,
  pendingVotesMessage,
  quickDeckCards,
  quickDeckEntranceArt,
  rankingGroups,
  rankingPointsUnit,
  rankingVoters,
  rankingViewsFor,
  shownRankingView,
  takeRankingGroups,
  unvotedGroups,
  voteChoices,
  votesHidden,
  votesLocked,
  votingProgressLabels,
  votingTabLabels,
  wouldPlayUsed,
  type BallotProgress,
  type DeckOpening,
  type Game,
  type RankingGroup,
  type RankingItem,
  type RankingView,
  type VoteChoice,
  type VoteLedger,
  type VoteReason, REVEAL_PACK_PROTOTYPE, revealCards } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { useGateTurn } from '@/areas/gates/turn';
import { go } from '@/lib/nav';
import { usePref } from '@/lib/prefs';
import { Icon, Press, Text } from '@/ui/base';
import { warmDeckSounds } from '@/ui/brand-sound';
import { Button, IconButton } from '@/ui/button';
import { Chip, Segmented } from '@/ui/controls';
import { EmptyState, Skeleton, useReveal } from '@/ui/feedback';
import { SearchField } from '@/ui/fields';
import { CardRow, useCardRowLook } from '@/ui/card-rows';
import { Card } from '@/ui/list';
import { Poster } from '@/ui/media';
import { box, toast } from '@/ui/overlayStore';
import { CyclesFailed } from '../club/CyclesFailed';
import { useClubCycle } from '../club/use-club-cycle';
import { AddGameSheet } from './AddGameSheet';
import { Notice } from '@/ui/form';
import { ParticipantsSheet, type ParticipantsTarget } from './ParticipantsSheet';
import { PlacementMedal } from '@/ui/medal';
import { PageList, useTabState } from '@/ui/screen';
import { CustomGameBadge } from '@/areas/games/GameSections';
import { PersonAvatarStack } from '@/ui/people';
import { useCardStudio } from './deck/card-store';
import { DeckWarmup } from './deck/DeckCanvas';
import { deckCardWidth } from './deck/geometry';
import { quickDeckOpen, setDeckOpening } from './quick-voting';
import { SecretVotingBanner } from './SecretVotingBanner';
import { useTones } from './tone';
import { useQuickVotingLauncher } from './use-quick-voting';
import { VoteButtons } from '@/ui/vote';
import { RevealedVote } from './RevealedVote';
import { RevealPack } from './RevealPack';
import { RollingNumber } from '@/ui/rolling-number';
import { VoteParticipationSheet } from './VoteParticipationSheet';
import { VoteReasonSheet } from './VoteReasonSheet';

const PAGE_SIZE = 20;

function useHeldLedger(ballot: string, held: boolean): VoteLedger {
  const shown = useRef<{ ballot: string; ledger: VoteLedger } | null>(null);
  const read = () => {
    const current = shown.current;
    if (held && current && current.ballot === ballot) return current.ledger;
    const ledger = voteLedger.get(ballot);
    shown.current = { ballot, ledger };
    return ledger;
  };
  return useSyncExternalStore(voteLedger.subscribe, read, read);
}

const Hold = memo(
  function Hold({ children }: { hold: boolean; children: ReactNode }) {
    return children;
  },
  (_before, next) => next.hold,
);

function Points({ value, id, className = '' }: { value: number; id: string; className?: string }) {
  const { dataClient } = useClientSession();
  const digits = dataClient.rankingFormula === 'legacy' ? 1 : 0;
  return (
    <View accessible accessibilityLabel={`${value.toFixed(digits)} ${rankingPointsUnit(value)}`} className="flex-row">
      <RollingNumber id={id} value={value} format={(points) => points.toFixed(digits)} className={className} />
      <Text className={className}> {rankingPointsUnit(value)}</Text>
    </View>
  );
}

function GroupHeader({ group }: { group: RankingGroup }) {
  if (group.placement === null || group.points === null)
    return (
      <Text accessibilityRole="header" className="mb-1.5 px-4 text-subhead font-semibold text-list-title">
        {group.label}
      </Text>
    );
  return (
    <View className="mb-2 flex-row items-center gap-3 px-1">
      <PlacementMedal value={group.placement} />
      <Points id={group.key} value={group.points} className="text-title3 font-semibold" />
      {group.items.length > 1 ? <Text className="ml-auto text-footnote text-label-2">{group.items.length} jogos</Text> : null}
    </View>
  );
}

const RankingRow = memo(function RankingRow({ item, custom, showPoints, historical, secret, locked, wouldPlayBlocked, onChoose: chooseFor, onSeeVotes: seeVotesFor, onAddToMyGames: addFor }: {
  item: RankingItem;
  custom: boolean;
  showPoints: boolean;
  historical: boolean;
  secret: boolean;
  locked: boolean;
  wouldPlayBlocked: boolean;
  onChoose: (item: RankingItem, choice: VoteChoice) => void;
  onSeeVotes: (item: RankingItem, choice: VoteChoice) => void;
  onAddToMyGames: (item: RankingItem) => void;
}) {
  const onChoose = (choice: VoteChoice) => chooseFor(item, choice);
  const onSeeVotes = (choice: VoteChoice) => seeVotesFor(item, choice);
  const onAddToMyGames = () => addFor(item);
  const busiest = () => voteChoices.findLast((choice) => item.choiceCounts[choice]) ?? 'would_play';
  return (
    <View className="flex-row gap-3 p-3">
      <Poster thumb src={item.game.image_url} title={item.game.title} width={72} onPress={() => go(`/jogos/${item.game.id}`)} />
      <View className="min-w-0 flex-1 justify-between gap-2">
        <View className="min-w-0 flex-row items-start gap-1">
          <View className="min-w-0 flex-1">
            <Press feedback="none" label={item.game.title} onPress={() => go(`/jogos/${item.game.id}`)}>
              <Text numberOfLines={2} className="text-headline">
                {item.game.title}
              </Text>
            </Press>
            {custom ? <CustomGameBadge clubName={null} /> : null}
            <View className="h-9 flex-row items-center gap-3">
              {secret ? (
                <View className="flex-row items-center gap-1.5">
                  <Icon name="lock" size={14} color="label-2" />
                  <Text className="text-footnote text-label-2">Votos secretos</Text>
                </View>
              ) : (
                <>
                  {showPoints ? <Points id={`points:${item.game.id}`} value={item.totalPoints} className="text-subhead font-semibold" /> : null}
                  <Press feedback="none" label={`${item.votesCount} ${item.votesCount === 1 ? 'voto' : 'votos'}. Ver quem votou`} onPress={() => onSeeVotes(busiest())} className="h-7 min-w-7 justify-center">
                    <PersonAvatarStack people={rankingVoters(item)} max={showPoints ? 3 : 5} size={24} ring="surface-card" />
                  </Press>
                </>
              )}
            </View>
          </View>
          {!historical ? (
            <IconButton
              icon="ellipsis"
              label={`Opções de ${item.game.title}`}
              variant="plain"
              size="sm"
              menuOnTap
              menu={[{ title: item.inBacklog ? votingTabLabels.alreadyInMyGames : votingTabLabels.addToMyGames, icon: item.inBacklog ? 'check' : 'library', disabled: item.inBacklog, onPress: onAddToMyGames }]}
            />
          ) : null}
        </View>
        {locked && !historical ? (
          <RevealedVote value={item.myChoice} onSeeVotes={() => onSeeVotes(item.myChoice ?? busiest())} />
        ) : (
          <VoteButtons id={item.game.id} value={item.myChoice} counts={item.choiceCounts} hideCounts={secret} closed={historical} wouldPlayBlocked={wouldPlayBlocked} onChange={historical ? onSeeVotes : onChoose} />
        )}
      </View>
    </View>
  );
});

type RankingEntry = { type: 'group'; key: string; group: RankingGroup; first: boolean } | { type: 'game'; key: string; item: RankingItem; showPoints: boolean; first: boolean; last: boolean };

function rankingEntries(groups: readonly RankingGroup[], view: RankingView): RankingEntry[] {
  return groups.flatMap((group, index) => [
    { type: 'group' as const, key: `${view}-${group.key}`, group, first: index === 0 },
    ...group.items.map((item, at) => ({ type: 'game' as const, key: `${view}-${group.key}-${item.game.id}`, item, showPoints: group.points === null, first: at === 0, last: at === group.items.length - 1 })),
  ]);
}

interface RowHandlers {
  choose: (item: RankingItem, choice: VoteChoice) => void;
  seeVotes: (item: RankingItem, choice: VoteChoice) => void;
  addToMyGames: (item: RankingItem) => void;
}

const rankingKey = (entry: RankingEntry) => entry.key;
const rankingType = (entry: RankingEntry) => entry.type;

function RankingSkeleton() {
  return (
    <View accessibilityLabel="Carregando ranking" className="gap-6">
      {[0, 1, 2].map((i) => (
        <View key={i}>
          <Skeleton className="mb-2 size-11 rounded-full" />
          <Card className="min-h-[126px] flex-row gap-3 p-3">
            <Skeleton className="aspect-[3/4] w-[72px]" />
            <View className="flex-1 justify-between">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-9 w-full" />
            </View>
          </Card>
        </View>
      ))}
    </View>
  );
}

type VotingTabProps = { active: boolean; slug: string | null; quickRequested: boolean; onQuickHandled: () => void };

export function VotingTab(props: VotingTabProps) {
  const { failed } = useClubCycle();
  if (failed) return <PageList data={[]} renderItem={() => null} ListEmptyComponent={<CyclesFailed />} />;
  return <LoadedVotingTab {...props} />;
}

function LoadedVotingTab({ active, slug, quickRequested, onQuickHandled }: VotingTabProps) {
  const { profile, userId, isAdmin, isDemo, clubId } = useApp();
  const tones = useTones();
  const { month, historical, noCycleYet, cycles } = useClubCycle();
  const voteLimit = useVoteLimit().data ?? null;
  const privacyQuery = useVotePrivacy(!noCycleYet && !historical);
  const privacy = privacyQuery.data ?? { state: 'open' as const };
  const secretHidden = votesHidden(privacy);
  const locked = !historical && votesLocked(privacy);
  const rankingQuery = useRanking(month, historical, !noCycleYet);
  const rankingLoading = !noCycleYet && !(rankingQuery.error && !rankingQuery.data) && (rankingQuery.data === undefined || privacyQuery.isLoading);
  const { holding: rankingHolding, hold: holdRanking } = useReveal(rankingLoading);
  const ranking = useMemo(() => rankingQuery.data ?? [], [rankingQuery.data]);
  const me = { ...(profile ?? { id: userId ?? '', name: 'Você', avatar_url: null }), reason: null, reasonText: null };
  const actions = useVoteActions({ month, hidden: secretHidden, me });
  const deckOpen = quickDeckOpen.useValue();
  const ledger = useHeldLedger(actions.ballot, deckOpen);
  const usedVotes = wouldPlayUsed(ranking, ledger);
  const wouldPlayBlocked = !historical && voteLimit !== null && usedVotes >= voteLimit;
  const [view, setView] = usePref<RankingView>('ranking:view', 'ranking');
  const [search, setSearch] = useTabState('search', '');
  const [onlyUnvoted, setOnlyUnvoted] = useTabState('only-unvoted', false);
  const [limit, setLimit] = useTabState('limit', PAGE_SIZE);
  const customIds = useCustomGameIds().data;
  const [adding, setAdding] = useState(false);
  const [participationOpen, setParticipationOpen] = useState(false);
  const [participants, setParticipants] = useState<ParticipantsTarget | null>(null);
  const [reasonTarget, setReasonTarget] = useState<{ item?: RankingItem; game?: Game } | null>(null);
  const quick = useQuickVotingLauncher(slug, month);

  const progress = ballotProgress(ranking, ledger);
  const views = rankingViewsFor({ hidden: secretHidden, locked });
  const shownView = shownRankingView(view, views);
  const allGroups = rankingGroups(ranking, shownView, search);
  const filterUnvoted = onlyUnvoted && !historical;
  const groups = filterUnvoted ? unvotedGroups(allGroups) : allGroups;
  const visibleGroups = takeRankingGroups(groups, limit);
  const hiddenGames = groups.slice(visibleGroups.length).reduce((total, group) => total + group.items.length, 0);
  const stale = rankingQuery.isPlaceholderData;
  const loaded = rankingQuery.data !== undefined && !stale && !historical;
  const onBallot = !noCycleYet && loaded && ranking.length > 0;

  const lastProgress = useRef<BallotProgress | null>(null);
  const progressKey = `${clubId}:${month}:${userId}`;
  useEffect(() => {
    if (!loaded) return;
    const previous = lastProgress.current;
    const current = { ballot: progressKey, total: progress.total, voted: progress.voted, pending: progress.pending };
    lastProgress.current = current;
    if (active && !deckOpen && justFinishedVoting(previous, current)) toast({ message: votingProgressLabels.allVotedTitle });
  }, [active, deckOpen, loaded, progress.pending, progress.total, progress.voted, progressKey]);

  const focused = useRef(false);
  const activeRef = useRef(active);
  useLayoutEffect(() => {
    activeRef.current = active;
  });
  const deckReady = active && loaded && !locked && privacyQuery.isSuccess && !!slug && !!clubId;
  const pendingDeck = deckReady ? quickDeckCards(ranking, ledger) : [];
  const pendingCards = pendingDeck.length;
  const deckArt = quickDeckEntranceArt(pendingDeck);
  const viewport = useWindowDimensions();
  useCardStudio('voting', deckOpen ? [] : deckArt, deckCardWidth(viewport));
  const openQuick = quick.open;
  const deckComing = pendingCards > 0;
  useEffect(() => {
    if (!deckComing) return;
    const idle = requestIdleCallback(warmDeckSounds);
    return () => cancelIdleCallback(idle);
  }, [deckComing]);
  const [deckWant] = useState(() => box(false));
  const deckWanted = deckWant.useValue();
  const deckTurn = useGateTurn('voting-deck', deckWanted && active);
  const [deckTapped, setDeckTapped] = useState(false);
  const deckOpened = useRef(false);
  const releaseDeck = useRef(() => {});
  const present = useRef(false);
  const arrive = useRef(() => {});
  useEffect(() => {
    present.current = active && focused.current;
    releaseDeck.current = () => {
      if (!deckOpened.current) return;
      deckOpened.current = false;
      setDeckOpening('quick');
      deckWant.set(false);
      setDeckTapped(false);
    };
    arrive.current = () => {
      if (!active) deckWant.set(false);
      if (!deckReady || !focused.current) return;
      if (quickRequested) {
        onQuickHandled();
        if (pendingCards > 0) deckWant.set(true);
        return;
      }
    };
  });
  useEffect(() => {
    arrive.current();
  }, [active, deckReady, onQuickHandled, pendingCards, quickRequested]);
  const launchDeck = useCallback(() => {
    if (deckOpened.current) return;
    deckOpened.current = true;
    deckWant.set(true);
    if (openQuick(() => present.current)) return;
    setDeckOpening('quick');
    deckOpened.current = false;
    deckWant.set(false);
  }, [deckWant, openQuick]);
  const tapDeck = (opening: DeckOpening) => {
    setDeckOpening(opening);
    setDeckTapped(true);
    launchDeck();
  };
  useEffect(() => {
    if (deckTurn) launchDeck();
  }, [deckTurn, launchDeck]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      present.current = activeRef.current;
      releaseDeck.current();
      arrive.current();
      return () => {
        focused.current = false;
        present.current = false;
      };
    }, []),
  );

  function choose(item: RankingItem, choice: VoteChoice) {
    if (historical || locked) return;
    if (choice === 'would_not_play') {
      if (item.myChoice === choice) void actions.setPreference(item, null);
      else setReasonTarget({ item });
      return;
    }
    void actions.setPreference(item, item.myChoice === choice ? null : choice);
  }

  function chooseSearch(game: Game, choice: VoteChoice) {
    const existing = ranking.find((row) => row.game.id === game.id);
    if (choice === 'would_not_play') {
      if (existing?.myChoice === choice) void actions.setPreference(existing, null);
      else setReasonTarget({ game, item: existing });
      return;
    }
    if (existing) void actions.setPreference(existing, existing.myChoice === choice ? null : choice);
    else void actions.addGame(game, choice);
  }

  function confirmReason(reason: VoteReason, reasonText: string | null) {
    const target = reasonTarget;
    setReasonTarget(null);
    if (target?.item) void actions.setPreference(target.item, 'would_not_play', reason, reasonText);
    else if (target?.game) void actions.addGame(target.game, 'would_not_play', reason, reasonText);
  }

  const cycleLabel = cycles.find((cycle) => cycle.month === month)?.game?.title;
  const header = noCycleYet ? (
    <Text className="text-subhead text-label-2">Abre com o primeiro ciclo do clube</Text>
  ) : historical ? (
    <Text className="text-subhead text-label-2">Resultado de {cycleLabel ?? month}. Os votos não mudam mais.</Text>
  ) : voteLimit === null ? (
    <Text className="text-subhead text-label-2">{votingTabLabels.nextGame}</Text>
  ) : (
    <Text className="text-headline tabular" style={{ opacity: !rankingQuery.data || stale ? 0 : 1 }}>
      {votingTabLabels.votesUsed(usedVotes, voteLimit)}
    </Text>
  );

  const handlers = useRef<RowHandlers | null>(null);
  useLayoutEffect(() => {
    handlers.current = {
      choose,
      seeVotes: (item, choice) => {
        if (!secretHidden) setParticipants({ game: item.game, profiles: item.choiceProfiles, choice });
      },
      addToMyGames: (item) => void actions.addToMyGames(item),
    };
  });
  const onChoose = useCallback((item: RankingItem, choice: VoteChoice) => handlers.current?.choose(item, choice), []);
  const onSeeVotes = useCallback((item: RankingItem, choice: VoteChoice) => handlers.current?.seeVotes(item, choice), []);
  const onAddToMyGames = useCallback((item: RankingItem) => handlers.current?.addToMyGames(item), []);
  const look = useCardRowLook();
  const { color, radius, edge } = look;
  const entries = useMemo(() => rankingEntries(visibleGroups, shownView), [visibleGroups, shownView]);
  const renderEntry = useCallback(
    ({ item: entry }: { item: RankingEntry }) =>
      entry.type === 'group' ? (
        <View className="min-w-0" style={{ paddingTop: entry.first ? 0 : 24, opacity: stale ? 0.5 : 1 }}>
          <GroupHeader group={entry.group} />
        </View>
      ) : (
        <View style={{ opacity: stale ? 0.5 : 1 }} pointerEvents={stale ? 'none' : 'auto'}>
          <CardRow look={{ color, radius, edge }} first={entry.first} last={entry.last} separator="full">
            <RankingRow
              item={entry.item}
              custom={!!customIds?.includes(entry.item.game.id)}
              showPoints={entry.showPoints}
              historical={historical}
              secret={secretHidden}
              locked={locked}
              wouldPlayBlocked={wouldPlayBlocked}
              onChoose={onChoose}
              onSeeVotes={onSeeVotes}
              onAddToMyGames={onAddToMyGames}
            />
          </CardRow>
        </View>
      ),
    [color, radius, edge, stale, customIds, historical, secretHidden, locked, wouldPlayBlocked, onChoose, onSeeVotes, onAddToMyGames],
  );

  let body: ReactNode = null;
  if (noCycleYet) {
    body = (
      <EmptyState
        icon="trophy"
        title={isAdmin ? 'Escolha o primeiro jogo do clube' : 'O clube ainda não começou'}
        message={isAdmin ? 'Abra um jogo no catálogo e toque em “Gerenciar jogo do clube” para iniciar o primeiro ciclo. A votação abre logo depois.' : 'Quando um administrador escolher o primeiro jogo, a votação abre aqui.'}
        action={isAdmin ? <Button title="Abrir catálogo" onPress={() => go('/jogos')} /> : undefined}
      />
    );
  } else if (rankingQuery.error && !rankingQuery.data) {
    body = <EmptyState icon="trophy" title="Não foi possível carregar o ranking" action={<Button variant="tinted" title="Tentar novamente" onPress={() => void rankingQuery.refetch()} />} />;
  } else if (rankingHolding) {
    body = holdRanking(<RankingSkeleton />);
  } else if (!ranking.length) {
    body = (
      <EmptyState
        icon="trophy"
        title="A votação está vazia"
        message={historical || locked ? 'Ninguém votou neste ciclo.' : 'Adicione o primeiro jogo para o clube votar.'}
        action={!historical && !locked ? <Button icon="plus" title="Adicionar jogo" onPress={() => setAdding(true)} /> : undefined}
      />
    );
  } else if (filterUnvoted && progress.pending === 0) {
    body = <EmptyState icon="check" title={votingProgressLabels.noneUnvoted} />;
  } else if (!groups.length) {
    body = <EmptyState icon="search" title="Nenhum jogo encontrado" message="Confira o nome ou limpe a busca." />;
  }

  const top = (
    <>
      <View className="gap-1">
        <View className="min-h-11 flex-row items-center justify-between gap-3">
          <View className="min-w-0 flex-1">{header}</View>
          {!historical && !noCycleYet && !locked ? <Button icon="plus" title="Adicionar" label="Adicionar jogo à votação" onPress={() => setAdding(true)} /> : null}
        </View>
        {!historical && !noCycleYet && !locked && voteLimit !== null ? (
          <Text accessibilityLiveRegion="polite" className={`text-footnote ${wouldPlayBlocked ? '' : 'text-label-2'}`} color={wouldPlayBlocked ? tones.warning.text : undefined} style={{ opacity: !rankingQuery.data || stale ? 0 : 1 }}>
            {wouldPlayBlocked ? votingTabLabels.removeWouldPlayToSwap : votingTabLabels.wouldPlaySpendsVotes}
          </Text>
        ) : null}
      </View>

      {!noCycleYet && !historical ? <SecretVotingBanner state={privacy.state} /> : null}

      {onBallot && !locked && !privacyQuery.isLoading ? (
        allVoted(progress) ? (
          <Notice tone="success" title={votingProgressLabels.allVotedTitle}>
            {votingProgressLabels.allVotedMessage}
          </Notice>
        ) : progress.pending > 0 ? (
          <Card className="flex-row items-center gap-3 py-3 pl-4 pr-3">
            <View className="min-w-0 flex-1">
              <Text className="text-subhead font-semibold">{pendingVotesMessage(progress.pending)}</Text>
              <View className="mt-2 h-1 overflow-hidden rounded-full bg-fill-3">
                <View className="h-full rounded-full bg-accent" style={{ width: `${(progress.voted / progress.total) * 100}%` }} />
              </View>
            </View>
            <Button size="sm" icon="zap" title={votingProgressLabels.quickVotingAction} loading={deckWanted && !deckTurn && !deckTapped} onPress={() => tapDeck('quick')} onFullCharge={() => tapDeck('heavy')} />
          </Card>
        ) : null
      ) : null}

      {REVEAL_PACK_PROTOTYPE && locked && !historical && ranking.length ? <RevealPack cards={revealCards(ranking)} /> : null}

      {!noCycleYet && !(rankingQuery.data && !ranking.length) ? (
        <View className="gap-3">
          <SearchField value={search} onChangeText={(value) => (setSearch(value), setLimit(PAGE_SIZE))} placeholder="Buscar na votação" accessibilityLabel="Buscar na votação" />
          {views.length > 1 ? (
            <Segmented
              label="Ordem da lista"
              block
              value={shownView}
              onChange={(value) => (setView(value), setLimit(PAGE_SIZE))}
              options={[
                { value: 'ranking', label: 'Ranking' },
                { value: 'recent', label: 'Recém-adicionados' },
              ]}
            />
          ) : null}
          {onBallot ? (
            <View className="flex-row items-center justify-between gap-2">
              <Chip selected={onlyUnvoted} label={`${votingProgressLabels.unvotedFilter} · ${progress.pending}`} onPress={() => (setOnlyUnvoted(!onlyUnvoted), setLimit(PAGE_SIZE))} />
              {isAdmin && !isDemo ? <Button size="sm" variant="plain" icon="users" title={votingProgressLabels.participation} onPress={() => setParticipationOpen(true)} /> : null}
            </View>
          ) : null}
        </View>
      ) : null}

    </>
  );

  return (
    <Hold hold={deckOpen}>
      <PageList
        data={body ? [] : entries}
        renderItem={renderEntry}
        keyExtractor={rankingKey}
        getItemType={rankingType}
        gap={16}
        header={top}
        ListEmptyComponent={<View style={{ minHeight: 320 }}>{body}</View>}
        footer={!body && hiddenGames > 0 ? <Button variant="gray" block title={`Mostrar mais (${hiddenGames})`} onPress={() => setLimit(limit + PAGE_SIZE)} /> : null}
      />
      {active && !deckOpen && deckArt.length ? <DeckWarmup items={deckArt} width={deckCardWidth(viewport)} /> : null}
      <AddGameSheet open={adding && !locked} onClose={() => setAdding(false)} ranking={ranking} wouldPlayBlocked={wouldPlayBlocked} onChoose={chooseSearch} />
      <ParticipantsSheet target={participants} onClose={() => setParticipants(null)} />
      {isAdmin && !isDemo && !historical && !noCycleYet ? <VoteParticipationSheet open={participationOpen} onClose={() => setParticipationOpen(false)} /> : null}
      <VoteReasonSheet
        open={!!reasonTarget}
        initialReason={reasonTarget?.item?.myReason}
        initialText={reasonTarget?.item?.myReasonText}
        onClose={() => setReasonTarget(null)}
        onConfirm={confirmReason}
      />
    </Hold>
  );
}
