"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AnimatePresence, animate, motion, useMotionValue, useTransform, type MotionValue, type PanInfo } from "motion/react";
import { CircleCheck, Info, X } from "lucide-react";
import { useUrlParams } from "@/hooks/use-url-state";
import { isClubHome } from "@/lib/sections";
import Link from "./app-link";
import type { RankingItem, VoteChoice, VoteReason } from "@/lib/types";
import {
  answerQuickVotingGame,
  quickVotingCards,
  quickVotingPosition,
  quickVotingSession,
  quickVotingWouldPlayInFlight,
  recordServerVotes,
  restartQuickVoting,
  sessionForKey,
  undoQuickVotingAnswer,
  voteChoiceLabels,
  votesLocked,
  votingProgressLabels,
} from "@clube-do-jogo/domain";
import { useVotePrivacy } from "@/hooks/use-vote-privacy";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { createClient } from "@/lib/supabase/client";
import { fetchRankingData, usedWouldPlayVotes } from "@/lib/data";
import { onQuickVotingRequest, saveQuickVote } from "@/lib/quick-voting";
import { isVoteLimitError } from "@/lib/club-errors";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { useClub } from "./club-provider";
import { shiftMonth } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import { useQuietOptimistic } from "./ui/optimistic";
import { Poster } from "./ui/poster";
import { Button, IconButton } from "./ui/button";
import { VoteButtons } from "@/components/vote-buttons";
import { VoteReasonDialog } from "@/components/vote-reason-dialog";
import { motionTokens, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

const SWIPE_THRESHOLD = 100;
const FLICK_VELOCITY = 600;
const ARC_RADIUS = 720;
const HOLD_X = -120;
const STACK_DEPTH = 3;
const STACK = [
  { x: 0, y: 0, rotate: 0, scale: 1 },
  { x: -8, y: 12, rotate: -3.5, scale: 0.95 },
  { x: 10, y: 22, rotate: 4, scale: 0.9 },
] as const;
const DIM = [0, 0.38, 0.6] as const;
const settle = { type: "spring", visualDuration: 0.36, bounce: 0.2 } as const;
const STALE_AFTER_HIDDEN_MS = 60_000;
const CARD_WIDTH = "min(calc(100vw - 56px), 340px, calc((100dvh - 290px) * 63 / 88))";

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

export function QuickVotingDeck() {
  const { clubId: routeClubId } = useClub();
  const tab = useUrlParams().get("aba");
  const onVotingPage = isClubHome(usePathname()) && tab === "votacao";
  const clubId = onVotingPage ? routeClubId : null;
  const supabase = useMemo(() => createClient(clubId), [clubId]);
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
  const [storedSession, setSession] = useState(() => quickVotingSession(dismissedKey));
  const session = sessionForKey(storedSession, dismissedKey);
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

  useEffect(() => {
    if (!enabled) return;
    queueMicrotask(() =>
      setHiddenIds({ key: dismissedKey, dismissed: new Set(readIds(dismissedKey)) }),
    );
  }, [dismissedKey, enabled]);

  const hidden = hiddenIds?.key === dismissedKey ? hiddenIds : null;
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    const items = rankingQuery.data || [];
    queueMicrotask(() =>
      setSession((current) => {
        const scoped = sessionForKey(current, dismissedKey);
        const next = recordServerVotes(scoped, items);
        return next === scoped && scoped === current ? current : next;
      }),
    );
  }, [dismissedKey, rankingQuery.data]);
  const [held, setHeld] = useState<string | null>(null);
  const cards = useMemo(
    () => quickVotingCards(session, rankingQuery.data || [], { held }),
    [held, rankingQuery.data, session],
  );
  useEffect(() => {
    if (!enabled) return;
    return onQuickVotingRequest(() => {
      writeIds(dismissedKey, []);
      setHiddenIds({ key: dismissedKey, dismissed: new Set() });
      setFinished(false);
      setSession((current) =>
        restartQuickVoting(sessionForKey(current, dismissedKey), rankingQuery.data || []),
      );
      void refreshRanking();
    });
  }, [dismissedKey, enabled, rankingQuery.data, refreshRanking]);

  const dismissed =
    !hidden ||
    (hidden.dismissed.size > 0 &&
      cards.every((item) => hidden.dismissed.has(item.game.id)));
  const card = dismissed || privacyLoading || locked ? undefined : cards[0];
  const cardId = card?.game.id;
  const usedVotes = usedWouldPlayVotes(rankingQuery.data || []) + quickVotingWouldPlayInFlight(session);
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

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const fade = useMotionValue(1);
  const rotate = useTransform(x, (value) => (value / ARC_RADIUS) * (180 / Math.PI));
  const leanNo = useTransform(x, [-SWIPE_THRESHOLD, 0], [1, 0]);
  const leanYes = useTransform(x, [0, SWIPE_THRESHOLD], [0, 1]);
  const leanUp = useTransform([x, y], ([dx, dy]: number[]) =>
    Math.max(0, Math.min(1, (-dy - Math.abs(dx) * 0.6) / SWIPE_THRESHOLD)),
  );
  const sheen = useTransform([x, y], ([dx, dy]: number[]) => `${50 - dx / 5}% ${50 - dy / 5}%`);
  const moving = useRef(false);
  const opener = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!cardId) return;
    moving.current = false;
    x.jump(0);
    y.jump(0);
    fade.jump(1);
  }, [cardId, fade, x, y]);

  function close() {
    const ids = [
      ...(hidden ? Array.from(hidden.dismissed) : []),
      ...cards.map((item) => item.game.id),
    ];
    writeIds(dismissedKey, ids);
    setHiddenIds({ key: dismissedKey, dismissed: new Set(ids) });
    setFinished(false);
    setHeld(null);
  }

  const visible = Boolean(clubId && card && !isHistorical);
  const done = Boolean(clubId && !card && finished && !isHistorical);
  const open = visible || done;
  const [shown, setShown] = useState(card);
  if (visible && card !== shown) setShown(card);
  useBackDismiss(open, close);

  const holding = Boolean(card && held === card.game.id);
  if (held && !holding) setHeld(null);
  const stack = card ? cards.slice(0, STACK_DEPTH) : [];

  function commit(gameId: string, choice: VoteChoice, reason: VoteReason | null = null, reasonText: string | null = null) {
    const last = cards.length <= 1;
    const answer = (saved: boolean) =>
      setSession((scoped) => answerQuickVotingGame(sessionForKey(scoped, dismissedKey), gameId, { saved, choice }));
    if (last) setFinished(true);
    if (isDemo) {
      answer(false);
      return;
    }
    answer(true);
    let limitReached = false;
    void optimistic(
      () => {},
      () =>
        setSession((scoped) =>
          undoQuickVotingAnswer(sessionForKey(scoped, dismissedKey), gameId, { keepReviewed: limitReached }),
        ),
      async () => {
        const result = await saveQuickVote(supabase, {
          clubId: clubId!,
          userId: user!.id,
          gameId,
          voteMonth,
          choice,
          reason,
          reasonText,
        });
        limitReached = isVoteLimitError(result.error);
        if (!result.error) {
          if (deckOpen.current) pendingRefresh.current = true;
          else void refreshRanking();
        }
        return result;
      },
    );
  }

  function leave(direction: "left" | "right" | "up", then: () => void) {
    moving.current = true;
    const landed = () => then();
    if (prefersReducedMotion()) {
      void animate(fade, 0, { duration: 0.18, ease: "easeOut" }).then(landed);
      return;
    }
    const width = window.innerWidth;
    const height = window.innerHeight;
    const flight = { type: "tween", duration: 0.42, ease: [0.3, 0.1, 0.7, 1] } as const;
    if (direction === "up") {
      void animate(x, x.get() * 1.6, flight);
      void animate(y, -height, flight).then(landed);
      return;
    }
    const sign = direction === "right" ? 1 : -1;
    const targetX = sign * (width / 2 + 420);
    void animate(y, y.get() + (targetX * targetX) / (2 * ARC_RADIUS) / 3, flight);
    void animate(x, targetX, flight).then(landed);
  }

  function springBack() {
    const motion = prefersReducedMotion() ? { duration: 0 } : settle;
    void animate(x, 0, motion);
    void animate(y, 0, motion);
  }

  function hold(gameId: string) {
    moving.current = true;
    setHeld(gameId);
    const motion = prefersReducedMotion() ? { duration: 0 } : settle;
    void animate(x, HOLD_X, motion);
    void animate(y, 0, motion);
  }

  function release() {
    setHeld(null);
    moving.current = false;
    springBack();
  }

  function confirmNo(reason: VoteReason, reasonText: string | null) {
    const gameId = held;
    setHeld(null);
    if (!gameId || !card || gameId !== card.game.id) {
      moving.current = false;
      springBack();
      return;
    }
    leave("left", () => commit(gameId, "would_not_play", reason, reasonText));
  }

  function choose(choice: VoteChoice) {
    if (!card || moving.current || holding) return;
    if (choice === "would_play" && wouldPlayBlocked) return;
    const gameId = card.game.id;
    if (choice === "would_not_play") {
      hold(gameId);
      return;
    }
    leave(choice === "would_play" ? "right" : "up", () => commit(gameId, choice));
  }

  function onDragEnd(_event: unknown, info: PanInfo) {
    if (moving.current || holding) return;
    const { offset, velocity } = info;
    const up = -offset.y > Math.abs(offset.x) && (-offset.y >= SWIPE_THRESHOLD || (-velocity.y > FLICK_VELOCITY && -offset.y > SWIPE_THRESHOLD / 3));
    const sideways =
      Math.abs(offset.x) >= SWIPE_THRESHOLD ||
      (Math.abs(velocity.x) > FLICK_VELOCITY && Math.abs(offset.x) > SWIPE_THRESHOLD / 3);
    if (up) choose("neutral");
    else if (sideways && offset.x < 0) choose("would_not_play");
    else if (sideways && offset.x > 0 && !wouldPlayBlocked) choose("would_play");
    else springBack();
  }

  if (!clubId || (!shown && !done)) return null;

  const { position, total } = quickVotingPosition(session, cards.length);
  const lean = { "--lean-no": leanNo, "--lean-yes": leanYes, "--lean-mid": leanUp } as unknown as CSSProperties;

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
                  className="fixed inset-y-0 left-0 z-[200] w-screen bg-[color-mix(in_srgb,var(--bg)_86%,transparent)] backdrop-blur-xl"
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
                  style={lean}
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
                          {stack.map((item, depth) => (
                            <DeckCard
                              key={item.game.id}
                              item={item}
                              depth={depth}
                              draggable={!holding}
                              motion={depth === 0 ? { x, y, rotate, fade, leanNo, leanYes, leanUp, sheen } : undefined}
                              onDragEnd={onDragEnd}
                              onOpen={close}
                            />
                          ))}
                        </div>
                      </div>
                      <div className="w-full max-w-md shrink-0 px-4 pb-4">
                        <VoteButtons deck value={null} wouldPlayBlocked={wouldPlayBlocked} onChange={choose} />
                        <p className="mt-3 min-h-[1.125rem] text-center text-footnote text-label-2">
                          {voteLimit === null
                            ? "Arraste para os lados ou para cima, ou toque num botão."
                            : wouldPlayBlocked
                              ? `Você já usou seus ${voteLimit} votos “Jogaria”. Remova um no ranking para escolher outro jogo.`
                              : `${Math.min(usedVotes, voteLimit)} de ${voteLimit} votos “Jogaria” usados`}
                        </p>
                      </div>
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

type CardMotion = {
  x: MotionValue<number>;
  y: MotionValue<number>;
  rotate: MotionValue<number>;
  fade: MotionValue<number>;
  leanNo: MotionValue<number>;
  leanYes: MotionValue<number>;
  leanUp: MotionValue<number>;
  sheen: MotionValue<string>;
};

function Stamp({ label, tone, opacity, className }: { label: string; tone: string; opacity: MotionValue<number>; className: string }) {
  return (
    <motion.span
      aria-hidden
      style={{ opacity }}
      className={cn(
        "pointer-events-none absolute z-10 rounded-[10px] border-[3px] border-current bg-[color-mix(in_srgb,var(--bg)_35%,transparent)] px-3 py-1 font-display text-title2 font-black uppercase tracking-wider",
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
  draggable,
  motion: values,
  onDragEnd,
  onOpen,
}: {
  item: RankingItem;
  depth: number;
  draggable: boolean;
  motion?: CardMotion;
  onDragEnd: (event: unknown, info: PanInfo) => void;
  onOpen: () => void;
}) {
  const { game } = item;
  const top = depth === 0;
  const art = game.image_url?.trim() || game.screenshot_urls?.find((url) => url.trim()) || null;
  const typeLine = [
    game.release_year,
    game.duration_hours ? `${game.duration_hours} h` : null,
    game.genres?.[0],
  ].filter(Boolean);
  const place = STACK[Math.min(depth, STACK.length - 1)];
  return (
    <motion.div
      initial={depth > 0 ? { ...STACK[STACK.length - 1], scale: 0.84, opacity: 0 } : false}
      animate={{ ...place, opacity: 1 }}
      transition={prefersReducedMotion() ? { duration: 0 } : settle}
      style={{ zIndex: STACK_DEPTH - depth, transformOrigin: "50% 100%" }}
      className="absolute inset-0"
      aria-hidden={top ? undefined : true}
      inert={!top}
    >
      <motion.div
        data-deck-card={top ? "top" : "behind"}
        drag={top && draggable}
        dragMomentum={false}
        onDragEnd={onDragEnd}
        style={values ? { x: values.x, y: values.y, rotate: values.rotate, opacity: values.fade, transformOrigin: "50% 100%" } : undefined}
        className={cn(
          "relative h-full touch-none select-none rounded-[20px] p-[5px] shadow-[0_22px_48px_-16px_rgb(0_0_0/0.6),0_2px_6px_rgb(0_0_0/0.25)]",
          "bg-[linear-gradient(150deg,color-mix(in_srgb,var(--accent)_60%,var(--surface-card)),var(--surface-card)_42%,var(--surface-card)_60%,color-mix(in_srgb,var(--accent)_40%,var(--surface-card)))]",
          top && "cursor-grab active:cursor-grabbing",
        )}
      >
        <div className="relative h-full overflow-hidden rounded-[15px] bg-fill-3">
          {art ? (
            <img src={art} alt="" draggable={false} className="pointer-events-none size-full object-cover" />
          ) : (
            <Poster src={null} title={game.title} className="!aspect-auto size-full" />
          )}
          <motion.div
            aria-hidden
            style={{ backgroundPosition: values?.sheen ?? "50% 50%" }}
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_30%,rgb(255_255_255/0.22)_45%,rgb(255_255_255/0.05)_52%,transparent_62%)] bg-[length:260%_260%] mix-blend-soft-light"
          />
          <div aria-hidden className="pointer-events-none absolute inset-[3px] rounded-[12px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_45%,rgb(255_255_255/0.35))]" />
          <div className="absolute inset-x-2 bottom-2 rounded-[11px] bg-[color-mix(in_srgb,var(--bg)_74%,transparent)] px-3 py-2.5 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_30%,transparent)] backdrop-blur-md">
            <h3 className="font-display line-clamp-2 text-title3 leading-tight text-label [overflow-wrap:anywhere]">{game.title}</h3>
            {typeLine.length > 0 && (
              <p className="tabular mt-1 truncate text-footnote text-label-2">{typeLine.join(" · ")}</p>
            )}
          </div>
          {!top && (
            <motion.div
              aria-hidden
              initial={false}
              animate={{ opacity: DIM[Math.min(depth, DIM.length - 1)] }}
              transition={motionTokens.fade}
              className="pointer-events-none absolute inset-0 bg-bg"
            />
          )}
        </div>
        {top && (
          <>
            <Link
              href={`/jogos/${game.id}`}
              onClick={onOpen}
              draggable={false}
              aria-label={`Saber mais sobre ${game.title}`}
              title="Saber mais"
              className="glass absolute right-3 top-3 z-10 grid size-11 place-items-center rounded-full text-label"
            >
              <Info aria-hidden className="size-5" />
            </Link>
            {values && (
              <>
                <Stamp label={voteChoiceLabels.would_play} tone="tone-positive" opacity={values.leanYes} className="left-5 top-8 -rotate-[14deg]" />
                <Stamp label={voteChoiceLabels.would_not_play} tone="tone-negative" opacity={values.leanNo} className="right-5 top-16 rotate-[14deg]" />
                <Stamp label={voteChoiceLabels.neutral} tone="tone-neutral" opacity={values.leanUp} className="left-1/2 top-[38%] -translate-x-1/2 -rotate-[6deg]" />
              </>
            )}
          </>
        )}
      </motion.div>
    </motion.div>
  );
}
