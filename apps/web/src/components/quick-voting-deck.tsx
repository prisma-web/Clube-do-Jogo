"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { usePathname } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  AnimatePresence,
  animate,
  motion,
  motionValue,
  useMotionValue,
  useTransform,
  type MotionValue,
  type PanInfo,
} from "motion/react";
import { CircleCheck, Clock3, Gamepad2, X } from "lucide-react";
import { replaceUrlParams, useUrlParams } from "@/hooks/use-url-state";
import { isClubHome } from "@/lib/sections";
import Link from "./app-link";
import type { RankingItem, VoteChoice, VoteReason } from "@/lib/types";
import {
  answerInRound,
  gameCardFacts,
  ledgerWouldPlayPending,
  quickDeckCards,
  quickVotingLimitMessage,
  quickVotingPosition,
  quickVotingRound,
  roundForKey,
  undoInRound,
  voteChoiceLabels,
  votesLocked,
  votingProgressLabels,
  type QuickVotingRound,
} from "@clube-do-jogo/domain";
import { useVotePrivacy } from "@/hooks/use-vote-privacy";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { createClient } from "@/lib/supabase/client";
import { fetchRankingData, usedWouldPlayVotes } from "@/lib/data";
import { onQuickVotingRequest, setQuickVotingOpen } from "@/lib/quick-voting";
import { trackVote, useVoteLedger, voteBallot } from "@/lib/vote-ledger";
import { upsertVote } from "@/lib/votes";
import { isVoteLimitError } from "@/lib/club-errors";
import { cardScreenshot, loadCardScreenshots, preloadImage, usableCover, useCardScreenshotsVersion } from "@/lib/card-art";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { useClub } from "./club-provider";
import { shiftMonth } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import { useQuietOptimistic } from "./ui/optimistic";
import { useToast } from "./ui/toast";
import { useOpenSheetCount } from "./ui/sheet";
import { Button, IconButton } from "./ui/button";
import { GameCover } from "./game-cover";
import { VoteButtons } from "@/components/vote-buttons";
import { VoteReasonDialog } from "@/components/vote-reason-dialog";
import { motionTokens, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

const SWIPE_THRESHOLD = 100;
const FLICK_VELOCITY = 600;
const ARC_RADIUS = 720;
const HOLD_X = -120;
const STACK_DEPTH = 3;
const PRELOAD_AHEAD = 6;
const STACK = [
  { x: 0, y: 0, rotate: 0, scale: 1 },
  { x: -8, y: 12, rotate: -3.5, scale: 0.95 },
  { x: 10, y: 22, rotate: 4, scale: 0.9 },
] as const;
const DIM = [0, 0.38, 0.6] as const;
const settle = { type: "spring", visualDuration: 0.36, bounce: 0.2 } as const;
const flight = { type: "tween", duration: 0.42, ease: [0.3, 0.1, 0.7, 1] } as const;
const STALE_AFTER_HIDDEN_MS = 60_000;
const CARD_WIDTH = "min(calc(100vw - 56px), 360px, calc((100dvh - 236px) * 63 / 88))";
const DECK_PARAM = "rapida";

type Direction = "left" | "right" | "down";
type CardValues = { key: string; x: MotionValue<number>; y: MotionValue<number>; fade: MotionValue<number> };
type Flight = { item: RankingItem; values: CardValues };

let generation = 0;

function freshValues(id: string): CardValues {
  generation += 1;
  return { key: `${id}:${generation}`, x: motionValue(0), y: motionValue(0), fade: motionValue(1) };
}

function readIds(key: string): string[] {
  try {
    const raw = window.sessionStorage.getItem(key);
    const value = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function writeIds(key: string, ids: string[]) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(ids.slice(-200)));
  } catch {
  }
}

const roundStorageKey = (key: string) => `quick-deck-round:${key}`;

function restoredRound(key: string): QuickVotingRound {
  return { key, reviewed: new Set(readIds(roundStorageKey(key))) };
}

function deckParam() {
  return new URL(window.location.href).searchParams.get(DECK_PARAM);
}

export function QuickVotingDeck() {
  const { clubId: routeClubId } = useClub();
  const tab = useUrlParams().get("aba");
  const onVotingPage = isClubHome(usePathname()) && tab === "votacao";
  const clubId = onVotingPage ? routeClubId : null;
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const toast = useToast();
  const {
    user,
    isDemo,
    selectedMonth: chosenMonth,
    isHistorical: chosenIsHistorical,
    activeCycle,
    clubRevision,
    voteLimit,
  } = useApp();
  const selectedMonth = activeCycle?.month ?? chosenMonth;
  const isHistorical = activeCycle ? false : chosenIsHistorical;
  const optimistic = useQuietOptimistic();
  const voteMonth = shiftMonth(selectedMonth, 1);
  const dismissedKey = `quick-deck-dismissed:${clubId}:${voteMonth}`;
  const [storedRound, setRound] = useState(() => quickVotingRound(dismissedKey));
  const round = roundForKey(storedRound, dismissedKey);
  const [resume, setResume] = useState<string | null>(null);
  const ballot = voteBallot(clubId, user?.id, voteMonth);
  const ledger = useVoteLedger(ballot);
  const [hiddenIds, setHiddenIds] = useState<{
    key: string;
    dismissed: ReadonlySet<string>;
  } | null>(null);
  const pendingRefresh = useRef(false);
  const enabled = Boolean(user) && Boolean(clubId) && !isHistorical;
  const { privacy, loading: privacyLoading } = useVotePrivacy(voteMonth, enabled);
  const locked = votesLocked(privacy);
  const rankingQuery = useStaleQuery(
    `ranking:${selectedMonth}:${isHistorical}:${user?.id}`,
    () =>
      fetchRankingData(
        supabase,
        selectedMonth,
        user!.id,
        isDemo,
        isHistorical,
        clubId,
      ),
    enabled,
    { revision: `${clubRevision}:${privacy.state}` },
  );

  const refreshRanking = rankingQuery.refresh;

  const roundLoaded = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    queueMicrotask(() => {
      const resumed = deckParam();
      if (resumed) {
        setRound(restoredRound(dismissedKey));
        setResume(resumed);
      }
      roundLoaded.current = dismissedKey;
      setHiddenIds({ key: dismissedKey, dismissed: new Set(readIds(dismissedKey)) });
    });
  }, [dismissedKey, enabled]);

  useEffect(() => {
    if (enabled && roundLoaded.current === round.key) writeIds(roundStorageKey(round.key), Array.from(round.reviewed));
  }, [enabled, round]);

  const hidden = hiddenIds?.key === dismissedKey ? hiddenIds : null;
  const [finished, setFinished] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  const cards = useMemo(
    () => quickDeckCards(rankingQuery.data || [], ledger, { reviewed: round.reviewed, held: held ?? resume }),
    [held, ledger, rankingQuery.data, resume, round],
  );
  useEffect(() => {
    if (!enabled) return;
    return onQuickVotingRequest(() => {
      writeIds(dismissedKey, []);
      setHiddenIds({ key: dismissedKey, dismissed: new Set() });
      setFinished(false);
      setResume(null);
      setRound(quickVotingRound(dismissedKey));
      void refreshRanking();
    });
  }, [dismissedKey, enabled, refreshRanking]);

  const artVersion = useCardScreenshotsVersion();
  const upcoming = useMemo(() => cards.slice(0, PRELOAD_AHEAD), [cards]);
  useEffect(() => {
    if (enabled && upcoming.length > 0) void loadCardScreenshots(supabase, upcoming.map((item) => item.game));
  }, [enabled, supabase, upcoming]);
  useEffect(() => {
    for (const item of upcoming) preloadImage(cardScreenshot(item.game) ?? usableCover(item.game.image_url));
  }, [artVersion, upcoming]);

  const dismissed =
    !hidden ||
    (hidden.dismissed.size > 0 &&
      cards.every((item) => hidden.dismissed.has(item.game.id)));
  const candidate = dismissed || privacyLoading || locked ? undefined : cards[0];
  const card = candidate && cardScreenshot(candidate.game) !== undefined ? candidate : undefined;
  const cardId = card?.game.id;
  const usedVotes = usedWouldPlayVotes(rankingQuery.data || []) + ledgerWouldPlayPending(ledger, rankingQuery.data || []);
  const wouldPlayBlocked = voteLimit !== null && usedVotes >= voteLimit;

  useEffect(() => {
    if (!enabled) return;
    let hiddenAt = 0;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt > STALE_AFTER_HIDDEN_MS)
        void refreshRanking();
      hiddenAt = 0;
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [enabled, refreshRanking]);

  const deckOpen = useRef(false);
  useEffect(() => {
    deckOpen.current = Boolean(card);
    if (card || !pendingRefresh.current) return;
    pendingRefresh.current = false;
    void refreshRanking();
  }, [card, refreshRanking]);

  const deckVisible = Boolean(cardId);
  useEffect(() => {
    if (!deckVisible || !clubId || isDemo) return;
    const sentKey = `quick-deck-opened:${clubId}:${voteMonth}`;
    let alreadySent = false;
    try {
      alreadySent = window.sessionStorage.getItem(sentKey) === "true";
      window.sessionStorage.setItem(sentKey, "true");
    } catch {
      alreadySent = false;
    }
    if (!alreadySent)
      void apiFetch("/api/push/voting-threshold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clubId, action: "opened", voteMonth }),
      }).catch(() => {});
    const closeSession = () => {
      void fetch("/api/push/voting-threshold", {
        method: "POST",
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
  const [flights, setFlights] = useState<Flight[]>([]);
  const busy = useRef(false);
  const opener = useRef<HTMLElement | null>(null);

  const leanX = useMotionValue(0);
  const leanY = useMotionValue(0);
  const leanNo = useTransform(leanX, [-SWIPE_THRESHOLD, 0], [1, 0]);
  const leanYes = useTransform(leanX, [0, SWIPE_THRESHOLD], [0, 1]);
  const leanDown = useTransform([leanX, leanY], ([dx, dy]: number[]) => downLean(dx, dy));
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
    const ids = [
      ...(hidden ? Array.from(hidden.dismissed) : []),
      ...cards.map((item) => item.game.id),
    ];
    writeIds(dismissedKey, ids);
    setHiddenIds({ key: dismissedKey, dismissed: new Set(ids) });
    setFinished(false);
    setHeld(null);
    setResume(null);
    replaceUrlParams({ [DECK_PARAM]: null });
  }

  const visible = Boolean(clubId && card && !isHistorical);
  const done = Boolean(clubId && !card && finished && !isHistorical);
  const open = visible || done;
  useEffect(() => {
    setQuickVotingOpen(open);
    return () => setQuickVotingOpen(false);
  }, [open]);
  useEffect(() => {
    if (!onVotingPage) return;
    if (visible && cardId) replaceUrlParams({ [DECK_PARAM]: cardId });
    else if (done) replaceUrlParams({ [DECK_PARAM]: null });
  }, [cardId, done, onVotingPage, visible]);
  const [shown, setShown] = useState(card);
  if (visible && card !== shown) setShown(card);
  useBackDismiss(open, close);
  useOpenSheetCount(open);

  const holding = Boolean(card && held === card.game.id);
  if (held && !holding) setHeld(null);
  const stack = card ? cards.filter((item) => !flights.some((entry) => entry.item.game.id === item.game.id)).slice(0, STACK_DEPTH) : [];

  function commit(gameId: string, choice: VoteChoice, reason: VoteReason | null = null, reasonText: string | null = null) {
    const last = cards.length <= 1;
    if (last) setFinished(true);
    setResume(null);
    setRound((current) => answerInRound(roundForKey(current, dismissedKey), gameId));
    if (isDemo) return;
    let limitReached = false;
    void optimistic(
      () => {},
      () => {
        if (!limitReached) setRound((current) => undoInRound(roundForKey(current, dismissedKey), gameId));
      },
      async () => {
        const result = await trackVote(ballot, gameId, choice, () =>
          upsertVote(supabase, { clubId: clubId!, userId: user!.id, gameId, voteMonth, choice, reason, reasonText }),
        );
        limitReached = isVoteLimitError(result.error);
        if (!result.error) {
          if (deckOpen.current) pendingRefresh.current = true;
          else void refreshRanking();
        }
        return result;
      },
    );
  }

  function fly(item: RankingItem, direction: Direction, vote: () => void) {
    const id = item.game.id;
    const values = cardValues.get(id) ?? freshValues(id);
    cardValues.delete(id);
    const last = cards.length <= 1;
    if (last) busy.current = true;
    setFlights((current) => [...current, { item, values }]);
    const landed = () => {
      setFlights((current) => current.filter((entry) => entry.values !== values));
      if (last) {
        busy.current = false;
        vote();
      }
    };
    if (!last) vote();
    if (prefersReducedMotion()) {
      void animate(values.fade, 0, { duration: 0.18, ease: "easeOut" }).then(landed);
      return;
    }
    const { innerWidth: width, innerHeight: height } = window;
    if (direction === "down") {
      void animate(values.x, values.x.get() * 1.4, flight);
      void animate(values.y, height, flight).then(landed);
      return;
    }
    const sign = direction === "right" ? 1 : -1;
    const targetX = sign * (width / 2 + 420);
    void animate(values.y, values.y.get() + (targetX * targetX) / (2 * ARC_RADIUS) / 3, flight);
    void animate(values.x, targetX, flight).then(landed);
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
    if (!topValues) return;
    const motion = prefersReducedMotion() ? { duration: 0 } : settle;
    void animate(topValues.x, HOLD_X, motion);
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
    fly(card, "left", () => commit(gameId, "would_not_play", reason, reasonText));
  }

  function choose(choice: VoteChoice, fromDrag = false) {
    if (!card || busy.current || holding) return;
    if (choice === "would_play" && wouldPlayBlocked) {
      refuseWouldPlay(!fromDrag);
      return;
    }
    const gameId = card.game.id;
    if (choice === "would_not_play") {
      hold(gameId);
      return;
    }
    fly(card, choice === "would_play" ? "right" : "down", () => commit(gameId, choice));
  }

  function onDragEnd(info: PanInfo) {
    if (busy.current || holding) return;
    const { offset, velocity } = info;
    const down = offset.y > Math.abs(offset.x) && (offset.y >= SWIPE_THRESHOLD || (velocity.y > FLICK_VELOCITY && offset.y > SWIPE_THRESHOLD / 3));
    const sideways =
      Math.abs(offset.x) >= SWIPE_THRESHOLD ||
      (Math.abs(velocity.x) > FLICK_VELOCITY && Math.abs(offset.x) > SWIPE_THRESHOLD / 3);
    if (down) choose("neutral", true);
    else if (sideways && offset.x < 0) choose("would_not_play", true);
    else if (sideways && offset.x > 0) choose("would_play", true);
    else springBack(topValues);
  }

  if (!clubId || (!shown && !done)) return null;

  const { position, total } = quickVotingPosition(round, cards.length);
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
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={motionTokens.fade}
                  className="fixed inset-y-0 left-0 z-[200] flex w-screen flex-col items-center text-label outline-none [padding:env(safe-area-inset-top)_env(safe-area-inset-right)_env(safe-area-inset-bottom)_env(safe-area-inset-left)]"
                >
                  <header className="flex h-14 w-full max-w-xl shrink-0 items-center gap-3 px-4">
                    <DialogPrimitive.Close asChild>
                      <IconButton label="Fechar" variant="glass">
                        <X />
                      </IconButton>
                    </DialogPrimitive.Close>
                    <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-center text-headline">
                      {votingProgressLabels.quickVoting}
                    </DialogPrimitive.Title>
                    <p
                      className={cn("tabular w-11 text-right text-subhead text-label-2", !card && "invisible")}
                      aria-label={`Jogo ${position} de ${total}`}
                    >
                      {position} de {total}
                    </p>
                  </header>
                  {card ? (
                    <>
                      <div className="grid w-full flex-1 place-items-center px-6 py-4">
                        <div className="relative aspect-[63/88]" style={{ width: CARD_WIDTH }}>
                          {[
                            ...flights.map((entry, index) => (
                              <DeckCard
                                key={entry.values.key}
                                item={entry.item}
                                depth={-1}
                                layer={STACK_DEPTH + 1 + index}
                                values={entry.values}
                              />
                            )),
                            ...stack.map((item, depth) => (
                              <DeckCard
                                key={valuesFor(item.game.id).key}
                                item={item}
                                depth={depth}
                                layer={STACK_DEPTH - depth}
                                values={valuesFor(item.game.id)}
                                draggable={depth === 0 && !holding}
                                onDragEnd={onDragEnd}
                              />
                            )),
                          ]}
                        </div>
                      </div>
                      <motion.div style={lean} className="w-full max-w-md shrink-0 px-4 pb-5">
                        <VoteButtons deck value={null} wouldPlayBlocked={wouldPlayBlocked} onChange={(choice) => choose(choice)} />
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
      <VoteReasonDialog
        open={holding && visible}
        onOpenChange={(next) => {
          if (!next) release();
        }}
        onConfirm={confirmNo}
      />
    </>
  );
}

function downLean(dx: number, dy: number) {
  return Math.max(0, Math.min(1, (dy - Math.abs(dx) * 0.6) / SWIPE_THRESHOLD));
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
  depth,
  layer,
  values,
  draggable = false,
  onDragEnd,
}: {
  item: RankingItem;
  depth: number;
  layer: number;
  values: CardValues;
  draggable?: boolean;
  onDragEnd?: (info: PanInfo) => void;
}) {
  const { game } = item;
  const top = depth === 0;
  const flying = depth < 0;
  const place = STACK[Math.max(0, Math.min(depth, STACK.length - 1))];
  const rotate = useTransform(values.x, (value) => (value / ARC_RADIUS) * (180 / Math.PI));
  const leanNo = useTransform(values.x, [-SWIPE_THRESHOLD, 0], [1, 0]);
  const leanYes = useTransform(values.x, [0, SWIPE_THRESHOLD], [0, 1]);
  const leanDown = useTransform([values.x, values.y], ([dx, dy]: number[]) => downLean(dx, dy));
  const foilX = useTransform(values.x, (value) => value * -0.45);
  const foilY = useTransform(values.y, (value) => value * -0.3);
  const dragged = useRef(false);
  const screenshot = cardScreenshot(game);
  const cover = usableCover(game.image_url);
  const fullArt = !screenshot && Boolean(cover);
  const facts = gameCardFacts(game);
  const foil = <motion.div aria-hidden style={{ x: foilX, y: foilY }} className="deck-foil" />;

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (dragged.current || !top) event.preventDefault();
    dragged.current = false;
  }

  const title = (
    <h3 className="font-display line-clamp-2 min-w-0 flex-1 text-headline leading-tight text-label [overflow-wrap:anywhere]">{game.title}</h3>
  );
  const year = facts.year ? <span className="tabular shrink-0 text-subhead font-semibold text-label-2">{facts.year}</span> : null;
  const tags = facts.genres.length > 0 && (
    <ul className="flex flex-wrap gap-1.5" aria-label="Gêneros">
      {facts.genres.map((genre) => (
        <li key={genre} className="deck-card-tag rounded-full px-2 py-0.5 text-caption1 font-medium">
          {genre}
        </li>
      ))}
    </ul>
  );
  const platforms = facts.platforms.length > 0 && (
    <p className="flex min-w-0 items-center gap-2 text-footnote text-label">
      <Gamepad2 aria-hidden className="size-4 shrink-0 text-label-2" />
      <span className="min-w-0 truncate">{facts.platforms.join(" · ")}</span>
      {facts.morePlatforms > 0 && <span className="tabular shrink-0 text-label-2">+{facts.morePlatforms}</span>}
    </p>
  );
  const hours = facts.hours ? (
    <p className="flex items-center gap-2 text-footnote text-label">
      <Clock3 aria-hidden className="size-4 shrink-0 text-label-2" />
      <span className="flex-1">Duração</span>
      <span className="tabular font-semibold">~{Math.round(facts.hours)} h</span>
    </p>
  ) : null;
  const details = tags || platforms || hours;

  return (
    <motion.div
      initial={depth > 0 ? { ...STACK[STACK.length - 1], scale: 0.84, opacity: 0 } : false}
      animate={{ ...place, opacity: 1 }}
      transition={prefersReducedMotion() ? { duration: 0 } : settle}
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
        }}
        onDragStart={() => {
          dragged.current = true;
        }}
        onDragEnd={(_event, info) => onDragEnd?.(info)}
        style={{ x: values.x, y: values.y, rotate, opacity: values.fade, transformOrigin: "50% 100%" }}
        className={cn(
          "deck-card relative h-full touch-none select-none rounded-[20px] p-[6px]",
          top && "cursor-grab active:cursor-grabbing",
        )}
      >
        {fullArt ? (
          <div className="deck-card-face relative flex h-full flex-col justify-between overflow-hidden rounded-[15px]">
            <div className="deck-card-art absolute inset-0 overflow-hidden rounded-[15px]">
              <GameCover src={cover ?? undefined} alt="" draggable={false} loading="eager" decoding="async" className="pointer-events-none size-full object-cover" />
              {foil}
            </div>
            <div className="deck-card-plate relative m-2 flex items-start gap-3 rounded-[11px] px-3 py-2">
              {title}
              {year}
            </div>
            {details && (
              <div className="deck-card-plate relative m-2 space-y-2 rounded-[11px] px-3 py-2.5">
                {tags}
                {platforms}
                {hours}
              </div>
            )}
          </div>
        ) : (
          <div className="deck-card-face flex h-full flex-col overflow-hidden rounded-[15px]">
            <div className="flex items-start gap-3 px-3 pb-2 pt-2.5">
              {title}
              {year}
            </div>
            <div className={cn("deck-card-art relative mx-2 overflow-hidden rounded-[9px] bg-fill-3", details ? "aspect-[4/3] flex-[1_0_auto]" : "flex-1")}>
              {screenshot ? (
                <img src={screenshot} alt="" draggable={false} decoding="async" className="pointer-events-none size-full object-cover" />
              ) : (
                <span aria-hidden className="grid size-full place-items-center bg-[radial-gradient(circle_at_30%_20%,color-mix(in_srgb,var(--accent)_38%,transparent),transparent_70%)] font-display text-[96px] font-black text-label-3">
                  {game.title.trim().charAt(0).toUpperCase()}
                </span>
              )}
              {foil}
            </div>
            {details && (
              <div className="flex shrink-0 flex-col gap-2.5 px-3 pb-3.5 pt-3">
                {tags}
                {platforms && <div className="border-t border-separator pt-2.5">{platforms}</div>}
                {hours && <div className="border-t border-separator pt-2.5">{hours}</div>}
              </div>
            )}
          </div>
        )}
        <motion.div
          aria-hidden
          initial={false}
          animate={{ opacity: DIM[Math.max(0, Math.min(depth, DIM.length - 1))] }}
          transition={motionTokens.fade}
          className="pointer-events-none absolute inset-[6px] rounded-[15px] bg-bg"
        />
        <Link
          href={`/jogos/${game.id}`}
          draggable={false}
          onClick={onClick}
          aria-label={game.title}
          tabIndex={top ? undefined : -1}
          className="absolute inset-0 z-[5] rounded-[20px] outline-none [-webkit-touch-callout:none] focus-visible:shadow-[inset_0_0_0_3px_var(--accent)]"
        />
        {(top || flying) && (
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
