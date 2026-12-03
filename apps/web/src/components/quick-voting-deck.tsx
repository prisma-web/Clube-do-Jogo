"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { useUrlParams } from "@/hooks/use-url-state";
import { isClubHome } from "@/lib/sections";
import Link from "./app-link";
import { motion } from "motion/react";
import { Minus, ThumbsDown, ThumbsUp, X } from "lucide-react";
import type { VoteChoice } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import { fetchRankingData, usedWouldPlayVotes } from "@/lib/data";
import { pendingGames } from "@/lib/quick-voting";
import { isVoteLimitError } from "@/lib/club-errors";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { useClub } from "./club-provider";
import { shiftMonth } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import { useCloseRequest } from "@/hooks/use-close-request";
import { IconButton } from "./ui/button";
import { useQuietOptimistic } from "./ui/optimistic";
import { Poster } from "./ui/poster";
import { cn } from "@/lib/utils";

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
    { revision: clubRevision },
  );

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
      pendingGames(rankingQuery.data || [], [
        ...reviewedGameIds,
        ...(votedOnce.key === dismissedKey ? votedOnce.ids : []),
      ]),
    [dismissedKey, rankingQuery.data, reviewedGameIds, votedOnce],
  );
  const dismissed =
    !hidden ||
    (hidden.dismissed.size > 0 &&
      cards.every((item) => hidden.dismissed.has(item.game.id)));
  const card = dismissed ? undefined : cards[0];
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

  const refreshRanking = rankingQuery.refresh;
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
  useCloseRequest(visible, close);

  if (!clubId || !card || isHistorical) return null;
  const current = card;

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

  const facts = [card.game.release_year, card.game.duration_hours ? `${card.game.duration_hours} h` : null].filter(
    Boolean,
  );
  return createPortal(
    <div
      className="ui-scrim fixed inset-0 z-[300] flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-voting-title"
      data-state="open"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section
        data-state="open"
        className="ui-sheet relative w-full max-w-sm rounded-t-sheet bg-bg px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 text-label shadow-[var(--glass-shadow-lg)] sm:rounded-sheet sm:pt-5"
      >
        <div aria-hidden className="mx-auto mb-2 h-1.5 w-9 rounded-full bg-fill sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="quick-voting-title" className="text-headline text-label">
              Votação rápida
            </h2>
          </div>
          <IconButton label="Fechar votação rápida" size="sm" onClick={close}>
            <X />
          </IconButton>
        </div>

        <motion.div
          key={card.game.id}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.84}
          onDragEnd={(_event, info) => {
            if (info.offset.x >= SWIPE_THRESHOLD) choose("would_play");
            else if (info.offset.x <= -SWIPE_THRESHOLD) choose("would_not_play");
          }}
          className="card mt-4 flex touch-pan-y items-center gap-4 p-3"
        >
          <Link href={`/jogos/${card.game.id}`} onClick={close} className="shrink-0" aria-label={`Abrir ${card.game.title}`}>
            <Poster eager src={card.game.image_url} title={card.game.title} className="w-28" />
          </Link>
          <div className="min-w-0 flex-1">
            <h3 className="font-display line-clamp-3 text-title3 text-label [overflow-wrap:anywhere]">
              {card.game.title}
            </h3>
            {facts.length > 0 && <p className="tabular mt-1 text-subhead text-label-2">{facts.join(" · ")}</p>}
            <Link
              href={`/jogos/${card.game.id}`}
              onClick={close}
              className="mt-1 inline-flex min-h-11 items-center text-subhead font-medium text-accent-text"
            >
              Saber mais
            </Link>
          </div>
        </motion.div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <VoteButton
            label="Não"
            icon={<ThumbsDown aria-hidden className="size-5" />}
            tone="tone-negative"
            onClick={() => choose("would_not_play")}
          />
          <VoteButton
            label="Neutro"
            icon={<Minus aria-hidden className="size-5" />}
            tone="tone-neutral"
            onClick={() => choose("neutral")}
          />
          <VoteButton
            label="Jogaria"
            icon={<ThumbsUp aria-hidden className="size-5" />}
            tone="tone-positive"
            disabled={wouldPlayBlocked}
            onClick={() => choose("would_play")}
          />
        </div>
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
      </section>
    </div>,
    document.body,
  );
}

function VoteButton({
  label,
  icon,
  tone,
  disabled = false,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  tone: string;
  disabled?: boolean;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex h-14 flex-col items-center justify-center gap-0.5 rounded-card text-footnote font-medium transition-colors press:scale-[0.96] disabled:pointer-events-none disabled:opacity-40",
        tone,
        "tone-soft tone-text",
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
