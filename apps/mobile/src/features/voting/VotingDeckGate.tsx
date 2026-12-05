import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  quickDeckCards,
  voteChoiceLabels,
  voteLedgerExcludes,
  votingProgressLabels,
  type RankingItem,
  type VoteChoice,
} from '@clube-do-jogo/domain';
import { apiRoutes, dataErrorCode, SERVER_RULE_MESSAGES, type ApiRequestBody } from '@clube-do-jogo/data';
import { voteChoiceOptions } from '@/components/vote-choice-options';
import { Button } from '@/components/Button';
import { gameCoverUrl } from '@/lib/media';
import { RELEASE_SPRING } from '@/lib/motion';
import { useApp } from '@/state/app-provider';
import { useRanking, useVote, useVoteLedger, useVotePrivacy } from '@/state/queries';
import { radii, spacing, themedStyles, typography, useNativeTheme, useThemeColors, useThemeDecor } from '@/theme';
import { createMobileApiTransport, getMobileSupabaseClient } from '@/platform';
import { shiftMonth } from '@/lib/format';
import { useAutoModalTurn } from '@/features/auto-modal-turn';
import { useVoteReasonPrompt } from './use-vote-reason';
import { deckBusy, deckStep, initialDeckState, type DeckEvent, type DeckState } from './deck-machine';

const SWIPE_X = 96;
const SWIPE_UP = 110;
const FLING_VELOCITY = 900;
const MAX_TILT_DEG = 16;
const HELD_RATIO = 0.55;
const STACK_DEPTH = 3;
const CARD_RATIO = 88 / 63;
const MAX_CARD_WIDTH = 360;
const STACK_TILT = [0, -3, 2.5];
const STACK_SPRING = { duration: 380, dampingRatio: 0.85 } as const;
const EXIT_TIMING = { duration: 320, easing: Easing.out(Easing.quad) } as const;
const FADE_TIMING = { duration: 220 } as const;
const SHEEN = 'linear-gradient(115deg, rgba(255,255,255,0) 30%, rgba(255,255,255,0.22) 47%, rgba(255,255,255,0.05) 53%, rgba(255,255,255,0) 70%)';

type Role = 'top' | 'behind' | 'outgoing';
type Direction = 'left' | 'right' | 'up';

const choiceForDirection: Record<Direction, VoteChoice> = { left: 'would_not_play', right: 'would_play', up: 'neutral' };

function typeLine(item: RankingItem): string {
  const { release_year: year, duration_hours: hours, genres } = item.game;
  return [year, hours ? `${hours} h` : null, genres?.[0]].filter(Boolean).join(' · ');
}

function leanFor(choice: VoteChoice, x: number, y: number): number {
  'worklet';
  if (choice === 'would_play') return interpolate(x, [16, SWIPE_X], [0, 1], 'clamp');
  if (choice === 'would_not_play') return interpolate(-x, [16, SWIPE_X], [0, 1], 'clamp');
  return Math.abs(x) > -y ? 0 : interpolate(-y, [16, SWIPE_UP], [0, 1], 'clamp');
}

export function VotingDeckGate() {
  const router = useRouter();
  const colors = useThemeColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useNativeTheme();
  const { clubId, isDemo, isHistorical, selectedMonth } = useApp();
  const ranking = useRanking();
  const vote = useVote();
  const ledger = useVoteLedger();
  const privacy = useVotePrivacy();
  const unavailable = privacy.isLoading || privacy.locked;
  const [closed, setClosed] = useState(false);
  const [deck, setDeck] = useState<DeckState>(initialDeckState);
  const machine = useRef<DeckState>(initialDeckState);
  const [leaving, setLeaving] = useState<RankingItem | null>(null);
  const [runIds, setRunIds] = useState<readonly string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [limitMessage, setLimitMessage] = useState<string>(SERVER_RULE_MESSAGES.vote_limit_reached);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);

  const cards = useMemo(
    () => (unavailable ? [] : quickDeckCards(ranking.data ?? [], ledger, { reviewed: deck.outgoing ? [deck.outgoing.gameId] : [], held: deck.held, limit: Number.POSITIVE_INFINITY })),
    [deck.held, deck.outgoing, ledger, ranking.data, unavailable],
  );
  const card = cards[0];
  const topId = card?.game.id ?? null;
  const outgoing = deck.outgoing && leaving?.game.id === deck.outgoing.gameId ? leaving : null;
  const busy = deckBusy(deck);
  const answered = runIds.filter(id => voteLedgerExcludes(ledger, id)).length;
  const finished = !card && !outgoing && runIds.length > 0;
  const visible = useAutoModalTurn('voting-deck', !closed && !isHistorical && ranking.isSuccess && !unavailable && Boolean(card ?? outgoing ?? finished));

  const cardWidth = Math.max(0, Math.min(MAX_CARD_WIDTH, stage.width - spacing.xl * 2, (stage.height - 40) / CARD_RATIO));
  const cardHeight = cardWidth * CARD_RATIO;

  const reasonPrompt = useVoteReasonPrompt<string>({
    onConfirm: (gameId, answer) => dispatch({ type: 'confirmReason', gameId, reason: answer.reason, reasonText: answer.reasonText }),
    onDismiss: () => dispatch({ type: 'dismissReason' }),
  });

  function dispatch(event: DeckEvent) {
    const step = deckStep(machine.current, event, topId);
    machine.current = step.state;
    setDeck(step.state);
    if (step.blocked) setNotice(limitMessage);
    if (step.askReason) reasonPrompt.ask(step.askReason);
    if (!step.vote) return;
    const { gameId } = step.vote;
    setLeaving(cards.find(item => item.game.id === gameId) ?? null);
    setNotice(null);
    setRunIds(ids => (ids.includes(gameId) ? ids : [...ids, gameId]));
    vote.mutate(step.vote, {
      onError: error => {
        const limitReached = dataErrorCode(error) === 'vote_limit_reached';
        if (limitReached) setLimitMessage(error.message);
        dispatchRef.current({ type: 'failed', limitReached });
        setNotice(error.message);
      },
    });
  }
  const dispatchRef = useRef(dispatch);
  useLayoutEffect(() => {
    dispatchRef.current = dispatch;
  });

  const onRelease = useCallback((direction: Direction, gameId: string) => {
    dispatchRef.current({ type: 'choose', gameId, choice: choiceForDirection[direction] });
  }, []);
  const onGone = useCallback((gameId: string) => dispatchRef.current({ type: 'gone', gameId }), []);
  const onBlocked = useCallback((gameId: string) => dispatchRef.current({ type: 'choose', gameId, choice: 'would_play' }), []);
  const onOpen = useCallback((gameId: string) => {
    setClosed(true);
    router.push({ pathname: '/(app)/jogos/[id]', params: { id: gameId } });
  }, [router]);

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

  if (!card && !outgoing && !finished) return null;

  const layers: Array<{ item: RankingItem; depth: number; role: Role }> = [
    ...cards.slice(0, STACK_DEPTH).map((item, depth) => ({ item, depth, role: (depth === 0 ? 'top' : 'behind') as Role })).reverse(),
    ...(outgoing ? [{ item: outgoing, depth: 0, role: 'outgoing' as Role }] : []),
  ];

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={() => setClosed(true)}
    >
      <GestureHandlerRootView style={styles.root}>
        <View style={[styles.screen, { paddingTop: insets.top + spacing.xs, paddingBottom: insets.bottom + spacing.lg }]} accessibilityViewIsModal>
          <View style={styles.topBar}>
            <Pressable
              onPress={() => setClosed(true)}
              accessibilityRole="button"
              accessibilityLabel="Fechar votação rápida"
              hitSlop={8}
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
              testID="voting-deck-close"
            >
              <Ionicons name="close" size={24} color={colors.white} />
            </Pressable>
            <Text style={styles.topTitle} accessibilityRole="header">{votingProgressLabels.quickVoting}</Text>
            <Text style={styles.progress}>{card ? `${answered + 1} de ${answered + cards.length}` : ''}</Text>
          </View>

          <View style={styles.stage} onLayout={event => setStage({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
            {finished ? (
              <View style={styles.done}>
                <Ionicons name="checkmark-circle" size={56} color={colors.emerald400} />
                <Text style={styles.doneTitle} accessibilityRole="header">{votingProgressLabels.allVotedTitle}</Text>
                <Text style={styles.doneMessage}>{votingProgressLabels.allVotedMessage}</Text>
                <Button label="Fechar" onPress={() => setClosed(true)} style={styles.doneButton} />
              </View>
            ) : cardWidth > 0 ? (
              <View style={{ width: cardWidth, height: cardHeight }}>
                {layers.map(layer => (
                  <DeckCard
                    key={layer.item.game.id}
                    item={layer.item}
                    depth={layer.depth}
                    role={layer.role}
                    held={layer.item.game.id === deck.held}
                    exit={layer.role === 'outgoing' ? deck.outgoing?.choice ?? 'neutral' : 'neutral'}
                    interactive={!busy}
                    allowRight={!deck.wouldPlayBlocked}
                    width={cardWidth}
                    height={cardHeight}
                    reduceMotion={reduceMotion}
                    dragX={dragX}
                    dragY={dragY}
                    onRelease={onRelease}
                    onGone={onGone}
                    onBlocked={onBlocked}
                    onOpen={onOpen}
                  />
                ))}
              </View>
            ) : null}
          </View>

          <Text style={styles.notice} accessibilityRole={notice ? 'alert' : undefined} numberOfLines={3}>{notice ?? ' '}</Text>
          {!finished ? (
            <View style={styles.actions}>
              {voteChoiceOptions.map(option => (
                <ActionButton
                  key={option.value}
                  choice={option.value}
                  disabled={busy || !card || (option.value === 'would_play' && deck.wouldPlayBlocked)}
                  dragX={dragX}
                  dragY={dragY}
                  onPress={() => topId && dispatch({ type: 'choose', gameId: topId, choice: option.value })}
                />
              ))}
            </View>
          ) : null}
        </View>
        {reasonPrompt.sheet}
      </GestureHandlerRootView>
    </Modal>
  );
}

function ActionButton({ choice, disabled, dragX, dragY, onPress }: {
  choice: VoteChoice;
  disabled: boolean;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const option = voteChoiceOptions.find(entry => entry.value === choice) ?? voteChoiceOptions[0];
  const accent = option.accent(colors);
  const big = choice !== 'neutral';
  const size = big ? 66 : 54;
  const glowStyle = useAnimatedStyle(() => ({ opacity: leanFor(choice, dragX.get(), dragY.get()) }));
  return (
    <View style={styles.actionColumn}>
      <View style={styles.actionSlot}>
        <Pressable
          disabled={disabled}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={option.accessibilityName}
          accessibilityState={{ disabled }}
          style={[styles.action, { width: size, height: size }, disabled && styles.actionDisabled]}
        >
          {({ pressed }) => (
            <>
              <Ionicons name={option.icon} size={big ? 32 : 26} color={colors.zinc300} />
              <Animated.View
                pointerEvents="none"
                style={[styles.actionGlow, { borderColor: accent, backgroundColor: `${accent}2e` }, pressed && !disabled ? styles.on : glowStyle]}
              >
                <Ionicons name={option.selectedIcon} size={big ? 32 : 26} color={accent} />
              </Animated.View>
            </>
          )}
        </Pressable>
      </View>
      <Text style={styles.actionLabel}>{voteChoiceLabels[choice]}</Text>
    </View>
  );
}

function Stamp({ label, color, tilt, style }: { label: string; color: string; tilt: string; style: object }) {
  const styles = useStyles();
  return (
    <Animated.View pointerEvents="none" style={[styles.stamp, { borderColor: color, transform: [{ rotate: tilt }] }, style]}>
      <Text style={[styles.stampLabel, { color }]}>{label}</Text>
    </Animated.View>
  );
}

function DeckCard({ item, depth, role, held, exit, interactive, allowRight, width, height, reduceMotion, dragX, dragY, onRelease, onGone, onBlocked, onOpen }: {
  item: RankingItem;
  depth: number;
  role: Role;
  held: boolean;
  exit: VoteChoice;
  interactive: boolean;
  allowRight: boolean;
  width: number;
  height: number;
  reduceMotion: boolean;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  onRelease: (direction: Direction, gameId: string) => void;
  onGone: (gameId: string) => void;
  onBlocked: (gameId: string) => void;
  onOpen: (gameId: string) => void;
}) {
  const colors = useThemeColors();
  const decor = useThemeDecor();
  const styles = useStyles();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const fade = useSharedValue(1);
  const level = useSharedValue(depth);
  const gameId = item.game.id;
  const kind = typeLine(item);

  useEffect(() => {
    level.set(reduceMotion ? depth : withSpring(depth, STACK_SPRING));
  }, [depth, level, reduceMotion]);

  useEffect(() => {
    if (role === 'outgoing') return;
    const target = role === 'top' && held ? -width * HELD_RATIO : 0;
    fade.set(reduceMotion ? 1 : withTiming(1, FADE_TIMING));
    x.set(reduceMotion ? target : withSpring(target, RELEASE_SPRING));
    y.set(reduceMotion ? 0 : withSpring(0, RELEASE_SPRING));
  }, [fade, held, reduceMotion, role, width, x, y]);

  useEffect(() => {
    if (role !== 'outgoing') return;
    const done = () => {
      'worklet';
      scheduleOnRN(onGone, gameId);
    };
    if (reduceMotion) {
      fade.set(withTiming(0, FADE_TIMING, done));
      return;
    }
    if (exit === 'neutral') {
      y.set(withTiming(-height * 2.2, EXIT_TIMING, done));
      return;
    }
    const side = exit === 'would_play' ? 1 : -1;
    const travel = Math.abs(side * width * 1.9 - x.get());
    x.set(withTiming(side * width * 1.9, EXIT_TIMING, done));
    y.set(withTiming(y.get() + travel * 0.22, EXIT_TIMING));
  }, [exit, fade, gameId, height, onGone, reduceMotion, role, width, x, y]);

  useAnimatedReaction(
    () => (role === 'top' ? [x.get(), y.get()] : null),
    value => {
      if (!value) return;
      dragX.set(value[0]);
      dragY.set(value[1]);
    },
    [role],
  );

  const pan = useMemo(() => {
    const settle = () => {
      'worklet';
      x.set(reduceMotion ? 0 : withSpring(0, RELEASE_SPRING));
      y.set(reduceMotion ? 0 : withSpring(0, RELEASE_SPRING));
    };
    return Gesture.Pan()
      .enabled(role === 'top' && interactive)
      .minDistance(8)
      .onUpdate(event => {
        'worklet';
        x.set(event.translationX);
        y.set(event.translationY);
      })
      .onEnd(event => {
        'worklet';
        const dx = event.translationX;
        const dy = event.translationY;
        const upward = -dy > Math.abs(dx);
        const direction: Direction | null = upward
          ? (-dy > SWIPE_UP || (event.velocityY < -FLING_VELOCITY && -dy > 32) ? 'up' : null)
          : dx > SWIPE_X || (event.velocityX > FLING_VELOCITY && dx > 32) ? 'right'
            : dx < -SWIPE_X || (event.velocityX < -FLING_VELOCITY && dx < -32) ? 'left' : null;
        if (direction === null || (direction === 'right' && !allowRight)) {
          settle();
          if (direction === 'right') scheduleOnRN(onBlocked, gameId);
          return;
        }
        scheduleOnRN(onRelease, direction, gameId);
      })
      .onFinalize((_event, success) => {
        'worklet';
        if (!success) settle();
      });
  }, [allowRight, gameId, interactive, onBlocked, onRelease, reduceMotion, role, x, y]);

  const cardStyle = useAnimatedStyle(() => {
    const stack = level.get();
    const rest = interpolate(stack, [0, 1, 2], STACK_TILT, 'clamp');
    return {
      opacity: fade.get(),
      transform: [
        { translateX: x.get() },
        { translateY: y.get() + stack * 12 },
        { rotate: `${(x.get() / Math.max(width, 1)) * MAX_TILT_DEG + rest}deg` },
        { scale: 1 - stack * 0.045 },
      ],
    };
  });
  const dimStyle = useAnimatedStyle(() => ({ opacity: interpolate(level.get(), [0, 2], [0, 0.55], 'clamp') }));
  const sheenStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + Math.min(0.45, Math.abs(x.get()) / Math.max(width, 1)),
    transform: [{ translateX: -width * 0.5 + x.get() * 0.7 + y.get() * 0.3 }],
  }));
  const yesStyle = useAnimatedStyle(() => ({ opacity: leanFor('would_play', x.get(), y.get()) }));
  const noStyle = useAnimatedStyle(() => ({ opacity: leanFor('would_not_play', x.get(), y.get()) }));
  const neutralStyle = useAnimatedStyle(() => ({ opacity: leanFor('neutral', x.get(), y.get()) }));

  const front = role !== 'behind';
  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.card, cardStyle]}
        pointerEvents={role === 'top' ? 'auto' : 'none'}
        accessibilityElementsHidden={role !== 'top'}
        importantForAccessibility={role === 'top' ? 'auto' : 'no-hide-descendants'}
        accessibilityLabel={role === 'top' ? [item.game.title, kind].filter(Boolean).join('. ') : undefined}
        testID={role === 'top' ? 'voting-deck-card' : undefined}
      >
        <View style={styles.face}>
          <Image source={{ uri: gameCoverUrl(item.game.image_url) }} style={styles.art} contentFit="cover" />
          <Animated.View pointerEvents="none" style={[styles.sheen, { width: width * 2 }, sheenStyle]} />
          <View pointerEvents="none" style={[styles.frame, { borderColor: decor?.ink ?? `${colors.violet300}99` }]} />
          <View style={styles.plate}>
            <View style={styles.plateText}>
              <Text style={styles.title} numberOfLines={2}>{item.game.title}</Text>
              {kind ? <Text style={styles.kind} numberOfLines={1}>{kind}</Text> : null}
            </View>
            <Pressable
              onPress={() => onOpen(gameId)}
              disabled={role !== 'top' || !interactive}
              accessibilityRole="button"
              accessibilityLabel={`Ver detalhes de ${item.game.title}`}
              hitSlop={10}
              style={({ pressed }) => [styles.info, pressed && styles.pressed]}
            >
              <Ionicons name="information-circle-outline" size={24} color={colors.white} />
            </Pressable>
          </View>
          {!front ? <Animated.View pointerEvents="none" style={[styles.dim, dimStyle]} /> : null}
        </View>
        {front ? (
          <>
            <Stamp label={voteChoiceLabels.would_play.toUpperCase()} color={colors.emerald400} tilt="-14deg" style={[styles.stampLeft, yesStyle]} />
            <Stamp label={voteChoiceLabels.would_not_play.toUpperCase()} color={colors.red400} tilt="14deg" style={[styles.stampRight, noStyle]} />
            <Stamp label={voteChoiceLabels.neutral.toUpperCase()} color={colors.white} tilt="-6deg" style={[styles.stampMiddle, neutralStyle]} />
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  root: { flex: 1 },
  screen: { flex: 1, backgroundColor: 'rgba(6,6,10,0.97)', paddingHorizontal: spacing.lg },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full, backgroundColor: 'rgba(255,255,255,0.08)' },
  topTitle: { ...typography.small, flex: 1, textAlign: 'center', color: colors.zinc300, fontWeight: '700' },
  progress: { ...typography.small, minWidth: 44, textAlign: 'right', color: colors.zinc300, fontWeight: '700', fontVariant: ['tabular-nums'] },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    transformOrigin: '50% 90%',
    borderRadius: radii.xl,
    backgroundColor: colors.card,
    shadowColor: colors.black,
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  face: { flex: 1, borderRadius: radii.xl, overflow: 'hidden', backgroundColor: colors.surfaceDeep },
  art: { ...StyleSheet.absoluteFill },
  sheen: { position: 'absolute', top: 0, bottom: 0, left: 0, experimental_backgroundImage: SHEEN },
  frame: { position: 'absolute', top: 7, left: 7, right: 7, bottom: 7, borderRadius: radii.lg, borderWidth: decor ? 2 : 1.5 },
  plate: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: radii.md,
    backgroundColor: 'rgba(8,8,12,0.74)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  plateText: { flex: 1, minWidth: 0 },
  title: { ...typography.h3, color: colors.white },
  kind: { ...typography.small, color: 'rgba(255,255,255,0.72)', marginTop: 2 },
  info: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: colors.black },
  stamp: { position: 'absolute', paddingHorizontal: spacing.md, paddingVertical: 4, borderWidth: 3, borderRadius: radii.sm, backgroundColor: 'rgba(0,0,0,0.35)' },
  stampLabel: { fontSize: 28, fontWeight: '900', letterSpacing: 2 },
  stampLeft: { top: 28, left: 22 },
  stampRight: { top: 28, right: 22 },
  stampMiddle: { top: '38%', alignSelf: 'center' },
  notice: { ...typography.small, minHeight: 36, textAlign: 'center', color: colors.amber400, marginTop: spacing.sm },
  actions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: spacing.xl },
  actionColumn: { alignItems: 'center', gap: spacing.xs, minWidth: 72 },
  actionSlot: { width: 66, height: 66, alignItems: 'center', justifyContent: 'center' },
  action: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: colors.surface,
    shadowColor: colors.black,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  actionGlow: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full, borderWidth: 2 },
  actionLabel: { ...typography.tiny, color: colors.zinc400 },
  actionDisabled: { opacity: 0.4 },
  on: { opacity: 1 },
  pressed: { opacity: 0.7 },
  done: { alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xl, maxWidth: 360 },
  doneTitle: { ...typography.h2, color: colors.white, textAlign: 'center' },
  doneMessage: { ...typography.body, color: colors.zinc300, textAlign: 'center' },
  doneButton: { alignSelf: 'stretch', marginTop: spacing.sm },
}));
