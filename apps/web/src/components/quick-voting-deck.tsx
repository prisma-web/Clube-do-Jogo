"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { usePathname } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  AnimatePresence,
  animate,
  motion,
  motionValue,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
  type PanInfo,
} from "motion/react";
import { CircleCheck, X } from "lucide-react";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { isClubHome } from "@/lib/sections";
import Link from "./app-link";
import type { RankingItem, VoteChoice, VoteReason } from "@/lib/types";
import {
  answerInRound,
  claimQuickDeckOpened,
  learnedVoteLimit,
  QUICK_DECK_DIM,
  QUICK_DECK_HOLD_X,
  QUICK_DECK_PRELOAD,
  QUICK_DECK_STACK,
  QUICK_DECK_STACK_DEPTH,
  QUICK_DECK_TILT,
  quickCardLayout,
  quickDeckArtReady,
  quickDeckCardRotation,
  quickDeckCards,
  quickDeckDecision,
  quickDeckDirection,
  quickDeckEntranceCards,
  quickDeckFlightTarget,
  quickDeckPreloadCards,
  quickDeckPreparationFresh,
  quickDeckThrow,
  quickDeckRoundKey,
  quickDeckStaleAfterHidden,
  quickDeckWouldPlayBlocked,
  quickVotingLimitMessage,
  quickVotingOpensOnArrival,
  quickDeckPosition,
  ballotProgress,
  quickVotingRound,
  readQuickVotingClosedAt,
  recordQuickVotingClosed,
  restoreQuickVotingRound,
  roundForKey,
  saveQuickVotingRound,
  undoInRound,
  voteChoiceLabels,
  votesHidden,
  votesLocked,
  releaseChoice,
  quickVoteLean,
  quickVoteFailedMessage,
  clubErrorMessage,
  usableImageUrl,
  votingProgressLabels,
  wouldPlayUsed,
  type QuickCardLayout,
  type QuickDeckDirection,
} from "@clube-do-jogo/domain";
import { apiRoutes, voteLimitCap } from "@clube-do-jogo/data";
import { useRanking, useVoteActions, useVoteLedger } from "@clube-do-jogo/client";
import { useVotePrivacy } from "@/hooks/use-vote-privacy";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import {
  localQuickVotingStore,
  onQuickVotingPrepare,
  onQuickVotingRequest,
  QUICK_VOTING_PARAM,
  QUICK_VOTING_START,
  sessionQuickVotingStore,
  setQuickVotingOpen,
  setQuickVotingPreparing,
} from "@/lib/quick-voting";
import { preloadDeckChrome } from "@/lib/quick-deck-preload";
import { coverRatio, measureCovers, useCoverRatiosVersion } from "@/lib/card-art";
import { useApp } from "./app-provider";
import { useClub } from "./club-provider";
import { shiftMonth } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import { useToast } from "./ui/toast";
import { keepOpenOnToast } from "./ui/toast-swipe";
import { SheetHost, useOpenSheetCount, useSheetOpen } from "./ui/sheet";
import { Button, IconButton } from "./ui/button";
import { QuickCardFront, type CardTilt } from "./quick-card/quick-card";
import { QuickDeckOpening } from "./quick-card/quick-deck-opening";
import { VoteButtons } from "@/components/vote-buttons";
import { VoteReasonDialog } from "@/components/vote-reason-dialog";
import { motionTokens, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

const STACK = QUICK_DECK_STACK;
const DIM = QUICK_DECK_DIM;
const settle = { type: "spring", visualDuration: 0.36, bounce: 0.2 } as const;
const flight = { type: "tween", duration: 0.42, ease: [0.3, 0.1, 0.7, 1] } as const;
const CARD_WIDTH = "min(calc(100vw - 56px), 360px, calc((100dvh - 236px) * 63 / 88))";

type CardValues = {
  key: string;
  x: MotionValue<number>;
  y: MotionValue<number>;
  fade: MotionValue<number>;
  hoverX: MotionValue<number>;
  hoverY: MotionValue<number>;
};
type CardArt = ReturnType<typeof cardArt>;
type Opening = { ids: readonly string[]; reduced: boolean };
type Flight = { item: RankingItem; values: CardValues };

let generation = 0;

function freshValues(id: string): CardValues {
  generation += 1;
  return {
    key: `${id}:${generation}`,
    x: motionValue(0),
    y: motionValue(0),
    fade: motionValue(1),
    hoverX: motionValue(0),
    hoverY: motionValue(0),
  };
}

function cardCover(item: RankingItem) {
  return usableImageUrl(item.game.image_url);
}

function cardArt(item: RankingItem, frozen?: QuickCardLayout) {
  const src = cardCover(item);
  const ratio = coverRatio(src);
  return {
    cover: ratio === null ? null : src,
    ratio: ratio ?? null,
    layout: frozen ?? (ratio ? quickCardLayout(ratio) : "full"),
  };
}

const clampUnit = (value: number) => Math.max(-1, Math.min(1, value));

function deckParam() {
  return new URL(window.location.href).searchParams.get(QUICK_VOTING_PARAM);
}

function recordDeckCard(id: string) {
  const url = new URL(window.location.href);
  const current = url.searchParams.get(QUICK_VOTING_PARAM);
  if (!current || current === QUICK_VOTING_START) {
    replaceUrlParams({ [QUICK_VOTING_PARAM]: id });
    return;
  }
  url.searchParams.set(QUICK_VOTING_PARAM, id);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

export function QuickVotingDeck() {
  const { clubId: routeClubId } = useClub();
  const tab = useUrlParams().get("aba");
  const onVotingPage = isClubHome(usePathname()) && tab === "votacao";
  const clubId = onVotingPage ? routeClubId : null;
  const toast = useToast();
  const {
    user,
    profile,
    isDemo,
    selectedMonth: chosenMonth,
    isHistorical: chosenIsHistorical,
    activeCycle,
    voteLimit,
  } = useApp();
  const selectedMonth = activeCycle?.month ?? chosenMonth;
  const isHistorical = activeCycle ? false : chosenIsHistorical;
  const voteMonth = shiftMonth(selectedMonth, 1);
  const dismissedKey = quickDeckRoundKey(clubId, voteMonth);
  const [storedRound, setRound] = useState(() => quickVotingRound(dismissedKey));
  const round = roundForKey(storedRound, dismissedKey);
  const [resume, setResume] = useState<string | null>(null);
  const [returning, setReturning] = useState<string | null>(null);
  const [engaged, setEngaged] = useState(false);
  const [learnedLimit, setLearnedLimit] = useState<{ key: string; limit: number } | null>(null);
  const [arrival, setArrival] = useState<{ key: string; open: boolean | null } | null>(null);
  const pendingRefresh = useRef(false);
  const enabled = Boolean(user) && Boolean(clubId) && !isHistorical;
  const { privacy, loading: privacyLoading } = useVotePrivacy(voteMonth, enabled);
  const locked = votesLocked(privacy);
  const rankingQuery = useRanking(selectedMonth, false, enabled, { keepPrevious: false });
  const actions = useVoteActions({
    month: selectedMonth,
    hidden: votesHidden(privacy),
    me: { ...(profile || { id: user?.id ?? "", name: "Você", avatar_url: null }), reason: null, reasonText: null },
  });
  const ledger = useVoteLedger(actions.ballot);
  const { refetch } = rankingQuery;
  const refreshRanking = useCallback(
    () => (enabled ? refetch().then((result) => !result.isError) : Promise.resolve(false)),
    [enabled, refetch],
  );

  const roundLoaded = useRef<string | null>(null);
  const [chromeReady, setChromeReady] = useState(false);
  const [preparing, setPreparing] = useState<string | null>(null);
  const preparation = useRef<{ key: string; at: number; done: Promise<unknown> } | null>(null);
  const prepare = useCallback(() => {
    const known = preparation.current;
    if (known && quickDeckPreparationFresh(known, dismissedKey, Date.now())) return known.done;
    const done = Promise.all([refreshRanking(), preloadDeckChrome()]);
    preparation.current = { key: dismissedKey, at: Date.now(), done };
    return done;
  }, [dismissedKey, refreshRanking]);
  const prepareAndOpen = useCallback(() => {
    setPreparing(dismissedKey);
    void prepare().finally(() => setPreparing((current) => (current === dismissedKey ? null : current)));
  }, [dismissedKey, prepare]);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void preloadDeckChrome().then(() => alive && setChromeReady(true));
    const stop = onQuickVotingPrepare(() => void prepare());
    return () => {
      alive = false;
      stop();
    };
  }, [enabled, prepare]);

  useEffect(() => {
    if (!enabled) return;
    queueMicrotask(() => {
      const resumed = deckParam();
      const start = resumed === QUICK_VOTING_START;
      if (start) {
        setRound(quickVotingRound(dismissedKey));
        setEngaged(true);
        prepareAndOpen();
      } else if (resumed) {
        setRound(restoreQuickVotingRound(sessionQuickVotingStore, dismissedKey));
        setResume(resumed);
        setEngaged(true);
      }
      roundLoaded.current = dismissedKey;
      setArrival({ key: dismissedKey, open: resumed ? true : null });
    });
  }, [dismissedKey, enabled, prepareAndOpen]);

  useEffect(() => {
    if (enabled && roundLoaded.current === round.key) saveQuickVotingRound(sessionQuickVotingStore, round);
  }, [enabled, round]);

  const arrived = arrival?.key === dismissedKey ? arrival : null;
  const [finished, setFinished] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  const [flights, setFlights] = useState<Flight[]>([]);
  const cards = useMemo(
    () => quickDeckCards(rankingQuery.data || [], ledger, { reviewed: round.reviewed, held: held ?? returning ?? resume }),
    [held, ledger, rankingQuery.data, resume, returning, round],
  );
  const live = useMemo(
    () => cards.filter((item) => !flights.some((entry) => entry.item.game.id === item.game.id)),
    [cards, flights],
  );
  useEffect(() => {
    if (!enabled) return;
    return onQuickVotingRequest(() => {
      setArrival({ key: dismissedKey, open: true });
      setFinished(false);
      setResume(null);
      setReturning(null);
      setEngaged(true);
      setRound(quickVotingRound(dismissedKey));
      prepareAndOpen();
    });
  }, [dismissedKey, enabled, prepareAndOpen]);

  useCoverRatiosVersion();
  const upcoming = useMemo(() => quickDeckPreloadCards(cards), [cards]);
  useEffect(() => {
    if (enabled) measureCovers(upcoming.map(cardCover));
  }, [enabled, upcoming]);

  const userId = user?.id ?? null;
  const closedAt = useCallback(
    () => (userId && clubId ? readQuickVotingClosedAt(localQuickVotingStore, userId, clubId) : null),
    [clubId, userId],
  );
  const pendingOnArrival = arrived?.open === null && rankingQuery.data && !privacyLoading ? cards.length : null;
  useEffect(() => {
    if (pendingOnArrival === null) return;
    queueMicrotask(() =>
      setArrival((current) =>
        current?.key === dismissedKey && current.open === null
          ? {
              key: dismissedKey,
              open: quickVotingOpensOnArrival(pendingOnArrival, closedAt(), Date.now()),
            }
          : current,
      ),
    );
  }, [closedAt, dismissedKey, pendingOnArrival]);
  const preparingDeck = preparing === dismissedKey || !chromeReady;
  const candidate = arrived?.open !== true || privacyLoading || locked || preparingDeck ? undefined : live[0];
  const [deckUp, setDeckUp] = useState(false);
  const [artWaitOver, setArtWaitOver] = useState(false);
  const artReady = !candidate || quickDeckArtReady(live, (item) => coverRatio(cardCover(item)) !== undefined);
  const card = candidate && (artReady || artWaitOver || deckUp) ? candidate : undefined;
  const cardId = card?.game.id;
  const otherSheetOpen = useSheetOpen() && !deckUp;
  const showing = !otherSheetOpen && (Boolean(card) || (deckUp && flights.length > 0));
  if (otherSheetOpen && arrived?.open) setArrival({ key: dismissedKey, open: false });
  if (showing !== deckUp) setDeckUp(showing);
  if (arrived?.open && rankingQuery.data && !rankingQuery.isRefetching && !privacyLoading && !showing && !finished && live.length === 0)
    setArrival({ key: dismissedKey, open: false });
  if (!candidate && artWaitOver) setArtWaitOver(false);
  const waitingForArt = Boolean(candidate) && !artReady && !deckUp;
  const loadingDeck = arrived?.open === true && !deckUp && !locked && (preparingDeck || waitingForArt || privacyLoading || !rankingQuery.data);
  useEffect(() => {
    setQuickVotingPreparing(loadingDeck);
  }, [loadingDeck]);
  useEffect(() => () => setQuickVotingPreparing(false), []);
  useEffect(() => {
    if (!waitingForArt) return;
    const timer = setTimeout(() => setArtWaitOver(true), QUICK_DECK_PRELOAD.artWaitMs);
    return () => clearTimeout(timer);
  }, [waitingForArt]);
  const usedVotes = wouldPlayUsed(rankingQuery.data || [], ledger);
  const wouldPlayBlocked = quickDeckWouldPlayBlocked(usedVotes, voteLimit, learnedLimit?.key === dismissedKey ? learnedLimit.limit : null);

  useEffect(() => {
    if (!enabled) return;
    let hiddenAt = 0;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (quickDeckStaleAfterHidden(hiddenAt, Date.now())) void refreshRanking();
      hiddenAt = 0;
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [enabled, refreshRanking]);

  const deckOpen = useRef(false);
  useEffect(() => {
    deckOpen.current = deckUp;
    if (deckUp || !pendingRefresh.current) return;
    pendingRefresh.current = false;
    void refreshRanking();
  }, [deckUp, refreshRanking]);

  const deckVisible = Boolean(cardId);
  useEffect(() => {
    if (!deckVisible || !clubId || isDemo) return;
    if (claimQuickDeckOpened(sessionQuickVotingStore, clubId, voteMonth))
      void apiFetch(apiRoutes.pushVotingThreshold.path, {
        method: apiRoutes.pushVotingThreshold.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clubId, action: "opened", voteMonth }),
      }).catch(() => {});
    const closeSession = () => {
      void apiFetch(apiRoutes.pushVotingThreshold.path, {
        method: apiRoutes.pushVotingThreshold.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clubId, action: "closed", voteMonth }),
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener("pagehide", closeSession);
    return () => window.removeEventListener("pagehide", closeSession);
  }, [clubId, deckVisible, isDemo, voteMonth]);

  const [cardValues] = useState(() => new Map<string, CardValues>());
  function valuesFor(id: string) {
    let values = cardValues.get(id);
    if (!values) {
      values = freshValues(id);
      cardValues.set(id, values);
    }
    return values;
  }
  const [frozenLayouts] = useState(() => new Map<string, QuickCardLayout>());
  function artFor(item: RankingItem, freeze: boolean) {
    const id = item.game.id;
    const art = cardArt(item, frozenLayouts.get(id));
    if (freeze && !frozenLayouts.has(id)) frozenLayouts.set(id, art.layout);
    return art;
  }
  const opener = useRef<HTMLElement | null>(null);

  const leanX = useMotionValue(0);
  const leanY = useMotionValue(0);
  const leanNo = useTransform([leanX, leanY], ([dx, dy]: number[]) => quickVoteLean("would_not_play", dx, dy));
  const leanYes = useTransform([leanX, leanY], ([dx, dy]: number[]) => quickVoteLean("would_play", dx, dy));
  const leanDown = useTransform([leanX, leanY], ([dx, dy]: number[]) => quickVoteLean("neutral", dx, dy));
  const topValues = cardId ? valuesFor(cardId) : null;
  useEffect(() => {
    if (!topValues) return;
    leanX.set(topValues.x.get());
    leanY.set(topValues.y.get());
    const stopX = topValues.x.on("change", (value) => leanX.set(value));
    const stopY = topValues.y.on("change", (value) => leanY.set(value));
    return () => {
      stopX();
      stopY();
    };
  }, [leanX, leanY, topValues]);

  function close() {
    if (userId && clubId) recordQuickVotingClosed(localQuickVotingStore, userId, clubId, Date.now());
    setArrival({ key: dismissedKey, open: false });
    setFinished(false);
    setFlights([]);
    setHeld(null);
    setResume(null);
    setReturning(null);
    setEngaged(false);
    replaceUrlParams({ [QUICK_VOTING_PARAM]: null });
  }

  const visible = Boolean(clubId && showing && !isHistorical);
  const done = Boolean(clubId && !showing && finished && !isHistorical);
  const open = visible || done;
  const openNow = useRef(open);
  useEffect(() => {
    openNow.current = open;
    setQuickVotingOpen(open);
    return () => setQuickVotingOpen(false);
  }, [open]);
  useEffect(() => {
    if (onVotingPage && visible && cardId && engaged) recordDeckCard(cardId);
  }, [cardId, engaged, onVotingPage, visible]);
  useEffect(() => {
    if (!visible && arrived && roundLoaded.current === dismissedKey && deckParam()) replaceUrlParams({ [QUICK_VOTING_PARAM]: null });
  }, [arrived, dismissedKey, visible]);
  const [opening, setOpening] = useState<Opening | null>(null);
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    setOpening(
      visible && !resume
        ? { ids: live.slice(0, quickDeckEntranceCards(live.length)).map((item) => item.game.id), reduced: prefersReducedMotion() }
        : null,
    );
  }
  const endOpening = useCallback(() => setOpening(null), []);
  const stackRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  const [shown, setShown] = useState(card);
  if (visible && card && card !== shown) setShown(card);
  useBackDismiss(open, close);
  useOpenSheetCount(open);

  const holding = Boolean(card && held === card.game.id);
  if (held && !holding) setHeld(null);
  const stack = card ? live.slice(0, QUICK_DECK_STACK_DEPTH) : [];
  const dealing = Boolean(opening && !opening.reduced);

  function commit(gameId: string, choice: VoteChoice, reason: VoteReason | null = null, reasonText: string | null = null) {
    const last = live.length <= 1;
    if (last) setFinished(true);
    setResume(null);
    setReturning((current) => (current === gameId ? null : current));
    setRound((current) => answerInRound(roundForKey(current, dismissedKey), gameId));
    if (isDemo) return;
    const item = rankingQuery.data?.find((row) => row.game.id === gameId);
    if (!item) return;
    const usedBefore = usedVotes;
    const limitKey = dismissedKey;
    void actions.quickVote(item, choice, reason, reasonText).then((result) => {
      if (result.limitReached) {
        setLearnedLimit({ key: limitKey, limit: learnedVoteLimit(voteLimitCap(result.error), usedBefore) });
        void refreshRanking();
      } else if (result.saved) {
        if (deckOpen.current) pendingRefresh.current = true;
        else void refreshRanking();
      }
      if (result.saved) return;
      setRound((current) => undoInRound(roundForKey(current, limitKey), gameId));
      if (last) setFinished(false);
      if (openNow.current) setReturning(gameId);
      toast.show({ message: quickVoteFailedMessage(item.game.title, clubErrorMessage(result.error)), tone: "error", duration: 5000 });
    });
  }

  function fly(item: RankingItem, direction: QuickDeckDirection, velocity?: { x: number; y: number }) {
    const id = item.game.id;
    const values = cardValues.get(id) ?? freshValues(id);
    cardValues.delete(id);
    setFlights((current) => [...current, { item, values }]);
    const landed = () => setFlights((current) => current.filter((entry) => entry.values !== values));
    if (prefersReducedMotion()) {
      void animate(values.fade, 0, { duration: 0.18, ease: "easeOut" }).then(landed);
      return;
    }
    const from = { x: values.x.get(), y: values.y.get() };
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    if (velocity && direction !== "left") {
      const path = quickDeckThrow(direction, from, velocity, viewport);
      const x = animate(values.x, path.x, { type: "tween", duration: path.duration / 1000, ease: [...path.easeX] });
      const y = animate(values.y, path.y, { type: "tween", duration: path.duration / 1000, ease: [...path.easeY] });
      void (direction === "down" ? y : x).then(landed);
      return;
    }
    const target = quickDeckFlightTarget(direction, from, viewport);
    if (direction === "down") {
      void animate(values.x, target.x, flight);
      void animate(values.y, target.y, flight).then(landed);
      return;
    }
    void animate(values.y, target.y, flight);
    void animate(values.x, target.x, flight).then(landed);
  }

  function springBack(values: CardValues | null) {
    if (!values) return;
    const motion = prefersReducedMotion() ? { duration: 0 } : settle;
    void animate(values.x, 0, motion);
    void animate(values.y, 0, motion);
  }

  function refuseWouldPlay(shake: boolean) {
    if (voteLimit !== null) toast.show({ message: quickVotingLimitMessage(voteLimit) });
    if (!topValues) return;
    if (shake && !prefersReducedMotion()) void animate(topValues.x, [0, 14, -10, 6, 0], { duration: 0.4, ease: "easeOut" });
    else springBack(topValues);
  }

  function hold(gameId: string) {
    setHeld(gameId);
    setEngaged(true);
    if (!topValues) return;
    const motion = prefersReducedMotion() ? { duration: 0 } : settle;
    void animate(topValues.x, QUICK_DECK_HOLD_X, motion);
    void animate(topValues.y, 0, motion);
  }

  function release() {
    setHeld(null);
    springBack(topValues);
  }

  function confirmNo(reason: VoteReason, reasonText: string | null) {
    const gameId = held;
    setHeld(null);
    if (!gameId || !card || gameId !== card.game.id) {
      springBack(topValues);
      return;
    }
    fly(card, "left");
    commit(gameId, "would_not_play", reason, reasonText);
  }

  function choose(gameId: string, choice: VoteChoice, velocity?: { x: number; y: number }) {
    const decision = quickDeckDecision({ choice, gameId, topId: card?.game.id ?? null, idle: !holding, wouldPlayBlocked });
    if (decision === "ignore" || !card) {
      if (velocity) springBack(cardValues.get(gameId) ?? null);
      return;
    }
    if (decision === "refuse") {
      refuseWouldPlay(!velocity);
      return;
    }
    if (decision === "hold") {
      hold(gameId);
      return;
    }
    setEngaged(true);
    fly(card, quickDeckDirection(choice), velocity);
    commit(gameId, choice);
  }

  function onDragEnd(gameId: string, { offset, velocity }: PanInfo) {
    const choice = releaseChoice(offset.x, offset.y, velocity.x, velocity.y);
    if (choice) choose(gameId, choice, velocity);
    else springBack(cardValues.get(gameId) ?? null);
  }

  function openGame(gameId: string) {
    if (gameId !== cardId) return;
    setEngaged(true);
    replaceUrlParams({ [QUICK_VOTING_PARAM]: gameId });
  }

  if (!clubId || (!shown && !done)) return null;

  const { position, total } = quickDeckPosition(ballotProgress(rankingQuery.data || [], ledger, round.reviewed));
  const lean = { "--lean-no": leanNo, "--lean-yes": leanYes, "--lean-mid": leanDown } as unknown as CSSProperties;

  return (
    <>
      <DialogPrimitive.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <AnimatePresence>
          {open && (
            <DialogPrimitive.Portal forceMount>
              <DialogPrimitive.Overlay asChild forceMount>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={motionTokens.fade}
                  className="fixed inset-y-0 left-0 z-[200] w-screen bg-[color-mix(in_srgb,var(--bg)_96%,transparent)]"
                />
              </DialogPrimitive.Overlay>
              <DialogPrimitive.Content
                asChild
                forceMount
                aria-describedby={undefined}
                onInteractOutside={keepOpenOnToast}
                onOpenAutoFocus={() => {
                  opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                }}
                onCloseAutoFocus={(event) => {
                  event.preventDefault();
                  const target = opener.current;
                  opener.current = null;
                  if (target?.isConnected) target.focus({ preventScroll: true });
                }}
              >
                <motion.div
                  ref={setSurface}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={motionTokens.fade}
                  className="fixed inset-y-0 left-0 z-[200] flex w-screen flex-col items-center text-label outline-none [padding:env(safe-area-inset-top)_env(safe-area-inset-right)_env(safe-area-inset-bottom)_env(safe-area-inset-left)]"
                >
                  <header ref={headerRef} className="flex h-14 w-full max-w-xl shrink-0 items-center gap-3 px-4">
                    <DialogPrimitive.Close asChild>
                      <IconButton label="Fechar" variant="glass">
                        <X />
                      </IconButton>
                    </DialogPrimitive.Close>
                    <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-center text-headline">
                      {votingProgressLabels.quickVoting}
                    </DialogPrimitive.Title>
                    <p
                      className={cn("tabular min-w-11 shrink-0 whitespace-nowrap text-right text-subhead text-label-2", !card && "invisible")}
                      aria-label={`Jogo ${position} de ${total}`}
                    >
                      {position} de {total}
                    </p>
                  </header>
                  {showing ? (
                    <>
                      <div className="grid w-full flex-1 place-items-center px-6 py-4">
                        <div className="relative aspect-[63/88]" style={{ width: CARD_WIDTH }}>
                          <div
                            ref={stackRef}
                            className="absolute inset-0"
                            style={dealing ? { opacity: 0, willChange: "opacity" } : undefined}
                            aria-hidden={dealing || undefined}
                            inert={dealing}
                          >
                          {[
                            ...flights.map((entry, index) => (
                              <DeckCard
                                key={entry.values.key}
                                item={entry.item}
                                art={artFor(entry.item, true)}
                                depth={-1}
                                layer={QUICK_DECK_STACK_DEPTH + 1 + index}
                                values={entry.values}
                              />
                            )),
                            ...stack.map((item, depth) => (
                              <DeckCard
                                key={valuesFor(item.game.id).key}
                                item={item}
                                art={artFor(item, depth === 0)}
                                depth={depth}
                                layer={QUICK_DECK_STACK_DEPTH - depth}
                                values={valuesFor(item.game.id)}
                                draggable={depth === 0 && !holding && !opening}
                                onDragEnd={onDragEnd}
                                onOpen={openGame}
                              />
                            )),
                          ]}
                          </div>
                          {opening && (
                            <QuickDeckOpening
                              ids={opening.ids}
                              renderFront={(id) => {
                                const item = cards.find((entry) => entry.game.id === id);
                                if (!item) return null;
                                return <QuickCardFront game={item.game} {...artFor(item, id === opening.ids[0])} />;
                              }}
                              stack={STACK}
                              dim={DIM}
                              reduced={opening.reduced}
                              stackRef={stackRef}
                              headerRef={headerRef}
                              controlsRef={controlsRef}
                              onDone={endOpening}
                            />
                          )}
                        </div>
                      </div>
                      <motion.div ref={controlsRef} style={lean} inert={Boolean(opening)} className="w-full max-w-md shrink-0 px-4 pb-5">
                        <VoteButtons deck value={null} wouldPlayBlocked={wouldPlayBlocked} onChange={(choice) => cardId && choose(cardId, choice)} />
                      </motion.div>
                    </>
                  ) : (
                    <div role="status" className="flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
                      <CircleCheck aria-hidden className="tone-positive tone-text size-16" strokeWidth={1.5} />
                      <p className="text-title2 font-semibold">{votingProgressLabels.allVotedTitle}</p>
                      <p className="text-subhead text-label-2">{votingProgressLabels.allVotedMessage}</p>
                      <DialogPrimitive.Close asChild>
                        <Button size="lg" className="mt-4 min-w-40">
                          Fechar
                        </Button>
                      </DialogPrimitive.Close>
                    </div>
                  )}
                </motion.div>
              </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
          )}
        </AnimatePresence>
      </DialogPrimitive.Root>
      <SheetHost value={open ? surface : null}>
        <VoteReasonDialog
          open={holding && visible}
          onOpenChange={(next) => {
            if (!next) release();
          }}
          onConfirm={confirmNo}
        />
      </SheetHost>
    </>
  );
}

function Stamp({ label, tone, opacity, className }: { label: string; tone: string; opacity: MotionValue<number>; className: string }) {
  return (
    <motion.span
      aria-hidden
      style={{ opacity }}
      className={cn(
        "deck-stamp pointer-events-none absolute z-10 rounded-[10px] border-[3px] border-current bg-[color-mix(in_srgb,var(--bg)_55%,transparent)] px-3 py-1 font-display text-title2 font-black uppercase tracking-wider",
        tone,
        "tone-text",
        className,
      )}
    >
      {label}
    </motion.span>
  );
}

function DeckCard({
  item,
  art,
  depth,
  layer,
  values,
  draggable = false,
  onDragEnd,
  onOpen,
}: {
  item: RankingItem;
  art: CardArt;
  depth: number;
  layer: number;
  values: CardValues;
  draggable?: boolean;
  onDragEnd?: (gameId: string, info: PanInfo) => void;
  onOpen?: (gameId: string) => void;
}) {
  const { game } = item;
  const top = depth === 0;
  const flying = depth < 0;
  const promoted = depth <= 1;
  const place = STACK[Math.max(0, Math.min(depth, STACK.length - 1))];
  const still = prefersReducedMotion();
  const rotate = useTransform(values.x, quickDeckCardRotation);
  const leanNo = useTransform([values.x, values.y], ([dx, dy]: number[]) => quickVoteLean("would_not_play", dx, dy));
  const leanYes = useTransform([values.x, values.y], ([dx, dy]: number[]) => quickVoteLean("would_play", dx, dy));
  const leanDown = useTransform([values.x, values.y], ([dx, dy]: number[]) => quickVoteLean("neutral", dx, dy));
  const hoverX = useSpring(values.hoverX, { stiffness: 260, damping: 30 });
  const hoverY = useSpring(values.hoverY, { stiffness: 260, damping: 30 });
  const nx = useTransform([values.x, hoverX], ([x, hover]: number[]) => (still ? 0.22 : clampUnit(x / 180 + hover)));
  const ny = useTransform([values.y, hoverY], ([y, hover]: number[]) => (still ? -0.16 : clampUnit(y / 260 + hover)));
  const mag = useTransform([nx, ny], ([a, b]: number[]) => Math.min(1, Math.hypot(a, b) * 1.25));
  const rotateY = useTransform(nx, (value) => (still ? 0 : value * QUICK_DECK_TILT.x));
  const rotateX = useTransform(ny, (value) => (still ? 0 : -value * QUICK_DECK_TILT.y));
  const tilt = useMemo<CardTilt>(() => ({ nx, ny, mag }), [mag, nx, ny]);
  const dragged = useRef(false);

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (dragged.current || !top) event.preventDefault();
    else onOpen?.(game.id);
    dragged.current = false;
  }

  function onHover(event: PointerEvent<HTMLDivElement>) {
    if (!top || event.pointerType !== "mouse" || event.buttons !== 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    values.hoverX.set(clampUnit(((event.clientX - box.left) / box.width - 0.5) * 2));
    values.hoverY.set(clampUnit(((event.clientY - box.top) / box.height - 0.5) * 2));
  }

  function rest() {
    values.hoverX.set(0);
    values.hoverY.set(0);
  }

  return (
    <motion.div
      initial={depth > 0 ? { ...STACK[STACK.length - 1], scale: 0.84, opacity: 0 } : false}
      animate={{ ...place, opacity: 1 }}
      transition={still ? { duration: 0 } : settle}
      style={{ zIndex: layer, transformOrigin: "50% 100%" }}
      className={cn("absolute inset-0", flying && "pointer-events-none")}
      aria-hidden={top ? undefined : true}
      inert={!top}
    >
      <motion.div
        data-deck-card={top ? "top" : flying ? "leaving" : "behind"}
        drag={draggable}
        dragMomentum={false}
        onPointerDown={() => {
          dragged.current = false;
          rest();
        }}
        onPointerMove={onHover}
        onPointerLeave={rest}
        onDragStart={() => {
          dragged.current = true;
        }}
        onDragEnd={(_event, info) => onDragEnd?.(game.id, info)}
        style={{ x: values.x, y: values.y, rotate, opacity: values.fade, transformOrigin: "50% 100%" }}
        className={cn("relative h-full touch-none select-none", top && "cursor-grab active:cursor-grabbing")}
      >
        <motion.div style={{ rotateX, rotateY, transformPerspective: 900 }} className={cn("relative h-full", promoted && "will-change-transform")}>
          <QuickCardFront game={game} {...art} tilt={promoted ? tilt : undefined} />
          <motion.div
            aria-hidden
            initial={false}
            animate={{ opacity: DIM[Math.max(0, Math.min(depth, DIM.length - 1))] }}
            transition={motionTokens.fade}
            className="qc-dimmer"
          />
        </motion.div>
        <Link
          href={`/jogos/${game.id}`}
          draggable={false}
          onClick={onClick}
          aria-label={game.title}
          tabIndex={top ? undefined : -1}
          style={{ borderRadius: "4.6% / 3.293%" }}
          className="absolute inset-0 z-[5] outline-none [-webkit-touch-callout:none] focus-visible:shadow-[inset_0_0_0_3px_var(--accent)]"
        />
        {promoted && (
          <>
            <Stamp label={voteChoiceLabels.would_play} tone="tone-positive" opacity={leanYes} className="left-5 top-14 -rotate-[14deg]" />
            <Stamp label={voteChoiceLabels.would_not_play} tone="tone-negative" opacity={leanNo} className="right-5 top-20 rotate-[14deg]" />
            <Stamp label={voteChoiceLabels.neutral} tone="tone-neutral" opacity={leanDown} className="left-1/2 top-[38%] -translate-x-1/2 -rotate-[6deg]" />
          </>
        )}
      </motion.div>
    </motion.div>
  );
}
