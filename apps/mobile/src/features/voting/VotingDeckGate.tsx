import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  parseQuickVotingClosedAt,
  QUICK_DECK_ENTRANCE,
  quickCardLayout,
  quickDeckCards,
  quickDeckEntranceCards,
  quickVotingClosedKey,
  quickVotingOpensOnArrival,
  releaseChoice,
  SWIPE_DOWN,
  SWIPE_X,
  voteChoiceLabels,
  voteLedgerExcludes,
  votingProgressLabels,
  wouldPlayUsed,
  type RankingItem,
  type VoteChoice,
} from '@clube-do-jogo/domain';
import { apiRoutes, dataErrorCode, SERVER_RULE_MESSAGES, voteLimitCap, type ApiRequestBody } from '@clube-do-jogo/data';
import { voteChoiceOptions } from '@/components/vote-choice-options';
import { Button } from '@/components/Button';
import { Snackbar, type SnackbarMessage } from '@/components/Snackbar';
import { RELEASE_SPRING } from '@/lib/motion';
import { useApp } from '@/state/app-provider';
import { useRanking, useVote, useVoteLedger, useVotePrivacy } from '@/state/queries';
import { radii, spacing, themedStyles, typography, useNativeTheme, useThemeColors } from '@/theme';
import { createMobileApiTransport, getMobileSupabaseClient } from '@/platform';
import { nativeStorage } from '@/platform/storage';
import { shiftMonth } from '@/lib/format';
import { useAutoModalTurn } from '@/features/auto-modal-turn';
import { useVoteReasonPrompt } from './use-vote-reason';
import { gameCoverUrl } from '@/lib/media';
import { cardAccessibilityLabel, QuickVoteCardFace, type CardArt } from './QuickVoteCardFace';
import { cardRadius, cardTextures } from './CardSurface';
import { cardTilt } from './card-paint';
import { DeckEntrance } from './DeckEntrance';
import { entranceTotal, phase, stackDim, STACK_DROP, STACK_SHRINK, STACK_TILT } from './deck-entrance';
import { useCoverRatios } from './use-cover-ratios';
import {
  deckBusy,
  deckDealing,
  deckOrderPin,
  deckStep,
  deckWouldPlayBlocked,
  initialDeckState,
  type DeckEvent,
  type DeckState,
} from './deck-machine';

const MAX_TILT_DEG = 16;
const HELD_RATIO = 0.55;
const STACK_DEPTH = 3;
const ART_AHEAD = QUICK_DECK_ENTRANCE.maxCards;
const ART_WAIT_MS = 1200;
const CARD_RATIO = 88 / 63;
const MAX_CARD_WIDTH = 360;
const STACK_SPRING = { duration: 380, dampingRatio: 0.85 } as const;
const EXIT_TIMING = { duration: 320, easing: Easing.out(Easing.quad) } as const;
const FADE_TIMING = { duration: 220 } as const;
const NUDGE_TIMING = { duration: 110, easing: Easing.out(Easing.quad) } as const;
const ACTIONS_HEIGHT = 96;
const MAX_TILT_X = 15;
const MAX_TILT_Y = 19;
const CARD_PERSPECTIVE = 900;
const buttonEasing = Easing.bezierFn(0.2, 0.8, 0.2, 1);
const topEasing = Easing.bezierFn(0, 0, 0.58, 1);
const CARD_WARMUP = [cardTextures.back, cardTextures.stars, cardTextures.gemRimSilver, cardTextures.gemFill];
const FALLBACK_ART: CardArt = { kind: 'ready', layout: 'full', ratio: 0 };

type Role = 'top' | 'behind' | 'outgoing';
type Arrival = { phase: 'deciding' | 'open' | 'quiet'; at: number };
type Leaving = { item: RankingItem; art: CardArt };

function leanFor(choice: VoteChoice, x: number, y: number): number {
  'worklet';
  if (choice === 'would_play') return interpolate(x, [16, SWIPE_X], [0, 1], 'clamp');
  if (choice === 'would_not_play') return interpolate(-x, [16, SWIPE_X], [0, 1], 'clamp');
  return Math.abs(x) > y ? 0 : interpolate(y, [16, SWIPE_DOWN], [0, 1], 'clamp');
}

export function VotingDeckGate({ requested = false }: { requested?: boolean }) {
  const router = useRouter();
  const colors = useThemeColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useNativeTheme();
  const { clubId, userId, isDemo, isHistorical, selectedMonth } = useApp();
  const ranking = useRanking();
  const vote = useVote();
  const ledger = useVoteLedger();
  const privacy = useVotePrivacy();
  const unavailable = privacy.isLoading || privacy.locked;
  const [arrival, setArrival] = useState<Arrival>(() => ({ phase: requested ? 'open' : 'deciding', at: Date.now() }));
  const [stored, setStored] = useState<{ key: string; at: number | null } | null>(null);
  const closedKey = userId && clubId ? quickVotingClosedKey(userId, clubId) : null;
  const closedAt = !closedKey ? null : stored?.key === closedKey ? stored.at : undefined;
  const [deck, setDeck] = useState<DeckState>(initialDeckState);
  const machine = useRef<DeckState>(initialDeckState);
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const [runIds, setRunIds] = useState<readonly string[]>([]);
  const [notice, setNotice] = useState<SnackbarMessage | null>(null);
  const [limitMessage, setLimitMessage] = useState<string>(SERVER_RULE_MESSAGES.vote_limit_reached);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [artWaitOver, setArtWaitOver] = useState(false);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const nudge = useSharedValue(0);
  const clock = useSharedValue(0);

  const cards = useMemo(
    () => (unavailable ? [] : quickDeckCards(ranking.data ?? [], ledger, { reviewed: deck.outgoing ? [deck.outgoing.gameId] : [], held: deckOrderPin(deck), limit: Number.POSITIVE_INFINITY })),
    [deck, ledger, ranking.data, unavailable],
  );
  const ahead = cards.slice(0, ART_AHEAD);
  const coverUris = ahead.map(item => gameCoverUrl(item.game.image_url));
  const ratios = useCoverRatios(coverUris);
  const artFor = (item: RankingItem): CardArt => {
    const ratio = ratios.get(gameCoverUrl(item.game.image_url));
    if (ratio === undefined) return artWaitOver ? FALLBACK_ART : { kind: 'pending' };
    return { kind: 'ready', layout: quickCardLayout(ratio), ratio };
  };
  const arts = new Map(ahead.map(item => [item.game.id, artFor(item)] as const));
  const card = cards[0];
  const topId = card?.game.id ?? null;
  const topArtReady = !card || arts.get(card.game.id)?.kind !== 'pending';
  const dealing = deckDealing(deck);
  const outgoing = deck.outgoing && leaving?.item.game.id === deck.outgoing.gameId ? leaving : null;
  const busy = deckBusy(deck);
  const used = wouldPlayUsed(ranking.data ?? [], ledger);
  const wouldPlayBlocked = deckWouldPlayBlocked(deck, used);
  const answered = runIds.filter(id => voteLedgerExcludes(ledger, id)).length;
  const finished = !card && !outgoing && runIds.length > 0;
  const hasCard = Boolean(card);
  const visible = useAutoModalTurn(
    'voting-deck',
    arrival.phase === 'open' && !deck.away && topArtReady && !isHistorical && ranking.isSuccess && !unavailable && Boolean(card ?? outgoing ?? finished),
  );

  const cardWidth = Math.max(0, Math.min(MAX_CARD_WIDTH, stage.width - spacing.xl * 2, (stage.height - 40) / CARD_RATIO));
  const cardHeight = cardWidth * CARD_RATIO;

  const reasonPrompt = useVoteReasonPrompt<string>({
    onConfirm: (gameId, answer) => dispatch({ type: 'confirmReason', gameId, reason: answer.reason, reasonText: answer.reasonText }),
    onDismiss: () => dispatch({ type: 'dismissReason' }),
  });

  function dispatch(event: DeckEvent) {
    const step = deckStep(machine.current, event, topId, used);
    machine.current = step.state;
    setDeck(step.state);
    if (step.blocked) setNotice({ text: limitMessage });
    if (step.askReason) reasonPrompt.ask(step.askReason);
    if (step.open) router.push({ pathname: '/(app)/jogos/[id]', params: { id: step.open } });
    if (!step.vote) return;
    const { gameId } = step.vote;
    const item = cards.find(entry => entry.game.id === gameId);
    setLeaving(item ? { item, art: artFor(item) } : null);
    setNotice(null);
    setRunIds(ids => (ids.includes(gameId) ? ids : [...ids, gameId]));
    vote.mutate(step.vote, {
      onError: error => {
        const limitReached = dataErrorCode(error) === 'vote_limit_reached';
        if (limitReached) setLimitMessage(error.message);
        dispatchRef.current({ type: 'failed', limit: limitReached ? voteLimitCap(error) ?? Math.max(1, usedRef.current) : null });
        setNotice({ text: error.message });
      },
    });
  }
  const dispatchRef = useRef(dispatch);
  const usedRef = useRef(used);
  useLayoutEffect(() => {
    dispatchRef.current = dispatch;
    usedRef.current = used;
  });

  const onRelease = useCallback((choice: VoteChoice, gameId: string) => {
    const before = machine.current;
    dispatchRef.current({ type: 'choose', gameId, choice });
    return machine.current !== before;
  }, []);
  const onGone = useCallback((gameId: string) => dispatchRef.current({ type: 'gone', gameId }), []);
  const onBlocked = useCallback((gameId: string) => dispatchRef.current({ type: 'choose', gameId, choice: 'would_play' }), []);
  const onOpen = useCallback((gameId: string) => dispatchRef.current({ type: 'open', gameId }), []);
  const closeNotice = useCallback(() => setNotice(null), []);

  useFocusEffect(useCallback(() => {
    dispatchRef.current({ type: 'return' });
  }, []));

  useEffect(() => {
    if (!closedKey) return;
    let current = true;
    nativeStorage.getItem(closedKey)
      .then(raw => { if (current) setStored({ key: closedKey, at: parseQuickVotingClosedAt(raw) }); })
      .catch(() => { if (current) setStored({ key: closedKey, at: null }); });
    return () => { current = false; };
  }, [closedKey]);

  const settled = ranking.isSuccess && !unavailable;
  if (arrival.phase === 'deciding' && settled && closedAt !== undefined) {
    setArrival({ ...arrival, phase: quickVotingOpensOnArrival(cards.length, closedAt, arrival.at) ? 'open' : 'quiet' });
  }
  if (arrival.phase === 'open' && settled && !ranking.isFetching && !card && !outgoing && !finished) setArrival({ ...arrival, phase: 'quiet' });

  function closeDeck() {
    const now = Date.now();
    dispatchRef.current({ type: 'closed' });
    setArrival({ phase: 'quiet', at: now });
    if (!closedKey) return;
    setStored({ key: closedKey, at: now });
    void nativeStorage.setItem(closedKey, String(now)).catch(() => {});
  }

  useEffect(() => {
    if (topArtReady) return;
    const timer = setTimeout(() => setArtWaitOver(true), ART_WAIT_MS);
    return () => clearTimeout(timer);
  }, [topArtReady]);

  const upcomingArt = coverUris.join('\n');
  useEffect(() => {
    if (upcomingArt) void Image.prefetch(upcomingArt.split('\n'), 'memory-disk').catch(() => {});
  }, [upcomingArt]);

  const showing = visible && cardWidth > 0;
  useEffect(() => {
    if (!showing) return;
    dispatchRef.current({ type: 'shown' });
    if (!hasCard) dispatchRef.current({ type: 'dealt' });
  }, [hasCard, showing]);

  const onDealt = useCallback(() => dispatchRef.current({ type: 'dealt' }), []);
  useEffect(() => {
    if (deck.entrance === 'waiting') {
      cancelAnimation(clock);
      clock.set(0);
      return;
    }
    const total = entranceTotal(reduceMotion);
    if (deck.entrance === 'dealt') {
      if (clock.get() < total) {
        cancelAnimation(clock);
        clock.set(total);
      }
      return;
    }
    clock.set(0);
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        clock.set(withTiming(total, { duration: total, easing: Easing.linear }, finished => {
          if (finished) scheduleOnRN(onDealt);
        }));
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [clock, deck.entrance, onDealt, reduceMotion]);

  useEffect(() => {
    void Promise.all(CARD_WARMUP.map(asset => Image.loadAsync(asset))).catch(() => {});
  }, []);

  const topBarStyle = useAnimatedStyle(() => {
    const t = clock.get();
    if (reduceMotion) return { opacity: phase(t, 0, QUICK_DECK_ENTRANCE.reducedDuration), transform: [{ translateY: 0 }] };
    const p = topEasing(phase(t, QUICK_DECK_ENTRANCE.topAt, QUICK_DECK_ENTRANCE.topDuration));
    return { opacity: p, transform: [{ translateY: -8 * (1 - p) }] };
  });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      const now = Date.now();
      setArrival(current => (current.phase === 'quiet' ? { phase: 'deciding', at: now } : current));
      void ranking.refetch();
    });
    return () => subscription.remove();
  }, [ranking.refetch]);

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

  function skipEntrance() {
    cancelAnimation(clock);
    clock.set(entranceTotal(reduceMotion));
    dispatch({ type: 'dealt' });
  }

  const pile = dealing ? cards.slice(0, quickDeckEntranceCards(cards.length)).map(item => ({ item, art: arts.get(item.game.id) ?? FALLBACK_ART })) : [];

  function pressChoice(choice: VoteChoice) {
    if (!topId) return;
    if (choice === 'would_play' && wouldPlayBlocked && !busy && !reduceMotion) {
      nudge.set(withSequence(withTiming(24, NUDGE_TIMING), withSpring(0, RELEASE_SPRING)));
    }
    dispatch({ type: 'choose', gameId: topId, choice });
  }

  const layers: Array<{ item: RankingItem; art: CardArt; depth: number; role: Role }> = [
    ...cards.slice(0, STACK_DEPTH).map((item, depth) => ({ item, art: arts.get(item.game.id) ?? artFor(item), depth, role: (depth === 0 ? 'top' : 'behind') as Role })).reverse(),
    ...(outgoing ? [{ item: outgoing.item, art: outgoing.art, depth: 0, role: 'outgoing' as Role }] : []),
  ];

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={closeDeck}
    >
      <GestureHandlerRootView style={styles.root}>
        <View style={[styles.screen, { paddingTop: insets.top + spacing.xs, paddingBottom: insets.bottom + spacing.lg }]} accessibilityViewIsModal>
          <Animated.View style={[styles.topBar, topBarStyle]}>
            <Pressable
              onPress={closeDeck}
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
          </Animated.View>

          <View style={styles.stage} onLayout={event => setStage({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
            {finished ? (
              <View style={styles.done}>
                <Ionicons name="checkmark-circle" size={56} color={colors.emerald400} />
                <Text style={styles.doneTitle} accessibilityRole="header">{votingProgressLabels.allVotedTitle}</Text>
                <Text style={styles.doneMessage}>{votingProgressLabels.allVotedMessage}</Text>
                <Button label="Fechar" onPress={closeDeck} style={styles.doneButton} />
              </View>
            ) : cardWidth > 0 ? (
              <View style={{ width: cardWidth, height: cardHeight }}>
                <View style={[StyleSheet.absoluteFill, deck.entrance !== 'dealt' && styles.waiting]}>
                {layers.map(layer => (
                  <DeckCard
                    key={layer.item.game.id}
                    item={layer.item}
                    art={layer.art}
                    depth={layer.depth}
                    role={layer.role}
                    held={layer.item.game.id === deck.held}
                    exit={layer.role === 'outgoing' ? deck.outgoing?.choice ?? 'neutral' : 'neutral'}
                    interactive={!busy}
                    allowRight={!wouldPlayBlocked}
                    width={cardWidth}
                    height={cardHeight}
                    reduceMotion={reduceMotion}
                    dragX={dragX}
                    dragY={dragY}
                    nudge={nudge}
                    onRelease={onRelease}
                    onGone={onGone}
                    onBlocked={onBlocked}
                    onOpen={onOpen}
                  />
                ))}
                </View>
                {pile.length ? <DeckEntrance cards={pile} width={cardWidth} height={cardHeight} clock={clock} reduced={reduceMotion} /> : null}
              </View>
            ) : null}
          </View>

          {!finished ? (
            <View style={styles.actions}>
              {voteChoiceOptions.map((option, index) => (
                <ActionButton
                  key={option.value}
                  index={index}
                  clock={clock}
                  reduceMotion={reduceMotion}
                  choice={option.value}
                  disabled={!card}
                  blocked={option.value === 'would_play' && wouldPlayBlocked}
                  dragX={dragX}
                  dragY={dragY}
                  onPress={() => pressChoice(option.value)}
                />
              ))}
            </View>
          ) : null}
        </View>
        {dealing ? (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={skipEntrance}
            accessibilityRole="button"
            accessibilityLabel="Pular abertura do baralho"
            testID="voting-deck-skip"
          />
        ) : null}
        {notice ? <Snackbar message={notice} onClose={closeNotice} bottom={insets.bottom + spacing.lg + ACTIONS_HEIGHT} /> : null}
        {reasonPrompt.sheet}
      </GestureHandlerRootView>
    </Modal>
  );
}

function ActionButton({ choice, index, clock, reduceMotion, disabled, blocked, dragX, dragY, onPress }: {
  choice: VoteChoice;
  index: number;
  clock: SharedValue<number>;
  reduceMotion: boolean;
  disabled: boolean;
  blocked: boolean;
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
  const glowStyle = useAnimatedStyle(() => ({ opacity: blocked ? 0 : leanFor(choice, dragX.get(), dragY.get()) }));
  const enterStyle = useAnimatedStyle(() => {
    const t = clock.get();
    if (reduceMotion) return { opacity: phase(t, 0, QUICK_DECK_ENTRANCE.reducedDuration), transform: [{ translateY: 0 }] };
    const p = buttonEasing(phase(t, QUICK_DECK_ENTRANCE.buttonsAt + index * QUICK_DECK_ENTRANCE.buttonsStagger, QUICK_DECK_ENTRANCE.buttonsDuration));
    return { opacity: p, transform: [{ translateY: 16 * (1 - p) }] };
  });
  return (
    <Animated.View style={[styles.actionColumn, enterStyle]}>
      <View style={styles.actionSlot}>
        <Pressable
          disabled={disabled}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={option.accessibilityName}
          accessibilityState={{ disabled: disabled || blocked }}
          style={[styles.action, { width: size, height: size }, (disabled || blocked) && styles.actionDisabled]}
        >
          {({ pressed }) => (
            <>
              <Ionicons name={option.icon} size={big ? 32 : 26} color={colors.zinc300} />
              <Animated.View
                pointerEvents="none"
                style={[styles.actionGlow, { borderColor: accent, backgroundColor: `${accent}2e` }, pressed && !disabled && !blocked ? styles.on : glowStyle]}
              >
                <Ionicons name={option.selectedIcon} size={big ? 32 : 26} color={accent} />
              </Animated.View>
            </>
          )}
        </Pressable>
      </View>
      <Text style={[styles.actionLabel, blocked && styles.actionDisabled]}>{voteChoiceLabels[choice]}</Text>
    </Animated.View>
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

function DeckCard({ item, art, depth, role, held, exit, interactive, allowRight, width, height, reduceMotion, dragX, dragY, nudge, onRelease, onGone, onBlocked, onOpen }: {
  item: RankingItem;
  art: CardArt;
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
  nudge: SharedValue<number>;
  onRelease: (choice: VoteChoice, gameId: string) => boolean;
  onGone: (gameId: string) => void;
  onBlocked: (gameId: string) => void;
  onOpen: (gameId: string) => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const fade = useSharedValue(reduceMotion || depth === 0 ? 1 : 0);
  const launched = useSharedValue(false);
  const heading = useSharedValue(0);
  const level = useSharedValue(depth);
  const gameId = item.game.id;
  const isTop = role === 'top';

  useEffect(() => {
    level.set(reduceMotion ? depth : withSpring(depth, STACK_SPRING));
  }, [depth, level, reduceMotion]);

  useEffect(() => {
    if (role === 'outgoing') return;
    const target = role === 'top' && held ? -width * HELD_RATIO : 0;
    if (fade.get() !== 1) fade.set(reduceMotion ? 1 : withTiming(1, FADE_TIMING));
    if (x.get() !== target && heading.get() !== target) x.set(reduceMotion ? target : withSpring(target, RELEASE_SPRING));
    heading.set(target);
    if (y.get() !== 0) y.set(reduceMotion ? 0 : withSpring(0, RELEASE_SPRING));
  }, [fade, heading, held, reduceMotion, role, width, x, y]);

  useEffect(() => {
    if (role !== 'outgoing' || launched.get()) return;
    const done = () => {
      'worklet';
      scheduleOnRN(onGone, gameId);
    };
    if (reduceMotion) {
      fade.set(withTiming(0, FADE_TIMING, done));
      return;
    }
    if (exit === 'neutral') {
      x.set(withTiming(x.get() * 1.3, EXIT_TIMING));
      fade.set(withTiming(0, EXIT_TIMING));
      y.set(withTiming(height * 1.2, EXIT_TIMING, done));
      return;
    }
    const target = (exit === 'would_play' ? 1 : -1) * width * 1.9;
    const travel = Math.abs(target - x.get());
    y.set(withTiming(y.get() + travel * 0.22, EXIT_TIMING));
    x.set(withTiming(target, EXIT_TIMING, done));
  }, [exit, fade, gameId, height, launched, onGone, reduceMotion, role, width, x, y]);

  const release = useCallback((choice: VoteChoice) => {
    if (onRelease(choice, gameId)) return;
    launched.set(false);
    heading.set(0);
    fade.set(reduceMotion ? 1 : withTiming(1, FADE_TIMING));
    x.set(reduceMotion ? 0 : withSpring(0, RELEASE_SPRING));
    y.set(reduceMotion ? 0 : withSpring(0, RELEASE_SPRING));
  }, [fade, gameId, heading, launched, onRelease, reduceMotion, x, y]);

  useAnimatedReaction(
    () => (isTop ? (launched.get() ? [0, 0] : [x.get(), y.get()]) : null),
    value => {
      if (!value) return;
      dragX.set(value[0]);
      dragY.set(value[1]);
    },
    [isTop],
  );

  const gesture = useMemo(() => {
    const settle = () => {
      'worklet';
      heading.set(0);
      x.set(reduceMotion ? 0 : withSpring(0, RELEASE_SPRING));
      y.set(reduceMotion ? 0 : withSpring(0, RELEASE_SPRING));
    };
    const pan = Gesture.Pan()
      .enabled(isTop && interactive)
      .minDistance(8)
      .onStart(() => {
        'worklet';
        startX.set(x.get());
        startY.set(y.get());
      })
      .onUpdate(event => {
        'worklet';
        x.set(startX.get() + event.translationX);
        y.set(startY.get() + event.translationY);
      })
      .onEnd(event => {
        'worklet';
        const choice = releaseChoice(x.get(), y.get(), event.velocityX, event.velocityY);
        if (choice === null || (choice === 'would_play' && !allowRight)) {
          settle();
          if (choice === 'would_play') scheduleOnRN(onBlocked, gameId);
          return;
        }
        scheduleOnRN(release, choice);
        if (choice === 'would_not_play') {
          if (reduceMotion) return;
          heading.set(-width * HELD_RATIO);
          x.set(withSpring(-width * HELD_RATIO, RELEASE_SPRING));
          y.set(withSpring(0, RELEASE_SPRING));
          return;
        }
        const done = () => {
          'worklet';
          scheduleOnRN(onGone, gameId);
        };
        launched.set(true);
        if (reduceMotion) {
          fade.set(withTiming(0, FADE_TIMING, done));
          return;
        }
        if (choice === 'neutral') {
          fade.set(withTiming(0, EXIT_TIMING));
          y.set(withTiming(height * 1.2, EXIT_TIMING, done));
          return;
        }
        const target = width * 1.9;
        y.set(withTiming(y.get() + Math.abs(target - x.get()) * 0.22, EXIT_TIMING));
        x.set(withTiming(target, EXIT_TIMING, done));
      })
      .onFinalize((_event, success) => {
        'worklet';
        if (!success) settle();
      });
    const tap = Gesture.Tap()
      .enabled(isTop && interactive)
      .maxDistance(10)
      .onEnd((_event, success) => {
        'worklet';
        if (success) scheduleOnRN(onOpen, gameId);
      });
    return Gesture.Race(pan, tap);
  }, [allowRight, fade, gameId, heading, height, interactive, isTop, launched, onBlocked, onGone, onOpen, release, reduceMotion, startX, startY, width, x, y]);

  const front = role !== 'behind';
  const nx = useDerivedValue(() => (front && !reduceMotion ? cardTilt(x.get(), y.get(), width, height).nx : 0));
  const ny = useDerivedValue(() => (front && !reduceMotion ? cardTilt(x.get(), y.get(), width, height).ny : 0));
  const tilt = useMemo(() => (front ? { nx, ny } : null), [front, nx, ny]);
  const cardStyle = useAnimatedStyle(() => {
    const stack = level.get();
    const rest = interpolate(stack, [0, 1, 2], STACK_TILT, 'clamp');
    const tx = x.get() + (isTop ? nudge.get() : 0);
    return {
      opacity: fade.get(),
      transform: [
        { perspective: CARD_PERSPECTIVE },
        { translateX: tx },
        { translateY: y.get() + stack * STACK_DROP },
        { rotate: `${(tx / Math.max(width, 1)) * MAX_TILT_DEG + rest}deg` },
        { rotateX: `${-ny.get() * MAX_TILT_X}deg` },
        { rotateY: `${nx.get() * MAX_TILT_Y}deg` },
        { scale: 1 - stack * STACK_SHRINK },
      ],
    };
  });
  const dimStyle = useAnimatedStyle(() => ({ opacity: interpolate(level.get(), [0, 2], [0, stackDim(2)], 'clamp') }));
  const yesStyle = useAnimatedStyle(() => ({ opacity: allowRight ? leanFor('would_play', x.get(), y.get()) : 0 }));
  const noStyle = useAnimatedStyle(() => ({ opacity: leanFor('would_not_play', x.get(), y.get()) }));
  const neutralStyle = useAnimatedStyle(() => ({ opacity: leanFor('neutral', x.get(), y.get()) }));

  const radius = cardRadius(width);
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[styles.card, cardStyle]}
        pointerEvents={isTop ? 'auto' : 'none'}
        accessible={isTop}
        accessibilityElementsHidden={!isTop}
        importantForAccessibility={isTop ? 'yes' : 'no-hide-descendants'}
        accessibilityRole={isTop ? 'button' : undefined}
        accessibilityLabel={isTop ? cardAccessibilityLabel(item) : undefined}
        accessibilityHint={isTop ? 'Toque para abrir a página do jogo.' : undefined}
        accessibilityActions={isTop ? [{ name: 'activate' }] : undefined}
        onAccessibilityAction={event => {
          if (isTop && interactive && event.nativeEvent.actionName === 'activate') onOpen(gameId);
        }}
        testID={isTop ? 'voting-deck-card' : undefined}
      >
        <QuickVoteCardFace item={item} layout={art.kind === 'ready' ? art.layout : 'full'} ratio={art.kind === 'ready' ? art.ratio : 0} width={width} tilt={tilt} foil={front} />
        <Animated.View pointerEvents="none" style={[styles.dim, { borderRadius: radius }, dimStyle]} />
        {front ? (
          <>
            <Stamp label={voteChoiceLabels.would_play.toUpperCase()} color={colors.emerald400} tilt="-14deg" style={[styles.stampLeft, yesStyle]} />
            <Stamp label={voteChoiceLabels.would_not_play.toUpperCase()} color={colors.red400} tilt="14deg" style={[styles.stampRight, noStyle]} />
            <Stamp label={voteChoiceLabels.neutral.toUpperCase()} color={colors.white} tilt="-6deg" style={[styles.stampTop, neutralStyle]} />
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

const useStyles = themedStyles(colors => ({
  root: { flex: 1 },
  screen: { flex: 1, backgroundColor: 'rgba(6,6,10,0.97)', paddingHorizontal: spacing.lg },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.full, backgroundColor: 'rgba(255,255,255,0.08)' },
  topTitle: { ...typography.small, flex: 1, textAlign: 'center', color: colors.zinc300, fontWeight: '700' },
  progress: { ...typography.small, minWidth: 44, textAlign: 'right', color: colors.zinc300, fontWeight: '700', fontVariant: ['tabular-nums'] },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  card: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, transformOrigin: '50% 90%' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: colors.black },
  waiting: { opacity: 0 },
  stamp: { position: 'absolute', paddingHorizontal: spacing.md, paddingVertical: 4, borderWidth: 3, borderRadius: radii.sm, backgroundColor: 'rgba(0,0,0,0.45)' },
  stampLabel: { fontSize: 28, fontWeight: '900', letterSpacing: 2 },
  stampLeft: { top: 56, left: 22 },
  stampRight: { top: 56, right: 22 },
  stampTop: { top: 56, alignSelf: 'center' },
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
