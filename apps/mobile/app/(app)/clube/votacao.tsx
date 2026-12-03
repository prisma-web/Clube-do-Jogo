import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Screen } from '@/components/Screen';
import { AppHeader } from '@/components/AppHeader';
import { AddGameToVoteSheet } from '@/components/AddGameToVoteSheet';
import { Chip } from '@/components/Chip';
import { PreferenceButtons } from '@/components/PreferenceButtons';
import { Sheet } from '@/components/Sheet';
import { VoteParticipantsSheet } from '@/components/VoteParticipantsSheet';
import { VoteReasonSheet, voteReasonLabel } from '@/components/VoteReasonSheet';
import { EmptyState, ErrorState, LoadingState } from '@/components/StateViews';
import { formatMonth, shiftMonth } from '@/lib/format';
import { getRankingFormula } from '@/platform/config';
import { useClubGameAdminAction } from '@/features/admin';
import { useApp } from '@/state/app-provider';
import { NoClubState } from '@/features/clubs';
import { VotingDeckGate } from '@/features/voting/VotingDeckGate';
import { useBacklog, useRanking, useVote } from '@/state/queries';
import { usePersistentState } from '@/hooks/use-persistent-state';
import { decorInk, decorInkText, decorPanel, decorSquare, themedStyles, useThemeColors, useThemeDecor, radii, spacing, typography } from '@/theme';
import { AvatarStack } from '@/features/club/CycleHero';
import {
  emptyChoiceProfiles,
  rankingGroups,
  rankingPointsUnit,
  voteChoices,
  type Game,
  type RankingGroup,
  type RankingItem,
  type RankingView,
  type VoteChoice,
  type VoteReason,
} from '@clube-do-jogo/domain';
import { gameCoverUrl } from '@/lib/media';
import { useGotyBadgeClearance } from '@/features/goty/GotyFloatingBadge';

const rankingViews: Array<{ value: RankingView; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { value: 'ranking', label: 'Ranking atual', icon: 'reorder-four-outline' },
  { value: 'recent', label: 'Adicionados recentemente', icon: 'calendar-outline' },
];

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
        <AppHeader title="Votação" />
        <NoClubState />
      </Screen>
    );
  }
  return <RankingContent />;
}

function RankingContent() {
  const colors = useThemeColors();
  const decor = useThemeDecor();
  const styles = useStyles();
  const badgeClearance = useGotyBadgeClearance();
  const router = useRouter();
  const { userId, clubId, isAdmin, isHistorical, selectedMonth } = useApp();
  const voteMonth = shiftMonth(selectedMonth, 1);
  const rankingQuery = useRanking();
  const vote = useVote();
  const backlog = useBacklog();
  const clubGameAdmin = useClubGameAdminAction();
  const [reasonTarget, setReasonTarget] = useState<{ item?: RankingItem; game?: Game } | null>(null);
  const [reasonToken, setReasonToken] = useState(0);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [participantsTarget, setParticipantsTarget] = useState<{ item: RankingItem; choice: VoteChoice } | null>(null);
  const [actionsTarget, setActionsTarget] = useState<RankingItem | null>(null);
  const [rankingSearch, setRankingSearch] = useState('');
  const [rankingView, setRankingView] = usePersistentState<RankingView>('clube-do-jogo:mobile:ranking-view', 'ranking');
  const [showAll, setShowAll] = useState(false);

  const ranking = useMemo(() => rankingQuery.data ?? [], [rankingQuery.data]);
  const groups = useMemo(() => rankingGroups(ranking, rankingView, rankingSearch), [ranking, rankingSearch, rankingView]);
  const visibleGroups = showAll ? groups : groups.slice(0, 10);

  function changeSearch(value: string) {
    setRankingSearch(value);
    setShowAll(false);
  }

  function changeView(value: RankingView) {
    setRankingView(value);
    setShowAll(false);
  }

  function choose(item: RankingItem, choice: VoteChoice) {
    if (isHistorical) return;
    if (choice === 'would_not_play') {
      if (item.myChoice === 'would_not_play') {
        vote.mutate({ gameId: item.game.id, choice: null });
        return;
      }
      setReasonToken(token => token + 1);
      setReasonTarget({ item });
      return;
    }
    vote.mutate({ gameId: item.game.id, choice: item.myChoice === choice ? null : choice });
  }

  function chooseSearch(game: Game, choice: VoteChoice) {
    if (isHistorical) return;
    const existing = ranking.find(item => item.game.id === game.id);
    if (existing) {
      choose(existing, choice);
      return;
    }
    if (choice === 'would_not_play') {
      setReasonToken(token => token + 1);
      setReasonTarget({ game });
      return;
    }
    vote.mutate({ gameId: game.id, game, choice });
  }

  function confirmReason(reason: VoteReason, reasonText: string | null) {
    if (!reasonTarget) return;
    const target = reasonTarget;
    setReasonTarget(null);
    if (target.item) {
      vote.mutate({ gameId: target.item.game.id, choice: 'would_not_play', reason, reasonText: reasonText ?? undefined });
    } else if (target.game) {
      vote.mutate({ gameId: target.game.id, game: target.game, choice: 'would_not_play', reason, reasonText: reasonText ?? undefined });
    }
  }

  function addToLibrary(item: RankingItem) {
    setActionsTarget(null);
    if (item.inBacklog || isHistorical) return;
    backlog.mutate({ gameId: item.game.id, inBacklog: true });
  }

  function renderGame(item: RankingItem, index: number) {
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
            <Text
              style={styles.title}
              numberOfLines={2}
              onPress={() => router.push({ pathname: '/(app)/jogos/[id]', params: { id: item.game.id } })}
            >
              {item.game.title}
            </Text>
            <View style={styles.metaRow}>
              {rankingView === 'recent' ? <AnimatedPoints value={item.totalPoints} style={styles.gamePoints} /> : null}
              <Pressable
                onPress={() => setParticipantsTarget({ item, choice: voteChoices.findLast(choice => item.choiceCounts[choice]) ?? 'would_play' })}
                accessibilityRole="button"
                accessibilityLabel={`Ver quem votou em ${item.game.title}`}
                style={styles.voters}
              >
                <AvatarStack people={item.voters} max={rankingView === 'recent' ? 3 : 4} size={28} />
              </Pressable>
            </View>
          </View>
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

        {item.myChoice === 'would_not_play' && item.myReason ? (
          <Text style={styles.myReason}>Meu motivo: {voteReasonLabel(item.myReason)}</Text>
        ) : null}

        <PreferenceButtons
          value={item.myChoice}
          counts={item.choiceCounts}
          closed={isHistorical}
          disabled={!isHistorical && vote.isPending}
          onChange={choice => (isHistorical ? setParticipantsTarget({ item, choice }) : choose(item, choice))}
        />
      </View>
    );
  }

  const actionError = vote.error ?? backlog.error;
  const showFilters = ranking.length > 0;
  const searchedEmpty = ranking.length > 0 && groups.length === 0;

  return (
    <Screen scroll={false} edges={[]}>
      <FlatList
        style={styles.flatList}
        data={visibleGroups}
        keyExtractor={group => `${rankingView}-${group.key}`}
        renderItem={({ item: group }: { item: RankingGroup }) => (
          <View>
            {group.placement !== null && group.points !== null ? (
              <View style={styles.groupHeader}>
                <View
                  style={[
                    styles.medal,
                    group.placement === 1 && styles.medalGold,
                    group.placement === 2 && styles.medalSilver,
                    group.placement === 3 && styles.medalBronze,
                  ]}
                  accessible
                  accessibilityLabel={`${group.label} lugar`}
                >
                  <Text style={[styles.medalText, group.placement <= 3 && styles.medalTextDark]}>{group.label}</Text>
                </View>
                <AnimatedPoints value={group.points} style={styles.groupPoints} />
                {group.items.length > 1 ? <Text style={styles.groupCount}>{group.items.length} jogos</Text> : null}
              </View>
            ) : (
              <Text style={styles.dayLabel}>{group.label}</Text>
            )}
            <View style={styles.card}>{group.items.map(renderGame)}</View>
          </View>
        )}
        contentContainerStyle={[styles.list, { paddingBottom: Math.max(spacing.xxxl, badgeClearance) }]}
        refreshing={rankingQuery.isRefetching}
        onRefresh={() => rankingQuery.refetch()}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View>
            <AppHeader
              title={`Votação para ${formatMonth(voteMonth, { includeYear: isHistorical })}`}
              subtitle={isHistorical ? 'Resultado preservado do ciclo encerrado' : 'Vote nos jogos do próximo ciclo'}
              right={!isHistorical ? (
                <Pressable
                  onPress={() => setAddSheetOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Adicionar jogo à votação"
                  style={styles.addButton}
                >
                  <Ionicons name="add" size={20} color={decor?.onInk ?? colors.violet300} />
                </Pressable>
              ) : undefined}
            />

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
                    <Chip key={item.value} label={item.label} icon={item.icon} selected={rankingView === item.value} onPress={() => changeView(item.value)} />
                  ))}
                </View>
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          rankingQuery.isLoading ? (
            <LoadingState label="Carregando ranking…" />
          ) : rankingQuery.isError ? (
            <ErrorState message={rankingQuery.error.message} onRetry={() => rankingQuery.refetch()} />
          ) : searchedEmpty ? (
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
              accessibilityLabel={showAll ? `Mostrar 10 ${rankingView === 'recent' ? 'dias' : 'colocações'}` : `Ver todos os ${groups.length} ${rankingView === 'recent' ? 'dias' : 'colocações'}`}
              style={styles.pagination}
            >
              <Ionicons name={showAll ? 'chevron-up' : 'chevron-down'} size={16} color={colors.zinc300} />
              <Text style={styles.paginationLabel}>
                {showAll ? `Mostrar 10 ${rankingView === 'recent' ? 'dias' : 'colocações'}` : `Ver todos os ${groups.length} ${rankingView === 'recent' ? 'dias' : 'colocações'}`}
              </Text>
            </Pressable>
          ) : null
        }
      />

      {actionError ? (
        <Pressable
          onPress={() => { vote.reset(); backlog.reset(); }}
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

      <VoteReasonSheet
        key={reasonToken}
        visible={Boolean(reasonTarget)}
        initialReason={reasonTarget?.item?.myReason}
        initialText={reasonTarget?.item?.myReasonText}
        onClose={() => setReasonTarget(null)}
        onConfirm={confirmReason}
      />

      <AddGameToVoteSheet
        visible={addSheetOpen}
        onClose={() => setAddSheetOpen(false)}
        ranking={ranking}
        onChoose={chooseSearch}
      />

      <VoteParticipantsSheet
        key={participantsTarget ? `${participantsTarget.item.game.id}:${participantsTarget.choice}` : 'closed'}
        visible={Boolean(participantsTarget)}
        onClose={() => setParticipantsTarget(null)}
        profiles={participantsTarget?.item.choiceProfiles ?? emptyChoiceProfiles()}
        initialChoice={participantsTarget?.choice ?? 'would_play'}
      />

      <Sheet visible={Boolean(actionsTarget)} title={actionsTarget?.game.title ?? ''} onClose={() => setActionsTarget(null)}>
        {actionsTarget ? (
          <View style={styles.sheetBody}>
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
          </View>
        ) : null}
      </Sheet>


      {clubGameAdmin.sheet}
      <VotingDeckGate key={`voting-deck-${userId ?? 'anonymous'}:${clubId ?? 'none'}`} />
    </Screen>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  addButton: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    ...decorInk(decor, 'control'),
  },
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
  medal: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.zinc800,
    alignItems: 'center',
    justifyContent: 'center',
    ...(decor && { ...decorInk(decor, 'control'), borderWidth: 2, borderColor: decor.medalEdge }),
  },
  medalGold: { backgroundColor: colors.amber400, borderColor: colors.amber300, ...(decor && { backgroundColor: decor.medals[0], borderColor: decor.medalEdge }) },
  medalSilver: { backgroundColor: colors.zinc300, borderColor: colors.zinc400, ...(decor && { backgroundColor: decor.medals[1], borderColor: decor.medalEdge }) },
  medalBronze: { backgroundColor: '#b3672b', borderColor: '#8a4e20', ...(decor && { backgroundColor: decor.medals[2], borderColor: decor.medalEdge }) },
  medalText: { fontSize: 18, fontWeight: '900', color: colors.zinc300, ...decorInkText(decor) },
  medalTextDark: { color: colors.amber950, ...decorInkText(decor) },
  card: {
    borderRadius: radii.xxl,
    borderWidth: 1,
    borderColor: colors.hairlineSoft,
    backgroundColor: colors.surfaceSofter,
    ...decorPanel(decor),
  },
  game: { padding: spacing.md, gap: spacing.md },
  gameDivider: { borderTopWidth: 1, borderTopColor: decor?.line ?? colors.hairline },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  cover: { width: 64, height: 86, borderRadius: radii.sm, backgroundColor: colors.zinc900, ...decorSquare(decor) },
  info: { flex: 1, minWidth: 0, minHeight: 86, justifyContent: 'center' },
  title: { ...typography.h3, color: colors.foreground },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  gamePoints: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  voters: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  moreButton: { width: 44, height: 44, marginTop: -spacing.sm, marginRight: -spacing.sm, alignItems: 'center', justifyContent: 'center' },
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
