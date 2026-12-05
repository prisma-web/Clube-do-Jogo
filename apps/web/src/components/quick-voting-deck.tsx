"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { useUrlParams } from "@/hooks/use-url-state";
import { isClubHome } from "@/lib/sections";
import Link from "./app-link";
import { animate, motion, useMotionValue, useTransform, type PanInfo } from "motion/react";
import type { RankingItem, VoteChoice, VoteReason } from "@/lib/types";
import {
  answerQuickVotingGame,
  quickVotingCards,
  quickVotingPosition,
  quickVotingSession,
  recordServerVotes,
  restartQuickVoting,
  sessionForKey,
  undoQuickVotingAnswer,
  votesLocked,
  votingProgressLabels,
} from "@clube-do-jogo/domain";
import { useVotePrivacy } from "@/hooks/use-vote-privacy";
import { createClient } from "@/lib/supabase/client";
import { fetchRankingData, usedWouldPlayVotes } from "@/lib/data";
import { onQuickVotingRequest } from "@/lib/quick-voting";
import { isVoteLimitError } from "@/lib/club-errors";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { useClub } from "./club-provider";
import { shiftMonth } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import { useQuietOptimistic } from "./ui/optimistic";
import { Poster } from "./ui/poster";
import { Sheet } from "./ui/sheet";
import { VoteButtons } from "@/components/vote-buttons";
import { VoteReasonDialog } from "@/components/vote-reason-dialog";
import { motionTokens, prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

const SWIPE_THRESHOLD = 90;
const FLICK_VELOCITY = 500;
const ARC_RADIUS = 640;
const HOLD_X = -128;
const FLING_X = 560;
const STACK_DEPTH = 3;
const STACK = [
  { scale: 1, y: 0 },
  { scale: 0.94, y: 12 },
  { scale: 0.88, y: 24 },
] as const;
const DIM = [0, 0.32, 0.56] as const;
const settle = { type: "spring", visualDuration: 0.34, bounce: 0.18 } as const;
const STALE_AFTER_HIDDEN_MS = 60_000;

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
  const [deckWouldPlay, setDeckWouldPlay] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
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
  const cards = useMemo(
    () => quickVotingCards(session, rankingQuery.data || []),
    [rankingQuery.data, session],
  );
  useEffect(() => {
    if (!enabled) return;
    return onQuickVotingRequest(() => {
      writeIds(dismissedKey, []);
      setHiddenIds({ key: dismissedKey, dismissed: new Set() });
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
  const usedVotes =
    usedWouldPlayVotes(rankingQuery.data || []) +
    Array.from(deckWouldPlay).filter(
      (gameId) =>
        !rankingQuery.data?.some(
          (item) => item.game.id === gameId && item.myChoice === "would_play",
        ),
    ).length;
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
  const fade = useMotionValue(1);
  const rotate = useTransform(x, (value) => (value / ARC_RADIUS) * (180 / Math.PI));
  const arc = useTransform(x, (value) => (value * value) / (2 * ARC_RADIUS));
  const leanNo = useTransform(x, [-SWIPE_THRESHOLD, 0], [1, 0]);
  const leanYes = useTransform(x, [0, SWIPE_THRESHOLD], [0, 1]);
  const moving = useRef(false);
  const [held, setHeld] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!cardId) return;
    moving.current = false;
    x.jump(0);
    fade.jump(1);
  }, [cardId, fade, x]);

  function close() {
    const ids = [
      ...(hidden ? Array.from(hidden.dismissed) : []),
      ...cards.map((item) => item.game.id),
    ];
    writeIds(dismissedKey, ids);
    setHiddenIds({ key: dismissedKey, dismissed: new Set(ids) });
  }

  const visible = Boolean(clubId && card && !isHistorical);
  const [shown, setShown] = useState(card);
  if (visible && card !== shown) setShown(card);

  if (!clubId || !shown) return null;
  const current = shown;
  const holding = held === current.game.id;
  const stack = card ? cards.slice(0, STACK_DEPTH) : [current];

  function commit(gameId: string, choice: VoteChoice, reason: VoteReason | null = null, reasonText: string | null = null) {
    const answer = (saved: boolean) =>
      setSession((scoped) => answerQuickVotingGame(sessionForKey(scoped, dismissedKey), gameId, { saved }));
    if (isDemo) {
      answer(false);
      return;
    }
    answer(true);
    let limitReached = false;
    void optimistic(
      () => {
        if (choice === "would_play")
          setDeckWouldPlay((ids) => new Set([...ids, gameId]));
      },
      () => {
        if (choice === "would_play")
          setDeckWouldPlay((ids) => {
            const next = new Set(ids);
            next.delete(gameId);
            return next;
          });
        setSession((scoped) =>
          undoQuickVotingAnswer(sessionForKey(scoped, dismissedKey), gameId, { keepReviewed: limitReached }),
        );
      },
      async () => {
        const result = await supabase.from("votes").upsert(
          {
            club_id: clubId!,
            user_id: user!.id,
            game_id: gameId,
            vote_month: voteMonth,
            choice,
            reason,
            reason_text: reasonText,
          },
          { onConflict: "user_id,game_id,vote_month" },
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

  function leave(direction: -1 | 0 | 1, then: () => void) {
    moving.current = true;
    const reduce = prefersReducedMotion() || direction === 0;
    const flight = reduce
      ? animate(fade, 0, { duration: 0.18, ease: "easeOut" })
      : animate(x, direction * FLING_X, { type: "tween", duration: 0.34, ease: [0.4, 0, 0.9, 0.6] });
    void flight.then(then);
  }

  function springBack() {
    void animate(x, 0, prefersReducedMotion() ? { duration: 0 } : settle);
  }

  function hold(gameId: string) {
    moving.current = true;
    setHeld(gameId);
    void animate(x, HOLD_X, prefersReducedMotion() ? { duration: 0 } : settle);
  }

  function release() {
    setHeld(null);
    moving.current = false;
    springBack();
  }

  function confirmNo(reason: VoteReason, reasonText: string | null) {
    const gameId = held;
    setHeld(null);
    if (!gameId || gameId !== current.game.id) return;
    leave(-1, () => commit(gameId, "would_not_play", reason, reasonText));
  }

  function choose(choice: VoteChoice) {
    if (moving.current || holding) return;
    if (choice === "would_play" && wouldPlayBlocked) return;
    const gameId = current.game.id;
    if (choice === "would_not_play") {
      hold(gameId);
      return;
    }
    leave(choice === "would_play" ? 1 : 0, () => commit(gameId, choice));
  }

  function onDragEnd(_event: unknown, info: PanInfo) {
    if (moving.current || holding) return;
    const flick = Math.abs(info.velocity.x) > FLICK_VELOCITY && Math.abs(info.offset.x) > SWIPE_THRESHOLD / 3;
    const past = Math.abs(info.offset.x) >= SWIPE_THRESHOLD || flick;
    const direction = Math.sign(info.offset.x);
    if (past && direction < 0) choose("would_not_play");
    else if (past && direction > 0 && !wouldPlayBlocked) choose("would_play");
    else springBack();
  }

  const { position, total } = quickVotingPosition(session, cards.length);
  const lean = { "--lean-no": leanNo, "--lean-yes": leanYes } as unknown as CSSProperties;

  return (
    <>
      <Sheet
        open={visible}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={votingProgressLabels.quickVoting}
        className="sm:w-[min(24rem,calc(100vw-2rem))]"
      >
        <motion.div style={lean}>
          <div className="grid pb-6 pt-1">
            {stack.map((item, depth) => (
              <DeckCard
                key={item.game.id}
                item={item}
                depth={depth}
                top={depth === 0}
                dragging={!holding}
                motionStyle={depth === 0 ? { x, rotate, y: arc, opacity: fade } : undefined}
                onDragEnd={onDragEnd}
                onOpen={close}
              />
            ))}
          </div>
          <VoteButtons deck value={null} wouldPlayBlocked={wouldPlayBlocked} onChange={choose} className="mt-3" />
        </motion.div>
        <p className="mt-3 min-h-[1.125rem] text-center text-footnote text-label-2">
          {voteLimit === null
            ? "Deslize o cartão ou toque para votar."
            : wouldPlayBlocked
              ? `Você já usou seus ${voteLimit} votos “Jogaria”. Remova um no ranking para escolher outro jogo.`
              : `${Math.min(usedVotes, voteLimit)} de ${voteLimit} votos “Jogaria” usados`}
        </p>
        <p className="tabular mt-1 text-center text-caption text-label-3" aria-label={`Jogo ${position} de ${total}`}>
          {position} de {total}
        </p>
      </Sheet>
      <VoteReasonDialog
        open={holding && visible}
        onOpenChange={(open) => {
          if (!open) release();
        }}
        onConfirm={confirmNo}
      />
    </>
  );
}

function DeckCard({
  item,
  depth,
  top,
  dragging,
  motionStyle,
  onDragEnd,
  onOpen,
}: {
  item: RankingItem;
  depth: number;
  top: boolean;
  dragging: boolean;
  motionStyle?: Parameters<typeof motion.div>[0]["style"];
  onDragEnd: (event: unknown, info: PanInfo) => void;
  onOpen: () => void;
}) {
  const { game } = item;
  const facts = [game.release_year, game.duration_hours ? `${game.duration_hours} h` : null].filter(Boolean);
  const place = STACK[Math.min(depth, STACK.length - 1)];
  return (
    <motion.div
      initial={depth > 0 ? { scale: 0.82, y: 36, opacity: 0 } : false}
      animate={{ ...place, opacity: 1 }}
      transition={prefersReducedMotion() ? { duration: 0 } : settle}
      style={{ zIndex: STACK_DEPTH - depth, transformOrigin: "50% 100%", gridArea: "1 / 1" }}
      aria-hidden={top ? undefined : true}
      inert={!top}
    >
      <motion.div
        drag={top && dragging ? "x" : false}
        dragMomentum={false}
        onDragEnd={onDragEnd}
        style={{ ...motionStyle, transformOrigin: "50% 100%" }}
        className={cn("card relative flex h-full touch-pan-y items-center gap-4 overflow-hidden p-3", top && "cursor-grab active:cursor-grabbing")}
      >
        <Link href={`/jogos/${game.id}`} onClick={onOpen} draggable={false} className="shrink-0" aria-label={`Abrir ${game.title}`}>
          <Poster eager src={game.image_url} title={game.title} className="w-28" />
        </Link>
        <div className="min-w-0 flex-1">
          <h3 className="font-display line-clamp-3 text-title3 text-label [overflow-wrap:anywhere]">{game.title}</h3>
          {facts.length > 0 && <p className="tabular mt-1 text-subhead text-label-2">{facts.join(" · ")}</p>}
          <Link
            href={`/jogos/${game.id}`}
            onClick={onOpen}
            draggable={false}
            className="mt-1 inline-flex min-h-11 items-center text-subhead font-medium text-accent-text"
          >
            Saber mais
          </Link>
        </div>
        {top ? (
          <div aria-hidden className="vote-deck-edge pointer-events-none absolute inset-0 rounded-[inherit]" />
        ) : (
          <motion.div
            aria-hidden
            initial={false}
            animate={{ opacity: DIM[Math.min(depth, DIM.length - 1)] }}
            transition={motionTokens.fade}
            className="pointer-events-none absolute inset-0 bg-bg"
          />
        )}
      </motion.div>
    </motion.div>
  );
}
