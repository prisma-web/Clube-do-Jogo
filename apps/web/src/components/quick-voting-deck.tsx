"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useUrlParams } from "@/hooks/use-url-state";
import { isClubHome } from "@/lib/sections";
import Link from "./app-link";
import { motion } from "motion/react";
import type { VoteChoice } from "@/lib/types";
import { pendingVotingItems, votesLocked, votingProgressLabels } from "@clube-do-jogo/domain";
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

const SWIPE_THRESHOLD = 90;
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
  const [reviewedGameIds, setReviewedGameIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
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
  const [votedOnce, setVotedOnce] = useState<{ key: string; ids: ReadonlySet<string> }>({
    key: dismissedKey,
    ids: new Set(),
  });
  useEffect(() => {
    const voted = (rankingQuery.data || []).filter((item) => item.votedByMe).map((item) => item.game.id);
    queueMicrotask(() =>
      setVotedOnce((current) => {
        const known = current.key === dismissedKey ? current.ids : new Set<string>();
        if (current.key === dismissedKey && voted.every((id) => known.has(id))) return current;
        return { key: dismissedKey, ids: new Set([...known, ...voted]) };
      }),
    );
  }, [dismissedKey, rankingQuery.data]);
  const cards = useMemo(
    () =>
      pendingVotingItems(rankingQuery.data || [], [
        ...reviewedGameIds,
        ...(votedOnce.key === dismissedKey ? votedOnce.ids : []),
      ]),
    [dismissedKey, rankingQuery.data, reviewedGameIds, votedOnce],
  );
  useEffect(() => {
    if (!enabled) return;
    return onQuickVotingRequest(() => {
      writeIds(dismissedKey, []);
      setHiddenIds({ key: dismissedKey, dismissed: new Set() });
      setReviewedGameIds(new Set());
      setVotedOnce({
        key: dismissedKey,
        ids: new Set((rankingQuery.data || []).filter((item) => item.votedByMe).map((item) => item.game.id)),
      });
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

  const review = (gameId: string) =>
    setReviewedGameIds((current) => new Set([...current, gameId]));
  const restore = (gameId: string) =>
    setReviewedGameIds((current) => {
      const next = new Set(current);
      next.delete(gameId);
      return next;
    });

  function choose(choice: VoteChoice) {
    if (choice === "would_play" && wouldPlayBlocked) return;
    const gameId = current.game.id;
    review(gameId);
    if (isDemo) return;
    let limitReached = false;
    void optimistic(
      () => {
        if (choice === "would_play")
          setDeckWouldPlay((current) => new Set([...current, gameId]));
      },
      () => {
        if (choice === "would_play")
          setDeckWouldPlay((current) => {
            const next = new Set(current);
            next.delete(gameId);
            return next;
          });
        if (!limitReached) restore(gameId);
      },
      async () => {
        const result = await supabase.from("votes").upsert(
          {
            club_id: clubId!,
            user_id: user!.id,
            game_id: gameId,
            vote_month: voteMonth,
            choice,
            reason: null,
            reason_text: null,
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

  const position = reviewedGameIds.size + 1;
  const total = reviewedGameIds.size + cards.length;

  const facts = [current.game.release_year, current.game.duration_hours ? `${current.game.duration_hours} h` : null].filter(
    Boolean,
  );
  return (
    <Sheet
      open={visible}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={votingProgressLabels.quickVoting}
      className="sm:w-[min(24rem,calc(100vw-2rem))]"
    >
        <motion.div
          key={current.game.id}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.84}
          onDragEnd={(_event, info) => {
            if (info.offset.x >= SWIPE_THRESHOLD) choose("would_play");
            else if (info.offset.x <= -SWIPE_THRESHOLD) choose("would_not_play");
          }}
          className="card flex touch-pan-y items-center gap-4 p-3"
        >
          <Link href={`/jogos/${current.game.id}`} onClick={close} className="shrink-0" aria-label={`Abrir ${current.game.title}`}>
            <Poster eager src={current.game.image_url} title={current.game.title} className="w-28" />
          </Link>
          <div className="min-w-0 flex-1">
            <h3 className="font-display line-clamp-3 text-title3 text-label [overflow-wrap:anywhere]">
              {current.game.title}
            </h3>
            {facts.length > 0 && <p className="tabular mt-1 text-subhead text-label-2">{facts.join(" · ")}</p>}
            <Link
              href={`/jogos/${current.game.id}`}
              onClick={close}
              className="mt-1 inline-flex min-h-11 items-center text-subhead font-medium text-accent-text"
            >
              Saber mais
            </Link>
          </div>
        </motion.div>

        <VoteButtons tinted value={null} wouldPlayBlocked={wouldPlayBlocked} onChange={choose} className="mt-4" />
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
  );
}
