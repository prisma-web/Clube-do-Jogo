import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Animated, Easing, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '@/components/Screen';
import { AddGameToVoteSheet } from '@/components/AddGameToVoteSheet';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Snackbar } from '@/components/Snackbar';
import { SwipePanels } from '@/components/SwipeTabs';
import { PlacementMedal } from '@/components/PlacementMedal';
import { PreferenceButtons } from '@/components/PreferenceButtons';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { VoteParticipantsSheet } from '@/components/VoteParticipantsSheet';
import { voteReasonLabel } from '@/components/VoteReasonSheet';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { formatMonth, shiftMonth } from '@/lib/format';
import { getRankingFormula } from '@/platform/config';
import { useClubGameAdminAction } from '@/features/admin';
import { useApp } from '@/state/app-provider';
import { NoClubState } from '@/features/clubs';
import { VotingDeckGate } from '@/features/voting/VotingDeckGate';
import { VoteParticipationSheet } from '@/features/voting/VoteParticipationSheet';
import { useVoteReasonPrompt } from '@/features/voting/use-vote-reason';
import { justFinishedVoting, pendingVotesMessage, unvotedGroups, type BallotProgress } from '@clube-do-jogo/domain';
import { useBacklog, useRanking, useSetVotesRevealed, useVote, useVotePrivacy } from '@/state/queries';
import { usePersistentState } from '@/hooks/use-persistent-state';
import { decorPanel, decorSquare, pressedStyle, themedStyles, useThemeColors, radii, spacing, typography } from '@/theme';
import { AvatarStack } from '@/features/club/CycleHero';
import {
  allVoted,
  emptyChoiceProfiles,
  rankingGroups,
  rankingPointsUnit,
  secretVotingLabels,
  voteChoices,
  votingProgress,
  votingProgressLabels,
  type Game,
  type RankingGroup,
  type RankingItem,
  type RankingView,
  type VoteChoice,
} from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';

const rankingViews: Array<{ value: RankingView; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { value: 'ranking', label: 'Ranking atual', icon: 'reorder-four-outline' },
  { value: 'recent', label: 'Adicionados recentemente', icon: 'calendar-outline' },
];

const RANKING_VIEWS = rankingViews.map(({ value }) => value);

const rankingFormula = getRankingFormula();

function AnimatedPoints({ value, style }: { value: number; style: object }) {
  const [animated] = useState(() => new Animated.Value(value));
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const listenerId = animated.addListener(({ value: current }) => {
      setDisplay(rankingFormula === 'legacy' ? Math.round(current * 10) / 10 : Math.round(current));
    });
    return () => animated.removeListener(listenerId);
  }, [animated]);

  useEffect(() => {
    const animation = Animated.timing(animated, { toValue: value, useNativeDriver: false, duration: 300, easing: Easing.out(Easing.cubic) });
    animation.start();
    return () => animation.stop();
  }, [animated, value]);

  return (
    <Text style={style} accessibilityLabel={`${value} ${rankingPointsUnit(value)}`}>
      {rankingFormula === 'legacy' ? display.toFixed(1) : Math.round(display)} {rankingPointsUnit(value)}
    </Text>
  );
}

export default function RankingScreen() {
  const { clubId, isDemo } = useApp();
  if (!clubId && !isDemo) {
    return (
      <Screen edges={[]}>
        <NoClubState />
      </Screen>
    );
  }
  return <RankingContent />;
}

function RankingContent() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const { userId, clubId, isAdmin, isDemo, isHistorical, selectedMonth } = useApp();
  const voteMonth = shiftMonth(selectedMonth, 1);
  const rankingQuery = useRanking();
  const vote = useVote();
  const backlog = useBacklog();
  const clubGameAdmin = useClubGameAdminAction();
  const privacy = useVotePrivacy();
  const setRevealed = useSetVotesRevealed();
  const { hidden, locked } = privacy;
  const closed = isHistorical || locked;
  const canManagePrivacy = isAdmin && !isDemo && !isHistorical;
  const [participationOpen, setParticipationOpen] = useState(false);
  const { rapida } = useLocalSearchParams<{ rapida?: string }>();
  const [deckRun, setDeckRun] = useState(rapida ? 1 : 0);
  const [onlyUnvoted, setOnlyUnvoted] = useState(false);
  const [seenProgress, setSeenProgress] = useState<BallotProgress | null>(null);
  const [feedback, setFeedback] = useState<{ text: string } | null>(null);
  const closeFeedback = useCallback(() => setFeedback(null), []);
  const reasonPrompt = useVoteReasonPrompt<{ item?: RankingItem; game?: Game }>({
    initial: target => ({ reason: target.item?.myReason, text: target.item?.myReasonText }),
    onConfirm: (target, answer) => {
      if (target.item) vote.mutate({ gameId: target.item.game.id, choice: 'would_not_play', ...answer });
      else if (target.game) vote.mutate({ gameId: target.game.id, game: target.game, choice: 'would_not_play', ...answer });
    },
  });
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [participantsTarget, setParticipantsTarget] = useState<{ item: RankingItem; choice: VoteChoice } | null>(null);
  const [actionsTarget, setActionsTarget] = useState<RankingItem | null>(null);
  const [rankingSearch, setRankingSearch] = useState('');
  const [rankingView, setRankingView] = usePersistentState<RankingView>('clube-do-jogo:mobile:ranking-view', 'ranking');
  const [showAll, setShowAll] = useState(false);

  const ranking = useMemo(() => rankingQuery.data ?? [], [rankingQuery.data]);
  const progress = useMemo(() => votingProgress(ranking), [ranking]);
  const openBallot = !isHistorical && !locked && !privacy.isLoading;
  const filtering = onlyUnvoted && !isHistorical;
  const completed = openBallot && allVoted(progress);
  const canSeeParticipation = isAdmin && !isDemo && !isHistorical;

  if (rankingQuery.data && !isHistorical) {
    const current = { ...progress, ballot: `${clubId}:${selectedMonth}` };
    if (current.ballot !== seenProgress?.ballot || current.pending !== seenProgress.pending || current.voted !== seenProgress.voted) {
      setSeenProgress(current);
      if (justFinishedVoting(seenProgress, current)) setFeedback({ text: votingProgressLabels.allVotedTitle });
    }
  }

  const groupsByView = useMemo<Record<RankingView, RankingGroup[]>>(() => ({
    ranking: rankingGroups(ranking, 'ranking', rankingSearch, { secret: hidden }),
    recent: rankingGroups(ranking, 'recent', rankingSearch, { secret: hidden }),
  }), [hidden, ranking, rankingSearch]);

  function changeSearch(value: string) {
    setRankingSearch(value);
    setShowAll(false);
  }

  function changeView(value: RankingView) {
    setRankingView(value);
    setShowAll(false);
  }

  function toggleUnvoted() {
    setOnlyUnvoted(value => !value);
    setShowAll(false);
  }

  function changeRevealed(revealed: boolean) {
    Alert.alert(
      revealed ? secretVotingLabels.revealConfirmTitle : secretVotingLabels.hideConfirmTitle,
      revealed ? secretVotingLabels.revealConfirmMessage : secretVotingLabels.hideConfirmMessage,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: revealed ? secretVotingLabels.reveal : secretVotingLabels.hide,
          onPress: () => setRevealed.mutate(revealed, {
            onSuccess: () => setFeedback({ text: revealed ? secretVotingLabels.revealed : secretVotingLabels.hidden }),
          }),
        },
      ],
    );
  }

  function choose(item: RankingItem, choice: VoteChoice) {
    if (closed) return;
    if (choice === 'would_not_play') {
      if (item.myChoice === 'would_not_play') {
        vote.mutate({ gameId: item.game.id, choice: null });
        return;
      }
      reasonPrompt.ask({ item });
      return;
    }
    vote.mutate({ gameId: item.game.id, choice: item.myChoice === choice ? null : choice });
  }

  function chooseSearch(game: Game, choice: VoteChoice) {
    if (closed) return;
    const existing = ranking.find(item => item.game.id === game.id);
    if (existing) {
      choose(existing, choice);
      return;
    }
    if (choice === 'would_not_play') {
      reasonPrompt.ask({ game });
      return;
    }
    vote.mutate({ gameId: game.id, game, choice });
  }

  function addToLibrary(item: RankingItem) {
    setActionsTarget(null);
    if (item.inBacklog || isHistorical) return;
    backlog.mutate({ gameId: item.game.id, inBacklog: true });
  }

  function renderGame(view: RankingView, item: RankingItem, index: number) {
    return (
      <View key={item.game.id} style={[styles.game, index > 0 && styles.gameDivider]}>
        <View style={styles.row}>
          <Pressable
            onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: item.game.id } })}
            accessibilityRole="button"
            accessibilityLabel={`Ver detalhes de ${item.game.title}`}
          >
            <Image source={{ uri: gameCoverUrl(item.game.image_url) }} style={styles.cover} contentFit="cover" accessibilityLabel={`Capa de ${item.game.title}`} />
          </Pressable>
          <View style={styles.info}>
            <View style={styles.titleRow}>
              <Text
                style={styles.title}
                numberOfLines={2}
                onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: item.game.id } })}
              >
                {item.game.title}
              </Text>
              {!isHistorical || isAdmin ? (
                <Pressable
                  onPress={() => setActionsTarget(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Opções de ${item.game.title}`}
                  style={styles.moreButton}
                >
                  <Ionicons name="ellipsis-horizontal" size={18} color={colors.zinc400} />
                </Pressable>
              ) : null}
            </View>
            <View style={styles.metaRow}>
              {view === 'recent' && !hidden ? <AnimatedPoints value={item.totalPoints} style={styles.gamePoints} /> : null}
              {hidden ? (
                <View style={styles.hiddenVotes}>
                  <Ionicons name="lock-closed-outline" size={13} color={colors.zinc500} />
                  <Text style={styles.hiddenVotesLabel}>{secretVotingLabels.hiddenVotes}</Text>
                </View>
              ) : <Pressable
                onPress={() => setParticipantsTarget({ item, choice: voteChoices.findLast(choice => item.choiceCounts[choice]) ?? 'would_play' })}
                accessibilityRole="button"
                accessibilityLabel={`Ver quem votou em ${item.game.title}`}
                hitSlop={{ top: 12, bottom: 4, left: 8, right: 24 }}
                style={styles.voters}
              >
                <AvatarStack people={item.voters} max={4} size={24} />
              </Pressable>}
            </View>
            <PreferenceButtons
              value={item.myChoice}
              counts={item.choiceCounts}
              hideCounts={hidden}
              closed={closed}
              disabled={!closed && vote.isPending}
              onChange={choice => (closed ? setParticipantsTarget({ item, choice }) : choose(item, choice))}
            />
          </View>
        </View>

        {item.myChoice === 'would_not_play' && item.myReason ? (
          <Text style={styles.myReason}>Meu motivo: {voteReasonLabel(item.myReason)}</Text>
        ) : null}
      </View>
    );
  }

  function renderView(view: RankingView) {
    const groups = filtering ? unvotedGroups(groupsByView[view]) : groupsByView[view];
    return (
      <FlatList
        style={styles.flatList}
        data={privacy.isLoading ? [] : showAll ? groups : groups.slice(0, 10)}
        keyExtractor={group => group.key}
        renderItem={({ item: group }: { item: RankingGroup }) => (
          <View>
            {group.placement !== null && group.points !== null ? (
              <View style={styles.groupHeader}>
                <PlacementMedal value={group.placement} />
                <AnimatedPoints value={group.points} style={styles.groupPoints} />
                {group.items.length > 1 ? <Text style={styles.groupCount}>{group.items.length} jogos</Text> : null}
              </View>
            ) : (
              <Text style={styles.dayLabel}>{group.label}</Text>
            )}
            <View style={styles.card}>{group.items.map((item, index) => renderGame(view, item, index))}</View>
          </View>
        )}
        contentContainerStyle={styles.list}
        refreshing={rankingQuery.isRefetching}
        onRefresh={() => { void privacy.refetch(); void rankingQuery.refetch(); }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          rankingQuery.isLoading || privacy.isLoading ? (
            <LoadingState label="Carregando ranking…" />
          ) : rankingQuery.isError ? (
            <ErrorState message={rankingQuery.error.message} onRetry={() => rankingQuery.refetch()} />
          ) : filtering && ranking.length > 0 && progress.pending === 0 ? (
            <EmptyState icon="checkmark-circle-outline" title={votingProgressLabels.noneUnvoted} />
          ) : ranking.length > 0 ? (
            <EmptyState icon="search-outline" title="Nenhum jogo encontrado" />
          ) : (
            <EmptyState icon="trophy-outline" title="A votação está vazia" description="Ainda não há jogos votados neste ciclo." />
          )
        }
        ListFooterComponent={
          groups.length > 10 ? (
            <Pressable
              onPress={() => setShowAll(value => !value)}
              accessibilityRole="button"
              accessibilityLabel={showAll ? `Mostrar 10 ${view === 'recent' ? 'dias' : 'colocações'}` : `Ver todos os ${groups.length} ${view === 'recent' ? 'dias' : 'colocações'}`}
              style={styles.pagination}
            >
              <Ionicons name={showAll ? 'chevron-up' : 'chevron-down'} size={16} color={colors.zinc300} />
              <Text style={styles.paginationLabel}>
                {showAll ? `Mostrar 10 ${view === 'recent' ? 'dias' : 'colocações'}` : `Ver todos os ${groups.length} ${view === 'recent' ? 'dias' : 'colocações'}`}
              </Text>
            </Pressable>
          ) : null
        }
      />
    );
  }

  const actionError = vote.error ?? backlog.error ?? setRevealed.error;
  const showFilters = ranking.length > 0;

  return (
    <>
      <Stack.Screen
        options={{
          title: `Votação para ${formatMonth(voteMonth, { includeYear: isHistorical })}`,
          headerRight: isHistorical || locked ? undefined : () => (
            <Pressable onPress={() => setAddSheetOpen(true)} accessibilityRole="button" accessibilityLabel="Adicionar jogo à votação" style={pressedStyle(styles.addButton)}>
              <Ionicons name="add" size={26} color={colors.foreground} />
            </Pressable>
          ),
        }}
      />
      <Screen scroll={false} edges={[]}>
        <View>
          {isHistorical ? <Text style={styles.preserved}>Resultado preservado do ciclo encerrado</Text> : null}
          {hidden || locked ? (
            <View style={styles.privacyBanner}>
              <View style={styles.privacyHeading}>
                <Ionicons name={hidden ? 'lock-closed-outline' : 'eye-outline'} size={18} color={colors.violet300} />
                <Text style={styles.privacyTitle}>{hidden ? secretVotingLabels.hiddenTitle : secretVotingLabels.revealedTitle}</Text>
              </View>
              <Text style={styles.privacyMessage}>{hidden ? secretVotingLabels.hiddenMessage : secretVotingLabels.revealedMessage}</Text>
              {canManagePrivacy ? (
                <Button
                  variant="secondary"
                  label={hidden ? secretVotingLabels.reveal : secretVotingLabels.hide}
                  loading={setRevealed.isPending}
                  onPress={() => changeRevealed(hidden)}
                />
              ) : null}
            </View>
          ) : null}
          {openBallot && progress.pending > 0 ? (
            <View style={styles.statusCard}>
              <Text style={[styles.completedTitle, styles.statusText]}>{pendingVotesMessage(progress.pending)}</Text>
              <Button label={votingProgressLabels.quickVotingAction} onPress={() => setDeckRun(run => run + 1)} />
            </View>
          ) : null}
          {completed ? (
            <View style={styles.completedNotice}>
              <Ionicons name="checkmark-circle" size={20} color={colors.emerald400} />
              <View style={styles.completedText}>
                <Text style={styles.completedTitle}>{votingProgressLabels.allVotedTitle}</Text>
                <Text style={styles.privacyMessage}>{votingProgressLabels.allVotedMessage}</Text>
              </View>
            </View>
          ) : null}
          {(showFilters && !isHistorical) || canSeeParticipation ? (
            <View style={styles.ballotRow}>
              {showFilters && !isHistorical ? (
                <Chip
                  label={votingProgressLabels.unvotedFilter}
                  icon="ellipse-outline"
                  selected={onlyUnvoted}
                  onPress={toggleUnvoted}
                />
              ) : <View />}
              {canSeeParticipation ? (
                <Chip label={votingProgressLabels.participation} icon="people-outline" selected={false} onPress={() => setParticipationOpen(true)} />
              ) : null}
            </View>
          ) : null}
          {showFilters ? (
            <>
              <View style={styles.searchField}>
                <Ionicons name="search" size={16} color={colors.zinc600} />
                <TextInput
                  value={rankingSearch}
                  onChangeText={changeSearch}
                  placeholder="Buscar no ranking"
                  placeholderTextColor={colors.zinc600}
                  style={styles.searchInput}
                  accessibilityLabel="Buscar no ranking"
                />
              </View>
              <View style={styles.chipsRow}>
                {rankingViews.map(item => (
                  <Chip
                    key={item.value}
                    label={hidden && item.value === 'ranking' ? secretVotingLabels.alphabeticalView : item.label}
                    icon={item.icon}
                    selected={rankingView === item.value}
                    onPress={() => changeView(item.value)}
                  />
                ))}
              </View>
            </>
          ) : null}
        </View>
        <SwipePanels fill tabs={showFilters ? RANKING_VIEWS : [rankingView]} value={rankingView} onChange={changeView}>
          {renderView}
        </SwipePanels>

        {actionError ? (
          <Pressable
            onPress={() => { vote.reset(); backlog.reset(); setRevealed.reset(); }}
            accessibilityRole="alert"
            accessibilityLabel={`${actionError.message} Toque para dispensar.`}
            style={styles.errorBanner}
            testID="ranking-error"
          >
            <Ionicons name="alert-circle" size={18} color={colors.red300} />
            <Text style={styles.errorBannerText}>{actionError.message}</Text>
            <Ionicons name="close" size={16} color={colors.zinc400} />
          </Pressable>
        ) : null}

        {reasonPrompt.sheet}

        <AddGameToVoteSheet
          visible={addSheetOpen && !locked}
          onClose={() => setAddSheetOpen(false)}
          ranking={ranking}
          onChoose={chooseSearch}
        />

        <VoteParticipantsSheet
          key={participantsTarget ? `${participantsTarget.item.game.id}:${participantsTarget.choice}` : 'closed'}
          visible={Boolean(participantsTarget) && !hidden}
          game={participantsTarget?.item.game ?? null}
          onClose={() => setParticipantsTarget(null)}
          profiles={participantsTarget?.item.choiceProfiles ?? emptyChoiceProfiles()}
          initialChoice={participantsTarget?.choice ?? 'would_play'}
        />

        <Sheet visible={Boolean(actionsTarget)} title={actionsTarget?.game.title ?? ''} onClose={() => setActionsTarget(null)}>
          {actionsTarget ? (
            <SheetScrollView contentContainerStyle={styles.sheetBody}>
              {!isHistorical ? (
                <Pressable
                  disabled={actionsTarget.inBacklog}
                  onPress={() => addToLibrary(actionsTarget)}
                  accessibilityRole="button"
                  accessibilityLabel={actionsTarget.inBacklog ? 'Já está em Quero jogar' : 'Marcar como Quero jogar'}
                  style={[styles.sheetItem, actionsTarget.inBacklog && styles.sheetItemDisabled]}
                >
                  <Ionicons name={actionsTarget.inBacklog ? 'checkmark' : 'library-outline'} size={18} color={actionsTarget.inBacklog ? colors.emerald400 : colors.zinc400} />
                  <Text style={[styles.sheetItemLabel, actionsTarget.inBacklog && styles.sheetItemLabelDone]}>
                    {actionsTarget.inBacklog ? 'Já está em Quero jogar' : 'Marcar como Quero jogar'}
                  </Text>
                </Pressable>
              ) : null}
              {isAdmin ? (
                <Pressable
                  onPress={() => {
                    const game = actionsTarget.game;
                    setActionsTarget(null);
                    clubGameAdmin.openFor(game);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Gerenciar jogo do clube"
                  style={styles.sheetItem}
                >
                  <Ionicons name="ribbon-outline" size={18} color={colors.amber400} />
                  <Text style={styles.sheetItemLabel}>Gerenciar jogo do clube</Text>
                </Pressable>
              ) : null}
            </SheetScrollView>
          ) : null}
        </Sheet>

        <VoteParticipationSheet visible={participationOpen && canSeeParticipation} onClose={() => setParticipationOpen(false)} />

        {clubGameAdmin.sheet}
        {feedback ? <Snackbar message={feedback} onClose={closeFeedback} /> : null}
      </Screen>
      <VotingDeckGate key={`voting-deck-${userId ?? 'anonymous'}:${clubId ?? 'none'}:${deckRun}`} requested={deckRun > 0} />
    </>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  addButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  completedNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.md, marginBottom: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSoft },
  completedText: { flex: 1, gap: 2 },
  completedTitle: { ...typography.h3, color: colors.foreground },
  statusCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, marginBottom: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSoft },
  statusText: { flex: 1 },
  ballotRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.md },
  privacyBanner: { gap: spacing.sm, padding: spacing.md, marginBottom: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surfaceSoft },
  privacyHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  privacyTitle: { ...typography.h3, flex: 1, color: colors.foreground },
  privacyMessage: { ...typography.small, color: colors.zinc400, lineHeight: 18 },
  hiddenVotes: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 28 },
  hiddenVotesLabel: { fontSize: 12, fontWeight: '600', color: colors.zinc500 },
  preserved: { ...typography.small, color: colors.zinc400, marginBottom: spacing.md },
  errorBanner: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.red400,
    backgroundColor: colors.card,
  },
  errorBannerText: { flex: 1, color: colors.red300, fontSize: 12, fontWeight: '600', lineHeight: 17 },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 48,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSoft,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  searchInput: { flex: 1, color: colors.foreground, fontSize: 14 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  flatList: { flex: 1 },
  list: { gap: spacing.md, paddingBottom: spacing.xxxl },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm, marginTop: spacing.sm, paddingHorizontal: spacing.xs },
  groupPoints: { fontSize: 18, fontWeight: '700', color: colors.foreground },
  groupCount: { marginLeft: 'auto', fontSize: 13, fontWeight: '500', color: colors.zinc400 },
  dayLabel: { fontSize: 14, fontWeight: '700', color: colors.zinc300, marginTop: spacing.sm, marginBottom: spacing.sm, paddingHorizontal: spacing.md },
  card: {
    borderRadius: radii.xxl,
    borderWidth: 1,
    borderColor: colors.hairlineSoft,
    backgroundColor: colors.surfaceSofter,
    ...decorPanel(decor),
  },
  game: { padding: spacing.md, paddingBottom: spacing.sm, gap: spacing.xs },
  gameDivider: { borderTopWidth: 1, borderTopColor: decor?.line ?? colors.hairline },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  cover: { width: 72, height: 96, borderRadius: radii.sm, backgroundColor: colors.zinc900, ...decorSquare(decor) },
  info: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  title: { ...typography.h3, flex: 1, color: colors.foreground },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  gamePoints: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  voters: { minWidth: 44, minHeight: 28, justifyContent: 'center' },
  moreButton: { width: 44, height: 44, marginTop: -spacing.md, marginBottom: -spacing.sm, marginRight: -spacing.sm, alignItems: 'center', justifyContent: 'center' },
  myReason: { fontSize: 13, color: colors.red300, fontWeight: '600' },
  pagination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    height: 44,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
    marginTop: spacing.md,
  },
  paginationLabel: { fontSize: 11, fontWeight: '700', color: colors.zinc300 },
  sheetBody: { padding: spacing.lg, gap: spacing.sm },
  sheetItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radii.lg, backgroundColor: colors.surfaceSofter },
  sheetItemDisabled: { opacity: 0.6 },
  sheetItemLabel: { ...typography.small, color: colors.zinc300 },
  sheetItemLabelDone: { color: colors.emerald400 },
}));
