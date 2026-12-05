import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { pendingVotingItems, type RankingItem, type VoteChoice, type VoteReason } from '@clube-do-jogo/domain';
import { PreferenceButtons } from '@/components/PreferenceButtons';
import { gameCoverUrl } from '@/lib/media';
import { RELEASE_SPRING } from '@/lib/motion';
import { useApp } from '@/state/app-provider';
import { useRanking, useVote, useVoteLedger, useVotePrivacy } from '@/state/queries';
import { decorPanel, radii, spacing, themedStyles, typography, useNativeTheme, useThemeColors } from '@/theme';
import { apiRoutes, type ApiRequestBody } from '@clube-do-jogo/data';
import { createMobileApiTransport, getMobileSupabaseClient } from '@/platform';
import { shiftMonth } from '@/lib/format';
import { useAutoModalTurn } from '@/features/auto-modal-turn';
import { useVoteReasonPrompt } from './use-vote-reason';

const SWIPE_THRESHOLD = 88;
const FLING_VELOCITY = 900;
const MAX_TILT_DEG = 14;
const HELD_RATIO = 0.42;
const STACK_DEPTH = 3;
const CARD_HEIGHT = 310;
const PEEK = 14;
const STACK_SPRING = { duration: 360, dampingRatio: 0.9 } as const;
const EXIT_TIMING = { duration: 300, easing: Easing.out(Easing.quad) } as const;
const FADE_TIMING = { duration: 200 } as const;

type Exit = -1 | 0 | 1;
type Role = 'top' | 'behind' | 'outgoing';
type Answer = { reason: VoteReason; reasonText: string | undefined };

function exitFor(choice: VoteChoice): Exit {
  return choice === 'would_play' ? 1 : choice === 'would_not_play' ? -1 : 0;
}

export function VotingDeckGate() {
  const router = useRouter();
  const colors = useThemeColors();
  const styles = useStyles();
  const { reduceMotion } = useNativeTheme();
  const { clubId, isDemo, isHistorical, selectedMonth } = useApp();
  const ranking = useRanking();
  const vote = useVote();
  const ledger = useVoteLedger();
  const privacy = useVotePrivacy();
  const unavailable = privacy.isLoading || privacy.locked;
  const [closed, setClosed] = useState(false);
  const [outgoing, setOutgoing] = useState<{ item: RankingItem; exit: Exit } | null>(null);
  const [heldId, setHeldId] = useState<string | null>(null);
  const [runIds, setRunIds] = useState<readonly string[]>([]);
  const [width, setWidth] = useState(320);
  const lean = useSharedValue(0);

  const cards = useMemo(() => {
    if (unavailable) return [];
    const excluded = new Set(ledger.keys());
    if (outgoing) excluded.add(outgoing.item.game.id);
    const pending = pendingVotingItems(ranking.data ?? [], excluded);
    const held = pending.find(item => item.game.id === heldId);
    return held ? [held, ...pending.filter(item => item !== held)] : pending;
  }, [heldId, ledger, outgoing, ranking.data, unavailable]);
  const card = cards[0];
  const busy = Boolean(outgoing) || heldId !== null;
  const answered = runIds.filter(id => ledger.has(id)).length;
  const visible = useAutoModalTurn('voting-deck', !closed && !isHistorical && ranking.isSuccess && Boolean(card ?? outgoing));

  const reasonPrompt = useVoteReasonPrompt<RankingItem>({
    onConfirm: (item, answer) => commit(item, 'would_not_play', answer),
    onDismiss: () => setHeldId(null),
  });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      setClosed(false);
      void ranking.refetch();
    });
    return () => subscription.remove();
  }, [ranking.refetch]);

  const hasCard = Boolean(card);
  useEffect(() => {
    if (!hasCard || isDemo || !clubId) return;
    const transport = createMobileApiTransport(getMobileSupabaseClient());
    const report = (action: 'opened' | 'closed') => {
      void transport.request(apiRoutes.pushVotingThreshold.path, {
        method: apiRoutes.pushVotingThreshold.method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clubId, action, voteMonth: shiftMonth(selectedMonth, 1) } satisfies ApiRequestBody<'pushVotingThreshold'>),
      }).catch(() => {});
    };
    report('opened');
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') report('closed');
    });
    return () => subscription.remove();
  }, [hasCard, clubId, isDemo, selectedMonth]);

  function commit(item: RankingItem, choice: VoteChoice, answer?: Answer) {
    if (outgoing) return;
    setHeldId(null);
    setOutgoing({ item, exit: exitFor(choice) });
    setRunIds(ids => (ids.includes(item.game.id) ? ids : [...ids, item.game.id]));
    vote.mutate({ gameId: item.game.id, choice, ...answer });
  }

  function holdNo(item: RankingItem) {
    if (busy) return;
    setHeldId(item.game.id);
    reasonPrompt.ask(item);
  }

  function choose(choice: VoteChoice) {
    if (!card || busy) return;
    if (choice === 'would_not_play') holdNo(card);
    else commit(card, choice);
  }

  function release(direction: Exit) {
    if (!card || busy) return;
    if (direction === 1) commit(card, 'would_play');
    else if (direction === -1) holdNo(card);
  }

  const gone = useCallback((gameId: string) => {
    setOutgoing(current => (current?.item.game.id === gameId ? null : current));
  }, []);

  function openDetails(gameId: string) {
    setClosed(true);
    router.push({ pathname: '/(app)/jogos/[id]', params: { id: gameId } });
  }

  if (!card && !outgoing) return null;

  const layers: Array<{ item: RankingItem; depth: number; role: Role }> = [
    ...cards.slice(0, STACK_DEPTH).map((item, depth) => ({ item, depth, role: (depth === 0 ? 'top' : 'behind') as Role })).reverse(),
    ...(outgoing ? [{ item: outgoing.item, depth: 0, role: 'outgoing' as Role }] : []),
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => (reasonPrompt.asking ? undefined : setClosed(true))}>
      <GestureHandlerRootView style={styles.flex}>
        <View style={styles.backdrop}>
          <View style={styles.dialog} accessibilityViewIsModal>
            <Pressable
              onPress={() => setClosed(true)}
              accessibilityRole="button"
              accessibilityLabel="Fechar votação rápida"
              hitSlop={12}
              style={styles.close}
              testID="voting-deck-close"
            >
              <Ionicons name="close" size={22} color={colors.zinc400} />
            </Pressable>

            <Text style={styles.eyebrow}>VOTAÇÃO RÁPIDA</Text>
            <Text style={styles.heading} accessibilityRole="header">Qual jogo você quer no clube?</Text>
            <Text style={styles.helper}>Deslize para escolher os jogos adicionados recentemente.</Text>

            <View style={styles.deck} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
              {layers.map(layer => (
                <DeckCard
                  key={layer.item.game.id}
                  item={layer.item}
                  depth={layer.depth}
                  role={layer.role}
                  held={layer.item.game.id === heldId}
                  exit={layer.role === 'outgoing' ? outgoing?.exit ?? 0 : 0}
                  interactive={!busy}
                  width={width}
                  reduceMotion={reduceMotion}
                  lean={lean}
                  label={`${layer.item.game.title}, jogo ${answered + 1} de ${answered + cards.length}`}
                  onRelease={release}
                  onGone={gone}
                  onOpen={openDetails}
                />
              ))}
            </View>

            <View style={styles.actions}>
              <PreferenceButtons value={null} lean={lean} disabled={busy || !card} onChange={choose} />
            </View>
            {vote.isError ? <Text style={styles.error} accessibilityRole="alert">{vote.error.message}</Text> : null}
            {card ? <Text style={styles.progress}>{answered + 1} de {answered + cards.length}</Text> : null}
          </View>
        </View>
        {reasonPrompt.sheet}
      </GestureHandlerRootView>
    </Modal>
  );
}

function DeckCard({ item, depth, role, held, exit, interactive, width, reduceMotion, lean, label, onRelease, onGone, onOpen }: {
  item: RankingItem;
  depth: number;
  role: Role;
  held: boolean;
  exit: Exit;
  interactive: boolean;
  width: number;
  reduceMotion: boolean;
  lean: SharedValue<number>;
  label: string;
  onRelease: (direction: Exit) => void;
  onGone: (gameId: string) => void;
  onOpen: (gameId: string) => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const x = useSharedValue(0);
  const fade = useSharedValue(1);
  const level = useSharedValue(depth);
  const gameId = item.game.id;

  useEffect(() => {
    level.set(reduceMotion ? depth : withSpring(depth, STACK_SPRING));
  }, [depth, level, reduceMotion]);

  useEffect(() => {
    if (role !== 'top') return;
    const target = held ? -width * HELD_RATIO : 0;
    fade.set(reduceMotion ? 1 : withTiming(1, FADE_TIMING));
    x.set(reduceMotion ? target : withSpring(target, RELEASE_SPRING));
  }, [fade, held, reduceMotion, role, width, x]);

  useEffect(() => {
    if (role !== 'outgoing') return;
    const done = () => {
      'worklet';
      scheduleOnRN(onGone, gameId);
    };
    if (reduceMotion || exit === 0) fade.set(withTiming(0, FADE_TIMING, done));
    else x.set(withTiming(exit * width * 1.5, EXIT_TIMING, done));
  }, [exit, fade, gameId, onGone, reduceMotion, role, width, x]);

  useAnimatedReaction(
    () => (role === 'top' ? x.get() : null),
    value => {
      if (value !== null) lean.set(Math.max(-1, Math.min(1, value / SWIPE_THRESHOLD)));
    },
    [role],
  );

  const pan = useMemo(() => Gesture.Pan()
    .enabled(role === 'top' && interactive)
    .activeOffsetX([-10, 10])
    .failOffsetY([-16, 16])
    .onUpdate(event => {
      'worklet';
      x.set(event.translationX);
    })
    .onEnd(event => {
      'worklet';
      const dx = event.translationX;
      const direction = dx > SWIPE_THRESHOLD || (event.velocityX > FLING_VELOCITY && dx > 24) ? 1
        : dx < -SWIPE_THRESHOLD || (event.velocityX < -FLING_VELOCITY && dx < -24) ? -1 : 0;
      if (direction === 0) {
        x.set(reduceMotion ? 0 : withSpring(0, RELEASE_SPRING));
        return;
      }
      scheduleOnRN(onRelease, direction);
    })
    .onFinalize((_event, success) => {
      'worklet';
      if (!success) x.set(reduceMotion ? 0 : withSpring(0, RELEASE_SPRING));
    }), [interactive, onRelease, reduceMotion, role, x]);

  const cardStyle = useAnimatedStyle(() => {
    const dx = x.get();
    const stack = level.get();
    return {
      opacity: fade.get(),
      transform: [
        { translateX: dx },
        { translateY: stack * PEEK + (dx * dx) / Math.max(width, 1) * 0.12 },
        { rotate: `${(dx / Math.max(width, 1)) * MAX_TILT_DEG}deg` },
        { scale: 1 - stack * 0.05 },
      ],
    };
  });
  const dimStyle = useAnimatedStyle(() => ({ opacity: interpolate(level.get(), [0, 2], [0, 0.5], 'clamp') }));
  const noStyle = useAnimatedStyle(() => ({ opacity: interpolate(-x.get(), [12, SWIPE_THRESHOLD], [0, 1], 'clamp') }));
  const yesStyle = useAnimatedStyle(() => ({ opacity: interpolate(x.get(), [12, SWIPE_THRESHOLD], [0, 1], 'clamp') }));

  const front = role !== 'behind';
  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.card, role === 'behind' && styles.cardBehind, cardStyle]}
        pointerEvents={role === 'top' ? 'auto' : 'none'}
        accessibilityElementsHidden={role !== 'top'}
        importantForAccessibility={role === 'top' ? 'auto' : 'no-hide-descendants'}
        accessibilityLabel={role === 'top' ? label : undefined}
        testID={role === 'top' ? 'voting-deck-card' : undefined}
      >
        <Pressable
          disabled={!interactive}
          onPress={() => onOpen(gameId)}
          accessibilityRole="button"
          accessibilityLabel={`Ver detalhes de ${item.game.title}`}
          style={styles.coverPressable}
        >
          <Image source={{ uri: gameCoverUrl(item.game.image_url) }} style={styles.cover} contentFit="cover" />
          <View style={styles.coverHint}>
            <Ionicons name="information-circle-outline" size={15} color={colors.white} />
            <Text style={styles.coverHintLabel}>Toque para saber mais</Text>
          </View>
        </Pressable>
        <View style={styles.cardBody}>
          <Text style={styles.title} numberOfLines={2}>{item.game.title}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {[item.game.release_year, item.game.duration_hours ? `${item.game.duration_hours} h` : null].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {front ? (
          <>
            <Animated.View pointerEvents="none" style={[styles.edge, { borderColor: colors.red400, backgroundColor: `${colors.red400}14` }, noStyle]} />
            <Animated.View pointerEvents="none" style={[styles.edge, { borderColor: colors.emerald400, backgroundColor: `${colors.emerald400}14` }, yesStyle]} />
          </>
        ) : (
          <Animated.View pointerEvents="none" style={[styles.dim, dimStyle]} />
        )}
      </Animated.View>
    </GestureDetector>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  flex: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: 'rgba(0,0,0,0.76)' },
  dialog: {
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
    borderRadius: radii.xxxl,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surface,
    padding: spacing.xl,
    ...decorPanel(decor, 'dialog'),
  },
  close: { position: 'absolute', zIndex: 2, top: spacing.md, right: spacing.md, padding: spacing.xs },
  eyebrow: { ...typography.tiny, color: colors.violet300, marginRight: spacing.xxxl },
  heading: { ...typography.h2, color: colors.foreground, marginTop: spacing.xs, marginRight: spacing.xxxl },
  helper: { ...typography.small, color: colors.zinc400, lineHeight: 18, marginTop: spacing.sm },
  deck: { height: CARD_HEIGHT + PEEK * 2, marginTop: spacing.lg },
  card: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: CARD_HEIGHT,
    overflow: 'hidden',
    transformOrigin: '50% 100%',
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.card,
    shadowColor: colors.black,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
    ...(decor && { elevation: 0, shadowOpacity: 0 }),
  },
  cardBehind: { shadowOpacity: 0.18, elevation: 3, ...(decor && { elevation: 0, shadowOpacity: 0 }) },
  coverPressable: { height: 238, backgroundColor: colors.surfaceDeep },
  cover: { width: '100%', height: '100%' },
  coverHint: { position: 'absolute', right: spacing.sm, bottom: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: 'rgba(0,0,0,0.66)', borderRadius: radii.full, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  coverHintLabel: { color: colors.white, fontSize: 10, fontWeight: '800' },
  cardBody: { padding: spacing.md },
  title: { ...typography.h3, color: colors.foreground },
  meta: { ...typography.small, color: colors.zinc400, marginTop: 3 },
  edge: { ...StyleSheet.absoluteFill, borderRadius: radii.xl, borderWidth: 2 },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: colors.black },
  actions: { marginTop: spacing.md },
  error: { ...typography.small, color: colors.red300, textAlign: 'center', marginTop: spacing.md },
  progress: { ...typography.tiny, color: colors.zinc500, textAlign: 'center', marginTop: spacing.md },
}));
