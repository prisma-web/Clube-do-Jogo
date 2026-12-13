import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  makeMutable,
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type FrameInfo,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { keys, useClientSession, useRanking, useVoteActions, useVoteLedger, useVoteLimit, useVotePrivacy } from '@clube-do-jogo/client';
import { voteLimitCap } from '@clube-do-jogo/data';
import {
  answerInRound,
  claimQuickDeckOpened,
  clubErrorMessage,
  initialQuickDeckState,
  QUICK_DECK_DIM,
  QUICK_DECK_ENTRANCE,
  QUICK_DECK_HOLD_X,
  QUICK_DECK_PRELOAD,
  QUICK_DECK_STACK,
  QUICK_DECK_STACK_DEPTH,
  QUICK_DECK_TILT,
  quickCardSeed,
  quickDeckCardRotation,
  quickDeckCards,
  quickDeckDirection,
  quickDeckEntranceCards,
  quickDeckFlightTarget,
  quickDeckIdle,
  quickDeckRoundKey,
  quickDeckStateBlocked,
  quickDeckStep,
  quickVoteLean,
  quickVotingLimitMessage,
  quickDeckPosition,
  ballotProgress,
  quickVotingRound,
  roundForKey,
  recordQuickVotingClosed,
  releaseChoice,
  undoInRound,
  voteChoiceLabels,
  votesLocked,
  votingProgressLabels,
  wouldPlayUsed,
  type QuickDeckEvent,
  type QuickDeckState,
  type QuickVotingRound,
  type RankingItem,
  type VoteChoice,
  type VoteReason,
} from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { useReduceMotion } from '@/lib/motion';
import { go, goBack } from '@/lib/nav';
import { useColor } from '@/theme';
import { haptic, Icon, Press, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { toast } from '@/ui/overlayStore';
import { useClubCycle } from '../../club/use-club-cycle';
import { cardArt, localQuickVotingStore, preloadDeckChrome, sessionQuickVotingStore, useCoverVersion } from '../quick-voting';
import { alpha, mix, useTones, VOTE_CHOICE_OPTIONS, type Tone } from '../tone';
import { VoteReasonSheet } from '../VoteReasonSheet';
import { spriteKey } from './capture';
import { CardBase, CardOver, cardAccessibilityLabel } from './CardFace';
import { CardStudio, useBackImage, useSprites } from './CardStudio';
import { DeckCanvas, type CardMotion, type PileCard, type SceneCard } from './DeckCanvas';
import { advanceDealClock, cardTilt, entranceTotal, phase, STACK_PERSPECTIVE } from './entrance';
import { CARD_RATIO, cardRadius, deckCardWidth } from './geometry';
import { bounded, FEW_MAX } from '@/ui/bounded';

const SETTLE = { duration: 360, dampingRatio: 0.8 } as const;
const FLIGHT = { duration: 420, easing: Easing.bezier(0.3, 0.1, 0.7, 1) } as const;
const FADE = { duration: 200 } as const;
const SHAKE = { duration: 80, easing: Easing.out(Easing.quad) } as const;
const buttonEasing = Easing.bezierFn(0.2, 0.8, 0.2, 1);
const topEasing = Easing.bezierFn(0, 0, 0.58, 1);

type Role = 'top' | 'behind' | 'flying';
interface Flight {
  item: RankingItem;
  choice: VoteChoice;
}

function Stamp({ label, tone, x, y, choice, enabled, place }: { label: string; tone: Tone; x: SharedValue<number>; y: SharedValue<number>; choice: VoteChoice; enabled: boolean; place: object }) {
  const tones = useTones();
  const bg = useColor('bg');
  const ink = tones[tone].text;
  const style = useAnimatedStyle(() => ({ opacity: enabled ? quickVoteLean(choice, x.get(), y.get()) : 0 }));
  return (
    <Animated.View pointerEvents="none" style={[styles.stamp, { borderColor: ink, backgroundColor: alpha(bg, 0.55) }, place, style]}>
      <Text display maxFontSizeMultiplier={1} className="text-title2" style={{ color: ink, fontWeight: '900', letterSpacing: 1.2 }}>
        {label.toUpperCase()}
      </Text>
    </Animated.View>
  );
}

function createMotion(depth: number): CardMotion {
  const last = QUICK_DECK_STACK[QUICK_DECK_STACK.length - 1];
  const place = QUICK_DECK_STACK[Math.min(Math.max(depth, 0), QUICK_DECK_STACK.length - 1)];
  const behind = depth > 0;
  return {
    x: makeMutable(0),
    y: makeMutable(0),
    fade: makeMutable(1),
    px: makeMutable<number>(behind ? last.x : place.x),
    py: makeMutable<number>(behind ? last.y : place.y),
    pr: makeMutable<number>(behind ? last.rotate : place.rotate),
    ps: makeMutable(behind ? 0.84 : place.scale),
    po: makeMutable(behind ? 0 : 1),
    dim: makeMutable<number>(QUICK_DECK_DIM[Math.min(Math.max(depth, 0), QUICK_DECK_DIM.length - 1)]),
  };
}

const QUICK_DECK_VEIL = 0.84;

function FallbackFace({ item, width, dim, shade }: { item: RankingItem; width: number; dim: SharedValue<number>; shade: string }) {
  useCoverVersion();
  const art = cardArt(item);
  const drawn = useCallback(() => undefined, []);
  const shaded = useAnimatedStyle(() => ({ opacity: dim.get() }));
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <CardBase item={item} cover={art.cover} layout={art.layout} width={width} onDrawn={drawn} />
      <View style={StyleSheet.absoluteFill}>
        <CardOver item={item} cover={art.cover} layout={art.layout} ratio={art.ratio} width={width} onDrawn={drawn} />
      </View>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: shade, borderRadius: cardRadius(width) }, shaded]} />
    </View>
  );
}

function DeckCard({ item, motion, depth, role, flight, held, shake, interactive, reduced, viewport, leanX, leanY, onRelease, onTap, onGone, face, width, shade }: {
  item: RankingItem;
  face: boolean;
  width: number;
  shade: string;
  motion: CardMotion;
  depth: number;
  role: Role;
  flight: VoteChoice | null;
  held: boolean;
  shake: number;
  interactive: boolean;
  reduced: boolean;
  viewport: { width: number; height: number };
  leanX: SharedValue<number>;
  leanY: SharedValue<number>;
  onRelease: (gameId: string, choice: VoteChoice | null) => void;
  onTap: (gameId: string) => void;
  onGone: (gameId: string) => void;
}) {
  const gameId = item.game.id;
  const isTop = role === 'top';
  const place = QUICK_DECK_STACK[Math.min(Math.max(depth, 0), QUICK_DECK_STACK.length - 1)];
  const { x, y, fade, px, py, pr, ps, po, dim } = motion;
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  useEffect(() => {
    if (role === 'flying') return;
    const move = (to: number) => (reduced ? to : withSpring(to, SETTLE));
    px.set(move(place.x));
    py.set(move(place.y));
    pr.set(move(place.rotate));
    ps.set(move(place.scale));
    po.set(move(1));
    fade.set(1);
    dim.set(withTiming(QUICK_DECK_DIM[Math.min(depth, QUICK_DECK_DIM.length - 1)], FADE));
  }, [depth, dim, fade, place, po, pr, ps, px, py, reduced, role]);

  useEffect(() => {
    if (role !== 'top') return;
    const move = (to: number) => (reduced ? to : withSpring(to, SETTLE));
    x.set(move(held ? QUICK_DECK_HOLD_X : 0));
    y.set(move(0));
  }, [held, reduced, role, x, y]);

  useEffect(() => {
    if (!shake || role !== 'top') return;
    if (reduced) {
      x.set(0);
      return;
    }
    x.set(withSequence(withTiming(14, SHAKE), withTiming(-10, SHAKE), withTiming(6, SHAKE), withTiming(0, { ...SHAKE, duration: 160 })));
  }, [reduced, role, shake, x]);

  useEffect(() => {
    if (role !== 'flying' || !flight) return;
    const done = (finished?: boolean) => {
      'worklet';
      if (finished !== false) scheduleOnRN(onGone, gameId);
    };
    if (reduced) {
      fade.set(withTiming(0, { duration: 180 }, done));
      return;
    }
    const target = quickDeckFlightTarget(quickDeckDirection(flight), { x: x.get(), y: y.get() }, viewport);
    if (quickDeckDirection(flight) === 'down') {
      x.set(withTiming(target.x, FLIGHT));
      y.set(withTiming(target.y, FLIGHT, done));
      return;
    }
    y.set(withTiming(target.y, FLIGHT));
    x.set(withTiming(target.x, FLIGHT, done));
  }, [fade, flight, gameId, onGone, reduced, role, viewport, x, y]);

  useAnimatedReaction(
    () => (isTop ? [x.get(), y.get()] : null),
    (value) => {
      if (!value) return;
      leanX.set(value[0]);
      leanY.set(value[1]);
    },
    [isTop],
  );

  const pan = usePanGesture({
    enabled: isTop && interactive,
    minDistance: 6,
    onActivate: () => {
      cancelAnimation(x);
      cancelAnimation(y);
      startX.set(x.get());
      startY.set(y.get());
    },
    onUpdate: (event) => {
      x.set(startX.get() + event.translationX);
      y.set(startY.get() + event.translationY);
    },
    onDeactivate: (event) => {
      const choice = releaseChoice(x.get(), y.get(), event.velocityX, event.velocityY);
      if (choice === null) {
        x.set(reduced ? 0 : withSpring(0, SETTLE));
        y.set(reduced ? 0 : withSpring(0, SETTLE));
      }
      scheduleOnRN(onRelease, gameId, choice);
    },
  });
  const tap = useTapGesture({
    enabled: isTop && interactive,
    maxDistance: 10,
    onActivate: () => scheduleOnRN(onTap, gameId),
  });
  const gesture = useCompetingGestures(pan, tap);

  const lively = role !== 'behind';
  const placeStyle = useAnimatedStyle(() => ({
    opacity: po.get(),
    transform: [{ translateX: px.get() }, { translateY: py.get() }, { rotate: `${pr.get()}deg` }, { scale: ps.get() }],
  }));
  const moveStyle = useAnimatedStyle(() => {
    const tilt = cardTilt(x.get(), y.get(), lively, reduced);
    return {
      opacity: fade.get(),
      transform: [
        { translateX: x.get() },
        { translateY: y.get() },
        { rotate: `${quickDeckCardRotation(x.get())}deg` },
        { perspective: STACK_PERSPECTIVE },
        { rotateX: `${reduced ? 0 : -tilt.ny * QUICK_DECK_TILT.y}deg` },
        { rotateY: `${reduced ? 0 : tilt.nx * QUICK_DECK_TILT.x}deg` },
      ],
    };
  });

  return (
    <Animated.View pointerEvents={role === 'flying' ? 'none' : 'box-none'} style={[StyleSheet.absoluteFill, styles.origin, { zIndex: role === 'flying' ? 10 : QUICK_DECK_STACK_DEPTH - depth }, placeStyle]}>
      <GestureDetector gesture={gesture}>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.origin, moveStyle]}
          accessible={isTop}
          accessibilityRole={isTop ? 'button' : undefined}
          accessibilityLabel={isTop ? cardAccessibilityLabel(item) : undefined}
          accessibilityHint={isTop ? 'Toque para abrir a página do jogo.' : undefined}
          importantForAccessibility={isTop ? 'yes' : 'no-hide-descendants'}
          accessibilityElementsHidden={!isTop}
        >
          {face ? <FallbackFace item={item} width={width} dim={dim} shade={shade} /> : null}
          {lively ? (
            <>
              <Stamp label={voteChoiceLabels.would_play} tone="positive" choice="would_play" x={x} y={y} enabled place={styles.stampYes} />
              <Stamp label={voteChoiceLabels.would_not_play} tone="negative" choice="would_not_play" x={x} y={y} enabled place={styles.stampNo} />
              <Stamp label={voteChoiceLabels.neutral} tone="neutral" choice="neutral" x={x} y={y} enabled place={styles.stampMid} />
            </>
          ) : null}
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

function ChoiceDisc({ option, index, blocked, clock, dealing, reduced, leanX, leanY, onPress }: {
  option: (typeof VOTE_CHOICE_OPTIONS)[number];
  index: number;
  blocked: boolean;
  clock: SharedValue<number>;
  dealing: boolean;
  reduced: boolean;
  leanX: SharedValue<number>;
  leanY: SharedValue<number>;
  onPress: () => void;
}) {
  const tones = useTones();
  const [card, label, separator] = [useColor('surface-card'), useColor('label'), useColor('separator')];
  const paint = tones[option.tone];
  const lit = useSharedValue(0);
  const enter = useAnimatedStyle(() => {
    if (!dealing) return { opacity: 1, transform: [{ translateY: 0 }] };
    const t = clock.get();
    if (reduced) return { opacity: phase(t, 0, QUICK_DECK_ENTRANCE.reducedDuration), transform: [{ translateY: 0 }] };
    const p = buttonEasing(phase(t, QUICK_DECK_ENTRANCE.buttonsAt + index * QUICK_DECK_ENTRANCE.buttonsStagger, QUICK_DECK_ENTRANCE.buttonsDuration));
    return { opacity: p, transform: [{ translateY: 16 * (1 - p) }] };
  });
  const lean = useDerivedValue(() => (blocked ? 0 : Math.max(lit.get(), quickVoteLean(option.value, leanX.get(), leanY.get()))));
  const glow = useAnimatedStyle(() => ({ opacity: lean.get() }));
  return (
    <Animated.View style={[styles.choice, blocked ? styles.blocked : null, enter]}>
      <Press
        feedback="scale"
        label={option.label}
        accessibilityState={{ disabled: blocked }}
        onPress={onPress}
        onPressIn={() => lit.set(withTiming(1, { duration: 120 }))}
        onPressOut={() => lit.set(withTiming(0, { duration: 160 }))}
        className="items-center gap-1.5"
      >
        <View style={[styles.disc, { backgroundColor: card, boxShadow: `0 10px 24px -10px rgba(0,0,0,0.45), inset 0 0 0 1px ${separator}` }]}>
          <Icon name={option.icon} size={28} strokeWidth={1.75} color={label} />
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.discGlow, { backgroundColor: mix(paint.tone, card, 0.2), boxShadow: `inset 0 0 0 1px ${alpha(paint.tone, 0.6)}` }, glow]}>
            <Icon name={option.icon} size={28} strokeWidth={1.75} color={paint.text} />
          </Animated.View>
        </View>
        <Text className="text-footnote text-label-2">{option.label}</Text>
      </Press>
    </Animated.View>
  );
}

export function QuickVotingDeck() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const { userId, profile, clubId, isDemo } = useApp();
  const insets = useSafeAreaInsets();
  const viewport = useWindowDimensions();
  const [reducePref] = useReduceMotion();
  const reduced = useReducedMotion() || reducePref;
  const bg = useColor('bg');
  const { month } = useClubCycle();
  const voteLimit = useVoteLimit().data ?? null;
  const privacy = useVotePrivacy().data;
  const locked = privacy ? votesLocked(privacy) : false;
  const hidden = privacy?.state === 'hidden';
  const rankingQuery = useRanking(month, false);
  const ranking = useMemo(() => rankingQuery.data ?? [], [rankingQuery.data]);
  const me = { ...(profile ?? { id: userId ?? '', name: 'Você', avatar_url: null }), reason: null, reasonText: null };
  const actions = useVoteActions({ month, hidden, me });
  const ledger = useVoteLedger(actions.ballot);
  const roundKey = quickDeckRoundKey(clubId, actions.voteMonth);

  const machine = useRef<QuickDeckState>(initialQuickDeckState);
  const closed = useRef(false);
  const [deck, setDeck] = useState<QuickDeckState>(initialQuickDeckState);
  const [storedRound, setRound] = useState<QuickVotingRound>(() => quickVotingRound(roundKey));
  const round = roundForKey(storedRound, roundKey);
  const [flights, setFlights] = useState<readonly Flight[]>([]);
  const [returning, setReturning] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [opening, setOpening] = useState<readonly string[] | null>(null);
  const [motions] = useState(() => new Map<string, CardMotion>());
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null);
  const [stageBox, setStageBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const leanX = useSharedValue(0);
  const leanY = useSharedValue(0);
  const clock = useSharedValue(0);

  const cards = useMemo(
    () => quickDeckCards(ranking, ledger, { reviewed: round.reviewed, held: deck.held ?? returning ?? deck.resume }),
    [deck.held, deck.resume, ledger, ranking, returning, round.reviewed],
  );
  const live = cards.filter((item) => !flights.some((entry) => entry.item.game.id === item.game.id));
  const top = live[0] ?? null;
  const used = wouldPlayUsed(ranking, ledger);
  const context = { roundKey, topId: top?.game.id ?? null, wouldPlayUsed: used, voteLimit };
  const wouldPlayBlocked = quickDeckStateBlocked(deck, context);
  const finished = !top && flights.length === 0 && round.reviewed.size > 0;
  const { position, total } = quickDeckPosition(ballotProgress(ranking, ledger));

  function dispatch(event: QuickDeckEvent) {
    const step = quickDeckStep(machine.current, event, context);
    machine.current = step.state;
    setDeck(step.state);
    return step;
  }

  function commit(item: RankingItem, choice: VoteChoice, reason: VoteReason | null = null, reasonText: string | null = null) {
    const gameId = item.game.id;
    const usedBefore = used;
    haptic.light();
    setFlights((current) => [...current, { item, choice }]);
    setRound((current) => answerInRound(roundForKey(current, roundKey), gameId));
    setReturning((current) => (current === gameId ? null : current));
    void actions.quickVote(item, choice, reason, reasonText).then((result) => {
      if (result.saved) {
        if (closed.current) void actions.refresh();
        return;
      }
      setRound((current) => undoInRound(roundForKey(current, roundKey), gameId));
      setReturning(gameId);
      toast({ message: clubErrorMessage(result.error), tone: 'error' });
      if (!result.limitReached) return;
      dispatch({ type: 'limitReached', roundKey, cap: voteLimitCap(result.error), usedBefore });
      void actions.refresh();
    });
  }

  function choose(gameId: string, choice: VoteChoice, fromDrag: boolean) {
    const item = live.find((entry) => entry.game.id === gameId);
    const step = dispatch({ type: 'choose', gameId, choice });
    if (step.blocked) {
      haptic.warn();
      if (voteLimit !== null) toast({ message: quickVotingLimitMessage(voteLimit) });
      if (!fromDrag) setShake((n) => n + 1);
      return;
    }
    if (step.askReason) {
      haptic.tick();
      return;
    }
    if (step.vote && item) commit(item, step.vote.choice);
  }

  const chooseRef = useRef(choose);
  const dispatchRef = useRef(dispatch);
  useEffect(() => {
    chooseRef.current = choose;
    dispatchRef.current = dispatch;
  });

  const onRelease = useCallback((gameId: string, choice: VoteChoice | null) => {
    if (choice) chooseRef.current(gameId, choice, true);
  }, []);
  const onTap = useCallback((gameId: string) => {
    const step = dispatchRef.current({ type: 'open', gameId });
    if (step.open) go(`/jogos/${step.open}`);
  }, []);
  const onGone = useCallback((gameId: string) => {
    setFlights((current) => current.filter((entry) => entry.item.game.id !== gameId));
    dispatchRef.current({ type: 'gone', gameId });
  }, []);

  useFocusEffect(
    useCallback(() => {
      dispatchRef.current({ type: 'return' });
    }, []),
  );

  const showing = !!top && !locked;
  useEffect(() => {
    if (!showing || machine.current.entrance !== 'waiting') return;
    const ids = live.slice(0, Math.max(1, quickDeckEntranceCards(live.length))).map((item) => item.game.id);
    void preloadDeckChrome();
    setOpening(ids);
    dispatchRef.current({ type: 'shown' });
  }, [live, showing]);

  const dealing = deck.entrance === 'dealing';
  const totalMs = entranceTotal(reduced);
  const endOpening = useCallback(() => {
    setOpening(null);
    dispatchRef.current({ type: 'dealt' });
  }, []);
  const playing = useSharedValue(false);
  const advance = useCallback(
    (frame: FrameInfo) => {
      'worklet';
      if (!playing.get()) return;
      const next = advanceDealClock(clock.get(), frame.timeSincePreviousFrame, totalMs);
      clock.set(next);
      if (next < totalMs) return;
      playing.set(false);
      scheduleOnRN(endOpening);
    },
    [clock, endOpening, playing, totalMs],
  );
  const driver = useFrameCallback(advance, false);
  useEffect(() => {
    if (!dealing) return;
    clock.set(0);
    playing.set(true);
    driver.setActive(true);
    return () => {
      playing.set(false);
      driver.setActive(false);
    };
  }, [clock, dealing, driver, playing]);

  function skipOpening() {
    playing.set(false);
    clock.set(totalMs);
    endOpening();
  }

  useEffect(() => {
    if (!showing || !clubId || isDemo) return;
    if (claimQuickDeckOpened(sessionQuickVotingStore, clubId, actions.voteMonth)) session.dataClient.sendQuickVotingPresence('opened', actions.voteMonth);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') session.dataClient.sendQuickVotingPresence('closed', actions.voteMonth);
    });
    return () => subscription.remove();
  }, [actions.voteMonth, clubId, isDemo, session.dataClient, showing]);

  const close = () => {
    if (closed.current) return;
    closed.current = true;
    if (userId && clubId) recordQuickVotingClosed(localQuickVotingStore, userId, clubId, Date.now());
    void queryClient.invalidateQueries({ queryKey: keys.ranking(session, month, false) });
  };
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => () => closeRef.current(), []);

  const empty = rankingQuery.isSuccess && !top && flights.length === 0 && round.reviewed.size === 0;
  useEffect(() => {
    if (empty || locked) goBack('/clube?aba=votacao');
  }, [empty, locked]);

  const width = deckCardWidth(viewport);
  const height = width * CARD_RATIO;
  const stack = top ? live.slice(0, QUICK_DECK_STACK_DEPTH) : [];
  const layers: { item: RankingItem; depth: number; role: Role; flight: VoteChoice | null }[] = [
    ...stack.map((item, depth) => ({ item, depth, role: (depth === 0 ? 'top' : 'behind') as Role, flight: null })).reverse(),
    ...flights.map((entry) => ({ item: entry.item, depth: -1, role: 'flying' as Role, flight: entry.choice })),
  ];
  const known = useSprites();
  const back = useBackImage(width);
  const spriteOf = (item: RankingItem) => known.get(spriteKey(item.game.id, width)) ?? null;
  const motionOf = (item: RankingItem, depth: number) => {
    let motion = motions.get(item.game.id);
    if (!motion) {
      motion = createMotion(depth);
      motions.set(item.game.id, motion);
    }
    return motion;
  };
  const scene: SceneCard[] = layers.map((layer) => ({ sprite: spriteOf(layer.item), motion: motionOf(layer.item, layer.depth), lively: layer.role !== 'behind' }));
  const layerIds = layers.map((layer) => layer.item.game.id).join('\n');
  useEffect(() => {
    const keep = new Set(layerIds.split('\n'));
    for (const id of [...motions.keys()]) if (!keep.has(id)) motions.delete(id);
  }, [layerIds, motions]);
  const pile: PileCard[] = opening
    ? opening.flatMap((id) => {
        const item = live.find((entry) => entry.game.id === id);
        return item ? [{ sprite: spriteOf(item), seed: quickCardSeed(id) }] : [];
      })
    : [];
  const origin = stageBox ? { x: stageBox.x + (stageBox.width - width) / 2, y: stageBox.y + (stageBox.height - height) / 2 } : null;
  const idle = quickDeckIdle(deck);
  const headerStyle = useAnimatedStyle(() => {
    if (!dealing) return { opacity: 1, transform: [{ translateY: 0 }] };
    const t = clock.get();
    if (reduced) return { opacity: phase(t, 0, QUICK_DECK_ENTRANCE.reducedDuration), transform: [{ translateY: 0 }] };
    const p = topEasing(phase(t, QUICK_DECK_ENTRANCE.topAt, QUICK_DECK_ENTRANCE.topDuration));
    return { opacity: p, transform: [{ translateY: -8 * (1 - p) }] };
  });

  return (
    <View
      style={[styles.screen, { backgroundColor: alpha(bg, QUICK_DECK_VEIL), paddingTop: insets.top, paddingBottom: insets.bottom }]}
      onLayout={(event) => {
        const next = event.nativeEvent.layout;
        setFrame((current) => (current && current.width === next.width && current.height === next.height ? current : { width: next.width, height: next.height }));
      }}
    >
      <Animated.View style={[styles.header, headerStyle]}>
        <IconButton
          icon="x"
          label="Fechar"
          variant="glass"
          onPress={() => {
            close();
            goBack('/clube?aba=votacao');
          }}
        />
        <Text accessibilityRole="header" numberOfLines={1} className="flex-1 text-center text-headline">
          {votingProgressLabels.quickVoting}
        </Text>
        <Text accessibilityLabel={`Jogo ${position} de ${total}`} className="w-11 text-right text-subhead tabular text-label-2" style={{ opacity: top ? 1 : 0 }}>
          {position} de {total}
        </Text>
      </Animated.View>
      {finished ? (
        <View accessibilityLiveRegion="polite" style={styles.done}>
          <Icon name="circle-check" size={64} strokeWidth={1.5} color="sys-green" />
          <Text className="text-center text-title2 font-semibold">{votingProgressLabels.allVotedTitle}</Text>
          <Text className="text-center text-subhead text-label-2">{votingProgressLabels.allVotedMessage}</Text>
          <View className="mt-4 min-w-40">
            <Button
              size="lg"
              title="Fechar"
              onPress={() => {
                close();
                goBack('/clube?aba=votacao');
              }}
            />
          </View>
        </View>
      ) : (
        <>
          {frame && origin ? (
            <DeckCanvas
              size={frame}
              origin={origin}
              width={width}
              height={height}
              clock={clock}
              pile={pile}
              stack={scene}
              back={back}
              entering={!!opening && dealing && !reduced}
              fading={dealing && reduced}
              reduced={reduced}
              total={totalMs}
              shade={bg}
            />
          ) : null}
          <View
            style={styles.stage}
            onLayout={(event) => {
              const next = event.nativeEvent.layout;
              setStageBox((current) => (current && current.x === next.x && current.y === next.y && current.width === next.width && current.height === next.height ? current : next));
            }}
          >
            <View style={{ width, height }}>
              <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
                {bounded(layers, FEW_MAX).map((layer) => (
                  <DeckCard
                    key={layer.item.game.id}
                    item={layer.item}
                    motion={motionOf(layer.item, layer.depth)}
                    depth={layer.depth}
                    role={layer.role}
                    flight={layer.flight}
                    held={deck.held === layer.item.game.id}
                    face={!dealing && !spriteOf(layer.item)}
                    width={width}
                    shade={bg}
                    shake={layer.role === 'top' ? shake : 0}
                    interactive={idle && !dealing}
                    reduced={reduced}
                    viewport={viewport}
                    leanX={leanX}
                    leanY={leanY}
                    onRelease={onRelease}
                    onTap={onTap}
                    onGone={onGone}
                  />
                ))}
              </View>
            </View>
          </View>
          <View style={styles.controls} pointerEvents={dealing ? 'none' : 'auto'}>
            {VOTE_CHOICE_OPTIONS.map((option, index) => (
              <ChoiceDisc
                key={option.value}
                option={option}
                index={index}
                blocked={option.value === 'would_play' && wouldPlayBlocked}
                clock={clock}
                dealing={dealing}
                reduced={reduced}
                leanX={leanX}
                leanY={leanY}
                onPress={() => top && choose(top.game.id, option.value, false)}
              />
            ))}
          </View>
        </>
      )}
      {dealing ? <Press feedback="none" label="Pular abertura do baralho" onPress={skipOpening} style={StyleSheet.absoluteFill} /> : null}
      <CardStudio items={live.slice(0, QUICK_DECK_PRELOAD.ahead)} width={width} paused={dealing} />
      <VoteReasonSheet
        open={!!deck.held && !deck.away}
        onClose={() => dispatch({ type: 'dismissReason' })}
        onConfirm={(reason, text) => {
          const item = live.find((entry) => entry.game.id === deck.held);
          const step = dispatch({ type: 'confirmReason', gameId: deck.held ?? '', reason, reasonText: text ?? undefined });
          if (step.vote && item) commit(item, 'would_not_play', reason, text);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center' },
  header: { height: 56, width: '100%', maxWidth: 576, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  stage: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 16 },
  controls: { width: '100%', maxWidth: 448, flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 28, paddingHorizontal: 16, paddingBottom: 20 },
  choice: { width: 64, alignItems: 'center' },
  blocked: { opacity: 0.42 },
  disc: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  discGlow: { borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  origin: { transformOrigin: '50% 100%' },
  stamp: { position: 'absolute', zIndex: 10, borderWidth: 3, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 4 },
  stampYes: { left: 20, top: 56, transform: [{ rotate: '-14deg' }] },
  stampNo: { right: 20, top: 80, transform: [{ rotate: '14deg' }] },
  stampMid: { alignSelf: 'center', top: '38%', transform: [{ rotate: '-6deg' }] },
  done: { flex: 1, width: '100%', maxWidth: 384, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
});
