import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  withDelay,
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
  advanceDeckClock,
  answerInRound,
  claimQuickDeckOpened,
  clubErrorMessage,
  DECK_BEATS,
  DECK_FINALE,
  deckOpeningMs,
  initialQuickDeckState,
  phase,
  QUICK_DECK_ENTRANCE,
  QUICK_DECK_HOLD_X,
  QUICK_DECK_PRELOAD,
  QUICK_DECK_TILT,
  quickCardSeed,
  quickDeckCardRotation,
  quickDeckCards,
  quickDeckDirection,
  quickDeckEntranceCards,
  quickDeckFlightTarget,
  quickDeckIdle,
  quickVoteFailedMessage,
  quickDeckRoundKey,
  quickDeckStateBlocked,
  quickDeckStep,
  quickDeckThrow,
  quickVoteLean,
  quickVotingLimitMessage,
  quickDeckPosition,
  ballotProgress,
  quickVotingRound,
  roundForKey,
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
import { playDeckSound, warmDeckSounds } from '@/ui/brand-sound';
import { Button, IconButton } from '@/ui/button';
import { toast } from '@/ui/overlayStore';
import { useClubCycle } from '../../club/use-club-cycle';
import { quickDeckOpen, sessionQuickVotingStore } from '../quick-voting';
import { alpha, mix, useTones, VOTE_CHOICE_OPTIONS, type Tone } from '../tone';
import { VoteReasonSheet } from '../VoteReasonSheet';
import { cardAccessibilityLabel } from './card-paint';
import { cardStore, useCardLook } from './card-store';
import { DeckCanvas, EMPTY_SCENE, SpriteWarmer, type CardMotion, type DeckScene } from './DeckCanvas';
import { cardTilt, STACK_PERSPECTIVE } from './entrance';
import { CARD_RATIO, deckCardWidth } from './geometry';
import { makeBurst } from './particles';
import { Finale } from './Finale';
import { DECK_STYLE } from './style';
import { TiltSensor, useTiltValues } from './tilt';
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

const SLOTS = 8;

function createMotion(): CardMotion {
  return { x: makeMutable(0), y: makeMutable(0), fade: makeMutable(1), px: makeMutable(0), py: makeMutable(0), pr: makeMutable(0), ps: makeMutable(1), po: makeMutable(0), dim: makeMutable(0) };
}

function resetMotion(m: CardMotion, depth: number, from: { x: number; y: number } | null) {
  const last = DECK_STYLE.stack[DECK_STYLE.stack.length - 1];
  const place = DECK_STYLE.stack[Math.min(Math.max(depth, 0), DECK_STYLE.stack.length - 1)];
  const behind = depth > 0 && !from;
  for (const value of Object.values(m)) cancelAnimation(value);
  m.x.set(from?.x ?? 0);
  m.y.set(from?.y ?? 0);
  m.fade.set(1);
  m.px.set(behind ? last.x : place.x);
  m.py.set(behind ? last.y : place.y);
  m.pr.set(behind ? last.rotate : place.rotate);
  m.ps.set(behind ? last.scale - 0.04 : place.scale);
  m.po.set(behind ? 0 : 1);
  m.dim.set(DECK_STYLE.dim[Math.min(Math.max(depth, 0), DECK_STYLE.dim.length - 1)]);
}

const QUICK_DECK_VEIL = 0.84;
const BLOCKED_OPACITY = 0.42;
const DONE_WIDTH = 384;
const MARK_SEED = 0.2;
const MARK_SPRING = { duration: 700, dampingRatio: 0.42 } as const;

const beatHaptic = (kind: 'tick' | 'light' | 'lift') => haptic[kind]();

interface Returning {
  gameId: string;
  choice: VoteChoice;
}

function useSlots() {
  const [state] = useState(() => ({ motions: Array.from({ length: SLOTS }, createMotion), of: new Map<string, number>(), free: Array.from({ length: SLOTS }, (_, i) => i), fresh: new Set<number>() }));
  const take = (gameId: string): number | null => {
    const known = state.of.get(gameId);
    if (known !== undefined) return known;
    const slot = state.free.shift();
    if (slot === undefined) return null;
    state.of.set(gameId, slot);
    state.fresh.add(slot);
    return slot;
  };
  const release = (keep: ReadonlySet<string>) => {
    for (const [gameId, slot] of [...state.of]) {
      if (keep.has(gameId)) continue;
      state.of.delete(gameId);
      resetMotion(state.motions[slot], DECK_STYLE.stack.length, null);
      state.free.push(slot);
      state.free.sort((a, b) => a - b);
    }
  };
  const settle = (start: (slot: number) => void) => {
    for (const slot of state.fresh) start(slot);
    state.fresh.clear();
  };
  return { motions: state.motions, take, release, settle, slotOf: (gameId: string) => state.of.get(gameId) ?? null };
}

function DeckCard({ item, motion, depth, role, flight, held, shake, interactive, throwable, reduced, viewport, leanX, leanY, touching, onRelease, onTap, onGone }: {
  item: RankingItem;
  motion: CardMotion;
  depth: number;
  role: Role;
  flight: VoteChoice | null;
  held: boolean;
  shake: number;
  interactive: boolean;
  throwable: Record<'would_play' | 'neutral', boolean>;
  reduced: boolean;
  viewport: { width: number; height: number };
  leanX: SharedValue<number>;
  leanY: SharedValue<number>;
  touching: SharedValue<boolean>;
  onRelease: (gameId: string, choice: VoteChoice | null) => boolean;
  onTap: (gameId: string) => void;
  onGone: (gameId: string) => void;
}) {
  const gameId = item.game.id;
  const isTop = role === 'top';
  const place = DECK_STYLE.stack[Math.min(Math.max(depth, 0), DECK_STYLE.stack.length - 1)];
  const { x, y, fade, px, py, pr, ps, po, dim } = motion;
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const thrown = useSharedValue(false);
  const threw = useRef(false);

  useEffect(() => {
    if (role === 'flying') return;
    const move = (to: number) => (reduced ? to : withSpring(to, SETTLE));
    px.set(move(place.x));
    py.set(move(place.y));
    pr.set(move(place.rotate));
    ps.set(move(place.scale));
    po.set(move(1));
    fade.set(1);
    dim.set(withTiming(DECK_STYLE.dim[Math.min(depth, DECK_STYLE.dim.length - 1)], FADE));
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
      y.set(0);
      return;
    }
    x.set(withSequence(withTiming(14, SHAKE), withTiming(-10, SHAKE), withTiming(6, SHAKE), withTiming(0, { ...SHAKE, duration: 160 })));
    y.set(withSpring(0, SETTLE));
  }, [reduced, role, shake, x, y]);

  useEffect(() => {
    if (role === 'flying') return;
    thrown.set(false);
    threw.current = false;
  }, [role, thrown]);

  useEffect(() => {
    if (role !== 'flying' || !flight || threw.current) return;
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

  const release = useCallback(
    (choice: VoteChoice | null, sent: boolean) => {
      threw.current = sent;
      if (onRelease(gameId, choice) || !sent) return;
      threw.current = false;
      thrown.set(false);
      x.set(withSpring(0, SETTLE));
      y.set(withSpring(0, SETTLE));
    },
    [gameId, onRelease, thrown, x, y],
  );

  const pan = usePanGesture({
    enabled: isTop && interactive,
    minDistance: 6,
    onBegin: () => {
      touching.set(true);
    },
    onFinalize: () => {
      touching.set(false);
    },
    onActivate: () => {
      if (thrown.get()) return;
      cancelAnimation(x);
      cancelAnimation(y);
      startX.set(x.get());
      startY.set(y.get());
    },
    onUpdate: (event) => {
      if (thrown.get()) return;
      x.set(startX.get() + event.translationX);
      y.set(startY.get() + event.translationY);
    },
    onDeactivate: (event) => {
      if (thrown.get()) return;
      const choice = releaseChoice(x.get(), y.get(), event.velocityX, event.velocityY);
      if (choice === null) {
        x.set(reduced ? 0 : withSpring(0, SETTLE));
        y.set(reduced ? 0 : withSpring(0, SETTLE));
      }
      const sent = !reduced && (choice === 'would_play' || choice === 'neutral') && throwable[choice];
      if (sent) {
        thrown.set(true);
        const direction = choice === 'neutral' ? 'down' : 'right';
        const path = quickDeckThrow(direction, { x: x.get(), y: y.get() }, { x: event.velocityX, y: event.velocityY }, viewport);
        const done = (finished?: boolean) => {
          'worklet';
          if (finished !== false) scheduleOnRN(onGone, gameId);
        };
        scheduleOnRN(release, choice, true);
        x.set(withTiming(path.x, { duration: path.duration, easing: Easing.bezier(...path.easeX) }, direction === 'right' ? done : undefined));
        y.set(withTiming(path.y, { duration: path.duration, easing: Easing.bezier(...path.easeY) }, direction === 'down' ? done : undefined));
        return;
      }
      scheduleOnRN(release, choice, false);
    },
  });
  const tap = useTapGesture({
    enabled: isTop && interactive,
    maxDistance: 10,
    onActivate: () => {
      if (!thrown.get()) scheduleOnRN(onTap, gameId);
    },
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

  if (!lively) return null;
  return (
    <Animated.View pointerEvents={role === 'flying' ? 'none' : 'box-none'} style={[StyleSheet.absoluteFill, styles.origin, { zIndex: role === 'flying' ? 10 : DECK_STYLE.stack.length - depth }, placeStyle]}>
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
          <Stamp label={voteChoiceLabels.would_play} tone="positive" choice="would_play" x={x} y={y} enabled place={styles.stampYes} />
          <Stamp label={voteChoiceLabels.would_not_play} tone="negative" choice="would_not_play" x={x} y={y} enabled place={styles.stampNo} />
          <Stamp label={voteChoiceLabels.neutral} tone="neutral" choice="neutral" x={x} y={y} enabled place={styles.stampMid} />
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

function ChoiceDisc({ option, index, blocked, clock, veiled, reduced, leanX, leanY, onPress }: {
  option: (typeof VOTE_CHOICE_OPTIONS)[number];
  index: number;
  blocked: boolean;
  clock: SharedValue<number>;
  veiled: boolean;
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
    const rest = blocked ? BLOCKED_OPACITY : 1;
    if (!veiled) return { opacity: rest, transform: [{ translateY: 0 }] };
    const t = clock.get();
    if (reduced) return { opacity: rest * phase(t, 0, QUICK_DECK_ENTRANCE.reducedDuration), transform: [{ translateY: 0 }] };
    const p = buttonEasing(phase(t, QUICK_DECK_ENTRANCE.buttonsAt + index * QUICK_DECK_ENTRANCE.buttonsStagger, QUICK_DECK_ENTRANCE.buttonsDuration));
    return { opacity: rest * p, transform: [{ translateY: 16 * (1 - p) }] };
  }, [blocked, veiled, reduced, index]);
  const lean = useDerivedValue(() => (blocked ? 0 : Math.max(lit.get(), quickVoteLean(option.value, leanX.get(), leanY.get()))));
  const glow = useAnimatedStyle(() => ({ opacity: lean.get() }));
  return (
    <Animated.View style={[styles.choice, enter]}>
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
  const accent = useCardLook();
  const burst = useMemo(() => (reduced ? null : makeBurst(accent)), [accent, reduced]);
  const tilt = useTiltValues();
  const [focused, setFocused] = useState(true);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);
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
  const castQuickVote = actions.quickVote;

  const machine = useRef<QuickDeckState>(initialQuickDeckState);
  const closed = useRef(false);
  const [deck, setDeck] = useState<QuickDeckState>(initialQuickDeckState);
  const [storedRound, setRound] = useState<QuickVotingRound>(() => quickVotingRound(roundKey));
  const round = roundForKey(storedRound, roundKey);
  const [flights, setFlights] = useState<readonly Flight[]>([]);
  const [returning, setReturning] = useState<Returning | null>(null);
  const [shake, setShake] = useState(0);
  const [opening, setOpening] = useState<readonly string[] | null>(null);
  const slots = useSlots();
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null);
  const [stageBox, setStageBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const leanX = useSharedValue(0);
  const leanY = useSharedValue(0);
  const clock = useSharedValue(0);
  const touching = useSharedValue(false);
  const entering = useSharedValue(false);
  const fading = useSharedValue(false);
  const scene = useSharedValue<DeckScene>(EMPTY_SCENE);

  const cards = useMemo(
    () => quickDeckCards(ranking, ledger, { reviewed: round.reviewed, held: deck.held ?? returning?.gameId ?? deck.resume }),
    [deck.held, deck.resume, ledger, ranking, returning, round.reviewed],
  );
  const live = useMemo(() => cards.filter((item) => !flights.some((entry) => entry.item.game.id === item.game.id)), [cards, flights]);
  const top = live[0] ?? null;
  const used = wouldPlayUsed(ranking, ledger);
  const context = { roundKey, topId: top?.game.id ?? null, wouldPlayUsed: used, voteLimit };
  const wouldPlayBlocked = quickDeckStateBlocked(deck, context);
  const throwable = useMemo(() => ({ would_play: !wouldPlayBlocked, neutral: true }), [wouldPlayBlocked]);
  const finished = !top && flights.length === 0 && round.reviewed.size > 0;
  const { position, total } = quickDeckPosition(ballotProgress(ranking, ledger, round.reviewed));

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
    setReturning((current) => (current?.gameId === gameId ? null : current));
    void castQuickVote(item, choice, reason, reasonText).then((result) => {
      if (result.saved) {
        if (closed.current) void actions.refresh();
        return;
      }
      haptic.warn();
      setRound((current) => undoInRound(roundForKey(current, roundKey), gameId));
      setReturning({ gameId, choice });
      toast({ message: quickVoteFailedMessage(item.game.title, clubErrorMessage(result.error)), tone: 'error' });
      if (!result.limitReached) return;
      dispatch({ type: 'limitReached', roundKey, cap: voteLimitCap(result.error), usedBefore });
      void actions.refresh();
    });
  }

  function choose(gameId: string, choice: VoteChoice): boolean {
    const item = live.find((entry) => entry.game.id === gameId);
    const step = dispatch({ type: 'choose', gameId, choice });
    if (step.blocked) {
      haptic.warn();
      if (voteLimit !== null) toast({ message: quickVotingLimitMessage(voteLimit) });
      setShake((n) => n + 1);
      return false;
    }
    if (step.askReason) {
      haptic.tick();
      return true;
    }
    if (!step.vote || !item) return false;
    commit(item, step.vote.choice);
    return true;
  }

  const chooseRef = useRef(choose);
  const dispatchRef = useRef(dispatch);
  useEffect(() => {
    chooseRef.current = choose;
    dispatchRef.current = dispatch;
  });

  const onRelease = useCallback((gameId: string, choice: VoteChoice | null) => (choice ? chooseRef.current(gameId, choice) : false), []);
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
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const showing = !!top && !locked;
  useEffect(() => {
    if (!showing || machine.current.entrance !== 'waiting') return;
    const ids = live.slice(0, Math.max(1, quickDeckEntranceCards(live.length))).map((item) => item.game.id);
    setOpening(ids);
    dispatchRef.current({ type: 'shown' });
  }, [live, showing]);

  const dealing = deck.entrance === 'dealing';
  const veiled = dealing || (showing && deck.entrance === 'waiting');
  const totalMs = deckOpeningMs(reduced);
  const endOpening = useCallback(() => {
    setOpening(null);
    dispatchRef.current({ type: 'dealt' });
  }, []);
  const playing = useSharedValue(false);
  const stopSound = useRef<(() => void) | null>(null);
  const strikeImpact = useCallback(() => {
    if (stopSound.current) stopSound.current = playDeckSound('impact');
  }, []);
  useEffect(() => {
    if (!reduced) warmDeckSounds();
  }, [reduced]);
  const advance = useCallback(
    (frame: FrameInfo) => {
      'worklet';
      if (!playing.get()) return;
      const before = clock.get();
      const next = advanceDeckClock(before, frame.timeSincePreviousFrame, totalMs);
      clock.set(next);
      if (!reduced) {
        for (const beat of DECK_BEATS) {
          if (before < beat.at && next >= beat.at) scheduleOnRN(beatHaptic, beat.haptic);
        }
        if (before < QUICK_DECK_ENTRANCE.burstAt && next >= QUICK_DECK_ENTRANCE.burstAt) scheduleOnRN(strikeImpact);
      }
      if (next < totalMs) return;
      playing.set(false);
      scheduleOnRN(endOpening);
    },
    [clock, endOpening, playing, reduced, strikeImpact, totalMs],
  );
  const driver = useFrameCallback(advance, false);
  useEffect(() => {
    if (!dealing) return;
    clock.set(0);
    playing.set(true);
    driver.setActive(true);
    stopSound.current = reduced ? null : playDeckSound('build');
    return () => {
      stopSound.current?.();
      stopSound.current = null;
      playing.set(false);
      driver.setActive(false);
    };
  }, [clock, dealing, driver, playing, reduced]);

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
    quickDeckOpen.set(false);
    if (closed.current) return;
    closed.current = true;
    void queryClient.invalidateQueries({ queryKey: keys.ranking(session, month, false) });
  };
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    quickDeckOpen.set(true);
    return () => closeRef.current();
  }, []);

  const empty = rankingQuery.isSuccess && !top && flights.length === 0 && round.reviewed.size === 0;
  useEffect(() => {
    if (empty || locked) goBack('/clube?aba=votacao');
  }, [empty, locked]);

  const width = deckCardWidth(viewport);
  const height = width * CARD_RATIO;
  const stack = top ? live.slice(0, DECK_STYLE.stack.length) : [];
  const layers: { item: RankingItem; depth: number; role: Role; flight: VoteChoice | null; slot: number | null }[] = [
    ...stack.map((item, depth) => ({ item, depth, role: (depth === 0 ? 'top' : 'behind') as Role, flight: null, slot: slots.take(item.game.id) })).reverse(),
    ...flights.map((entry) => ({ item: entry.item, depth: -1, role: 'flying' as Role, flight: entry.choice, slot: slots.take(entry.item.game.id) })),
  ];
  const layerKey = layers.map((layer) => `${layer.item.game.id}:${layer.role}:${layer.slot}`).join('\n');
  const openingItems = useMemo(() => (opening ?? []).flatMap((id) => live.find((entry) => entry.game.id === id) ?? []), [live, opening]);
  const wanted = useMemo(() => {
    const out = [...live.slice(0, QUICK_DECK_PRELOAD.ahead), ...flights.map((entry) => entry.item), ...openingItems];
    return out.filter((item, index) => out.findIndex((other) => other.game.id === item.game.id) === index);
  }, [flights, live, openingItems]);

  const latest = useRef({ layers, openingItems, wanted, width, returning, viewport });
  useLayoutEffect(() => {
    latest.current = { layers, openingItems, wanted, width, returning, viewport };
  });
  const publish = useCallback(() => {
    const now = latest.current;
    const sprites: (ReturnType<typeof cardStore.sprite>)[] = Array.from({ length: SLOTS }, () => null);
    const lively: boolean[] = Array.from({ length: SLOTS }, () => false);
    const order: number[] = [];
    let topSlot = -1;
    for (const layer of now.layers) {
      if (layer.slot === null) continue;
      order.push(layer.slot);
      sprites[layer.slot] = cardStore.sprite(layer.item.game.id, now.width);
      lively[layer.slot] = layer.role !== 'behind';
      if (layer.role === 'top') topSlot = layer.slot;
    }
    const pile = now.openingItems.map((item) => ({ sprite: cardStore.sprite(item.game.id, now.width), seed: quickCardSeed(item.game.id) }));
    const warm = now.wanted.flatMap((item) => cardStore.sprite(item.game.id, now.width) ?? []);
    scene.set({ order, sprites, lively, top: topSlot, pile, back: cardStore.back(now.width), warm });
  }, [scene]);

  useLayoutEffect(() => {
    slots.release(new Set(layerKey.split('\n').map((line) => line.split(':')[0])));
    slots.settle((slot) => {
      const layer = latest.current.layers.find((entry) => entry.slot === slot);
      if (!layer) return;
      const back = latest.current.returning;
      const from = back && back.gameId === layer.item.game.id && layer.role === 'top' ? quickDeckFlightTarget(quickDeckDirection(back.choice), { x: 0, y: 0 }, latest.current.viewport) : null;
      resetMotion(slots.motions[slot], Math.max(0, layer.depth), from);
    });
    publish();
  }, [layerKey, opening, publish, slots]);
  useEffect(() => cardStore.subscribe(publish), [publish]);
  useEffect(() => {
    cardStore.want('deck', wanted, width);
  }, [wanted, width]);
  useEffect(() => () => cardStore.want('deck', [], 0), []);

  const idle = quickDeckIdle(deck);
  const gateState = useRef({ flying: flights.length > 0, holding: deck.held !== null });
  useLayoutEffect(() => {
    gateState.current = { flying: flights.length > 0, holding: deck.held !== null };
  });
  useEffect(() => {
    cardStore.setGate(() => {
      const now = gateState.current;
      return !now.flying && !now.holding && !touching.get();
    });
    return () => cardStore.setGate(null);
  }, [touching]);

  useEffect(() => {
    entering.set(!!opening && dealing && !reduced);
    fading.set(dealing && reduced);
  }, [dealing, entering, fading, opening, reduced]);

  const canvasSize = frame ? { top: 0, width: frame.width, height: frame.height } : null;
  const origin = stageBox ? { x: stageBox.x + (stageBox.width - width) / 2, y: stageBox.y + (stageBox.height - height) / 2 } : null;
  const tilting = focused && foreground && !reduced && showing && !dealing && !deck.held && !finished;
  const [doneBox, setDoneBox] = useState<number | null>(null);
  const [markBox, setMarkBox] = useState<{ x: number; y: number } | null>(null);
  const mark = useSharedValue(MARK_SEED);
  const markStyle = useAnimatedStyle(() => ({ transform: [{ scale: reduced ? 1 : mark.get() }] }));
  useEffect(() => {
    if (!finished) return;
    if (reduced) haptic.done();
    if (!reduced) mark.set(withSequence(withTiming(MARK_SEED, { duration: 0 }), withDelay(DECK_FINALE.impactAt, withSpring(1, MARK_SPRING))));
  }, [finished, mark, reduced]);
  const headerStyle = useAnimatedStyle(() => {
    if (!veiled) return { opacity: 1, transform: [{ translateY: 0 }] };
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
        <Text accessibilityLabel={`Jogo ${position} de ${total}`} className="min-w-11 text-right text-subhead tabular text-label-2" style={{ opacity: top ? 1 : 0 }}>
          {position} de {total}
        </Text>
      </Animated.View>
      {finished ? (
        <View accessibilityLiveRegion="polite" style={styles.done} onLayout={(event) => setDoneBox(event.nativeEvent.layout.y)}>
          <Animated.View
            style={markStyle}
            onLayout={(event) => {
              const { x: left, y: top, width: side } = event.nativeEvent.layout;
              setMarkBox({ x: left + side / 2, y: top + side / 2 });
            }}
          >
            <Icon name="circle-check" size={64} strokeWidth={1.5} color="sys-green" />
          </Animated.View>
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
          {canvasSize && origin ? (
            <DeckCanvas size={canvasSize} origin={origin} width={width} height={height} clock={clock} slots={slots.motions} scene={scene} entering={entering} fading={fading} reduced={reduced} total={totalMs} shade={bg} burst={burst} tilt={tilt} />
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
                {bounded(layers, FEW_MAX).map((layer) =>
                  layer.slot === null ? null : (
                    <DeckCard
                      key={layer.item.game.id}
                      item={layer.item}
                      motion={slots.motions[layer.slot]}
                      depth={layer.depth}
                      role={layer.role}
                      flight={layer.flight}
                      held={deck.held === layer.item.game.id}
                      shake={layer.role === 'top' ? shake : 0}
                      interactive={idle && !dealing}
                      throwable={throwable}
                      reduced={reduced}
                      viewport={viewport}
                      leanX={leanX}
                      leanY={leanY}
                      touching={touching}
                      onRelease={onRelease}
                      onTap={onTap}
                      onGone={onGone}
                    />
                  ),
                )}
              </View>
            </View>
          </View>
          <View style={styles.controls} pointerEvents={veiled ? 'none' : 'auto'}>
            {VOTE_CHOICE_OPTIONS.map((option, index) => (
              <ChoiceDisc
                key={option.value}
                option={option}
                index={index}
                blocked={option.value === 'would_play' && wouldPlayBlocked}
                clock={clock}
                veiled={veiled}
                reduced={reduced}
                leanX={leanX}
                leanY={leanY}
                onPress={() => top && choose(top.game.id, option.value)}
              />
            ))}
          </View>
        </>
      )}
      {finished && burst && frame && doneBox !== null && markBox ? (
        <Finale burst={burst} back={cardStore.back(width)} width={frame.width} height={frame.height} cardWidth={width} cardHeight={height} markX={(frame.width - Math.min(frame.width, DONE_WIDTH)) / 2 + markBox.x} markY={doneBox + markBox.y} />
      ) : null}
      {dealing ? <Press feedback="none" label="Pular abertura do baralho" onPress={skipOpening} style={StyleSheet.absoluteFill} /> : null}
      <SpriteWarmer scene={scene} width={width} />
      {tilting ? <TiltSensor tilt={tilt} /> : null}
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
  header: { zIndex: 1, height: 56, width: '100%', maxWidth: 576, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  stage: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 16 },
  controls: { width: '100%', maxWidth: 448, flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 28, paddingHorizontal: 16, paddingBottom: 20 },
  choice: { width: 64, alignItems: 'center' },
  disc: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  discGlow: { borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  origin: { transformOrigin: '50% 100%' },
  stamp: { position: 'absolute', zIndex: 10, borderWidth: 3, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 4 },
  stampYes: { left: 20, top: 56, transform: [{ rotate: '-14deg' }] },
  stampNo: { right: 20, top: 80, transform: [{ rotate: '14deg' }] },
  stampMid: { alignSelf: 'center', top: '38%', transform: [{ rotate: '-6deg' }] },
  done: { flex: 1, width: '100%', maxWidth: DONE_WIDTH, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
});
