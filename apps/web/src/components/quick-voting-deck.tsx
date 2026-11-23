"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "./app-link";
import { motion } from "motion/react";
import { Minus, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { gameCoverUrl } from "@clube-do-jogo/domain";
import type { RankingItem, VoteChoice } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import { fetchRankingData, usedWouldPlayVotes } from "@/lib/data";
import { isVoteLimitError } from "@/lib/club-errors";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { useClub } from "./club-provider";
import { shiftMonth } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";

const CARD_LIMIT = 8;
const SWIPE_THRESHOLD = 90;
/** Coming back to the app after this long refreshes the deck's ranking data. */
const STALE_AFTER_HIDDEN_MS = 60_000;

function newestUnvotedGames(items: readonly RankingItem[]) {
  return [...items]
    .filter((item) => !item.votedByMe)
    .sort((left, right) => right.addedAt.localeCompare(left.addedAt))
    .slice(0, CARD_LIMIT);
}

function readIds(storage: "local" | "session", key: string): string[] {
  try {
    const raw = (
      storage === "local" ? window.localStorage : window.sessionStorage
    ).getItem(key);
    const value = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function writeIds(storage: "local" | "session", key: string, ids: string[]) {
  try {
    (storage === "local" ? window.localStorage : window.sessionStorage).setItem(
      key,
      JSON.stringify(ids.slice(-200)),
    );
  } catch {
    // Storage unavailable (private mode): the deck just asks again next time.
  }
}

export function QuickVotingDeck() {
  // Votes belong to a club: the deck only exists inside one (/c/<slug>/...).
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const {
    user,
    isDemo,
    selectedMonth,
    isHistorical,
    clubRevision,
    runOptimistic,
    voteLimit,
  } = useApp();
  const voteMonth = shiftMonth(selectedMonth, 1);
  const dismissedKey = `quick-deck-dismissed:${clubId}:${voteMonth}`;
  const neutralKey = `quick-deck-neutral:${clubId}:${voteMonth}`;
  const [reviewedGameIds, setReviewedGameIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Games the member already dismissed (close button) or answered "Neutro" for this vote
  // month. Read once per club/month; the deck reopens only for games added after that.
  const [hiddenIds, setHiddenIds] = useState<{
    key: string;
    dismissed: ReadonlySet<string>;
    neutral: ReadonlySet<string>;
  } | null>(null);
  // "Jogaria" votes saved from the deck that the cached ranking may not include yet.
  const [deckWouldPlay, setDeckWouldPlay] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const pendingRefresh = useRef(false);
  const enabled = Boolean(user) && Boolean(clubId) && !isHistorical;
  const rankingQuery = useStaleQuery(
    // Same key as the ranking page: both read and update one cache entry.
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
      setHiddenIds({
        key: dismissedKey,
        dismissed: new Set(readIds("session", dismissedKey)),
        neutral: new Set(readIds("local", neutralKey)),
      }),
    );
  }, [dismissedKey, enabled, neutralKey]);

  const hidden = hiddenIds?.key === dismissedKey ? hiddenIds : null;
  const candidates = useMemo(
    () =>
      newestUnvotedGames(rankingQuery.data || []).filter(
        (item) => !hidden?.neutral.has(item.game.id),
      ),
    [hidden, rankingQuery.data],
  );
  const cards = useMemo(
    () => candidates.filter((item) => !reviewedGameIds.has(item.game.id)),
    [candidates, reviewedGameIds],
  );
  // Closed earlier in this session: stay closed unless a game was added since then.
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

  // Returning to the app after a while refreshes the data; it never reopens a closed deck.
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

  // Votes cast here are reflected in the shared ranking once the deck is done.
  useEffect(() => {
    if (card || !pendingRefresh.current) return;
    pendingRefresh.current = false;
    void refreshRanking();
  }, [card, refreshRanking]);

  // One "opened" signal per club and vote month while the deck is showing (not per card).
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

  function close() {
    const ids = [
      ...(hidden ? Array.from(hidden.dismissed) : []),
      ...cards.map((item) => item.game.id),
    ];
    writeIds("session", dismissedKey, ids);
    setHiddenIds({
      key: dismissedKey,
      dismissed: new Set(ids),
      neutral: hidden?.neutral || new Set(),
    });
  }

  function choose(choice: VoteChoice | null) {
    if (choice === "would_play" && wouldPlayBlocked) return;
    const gameId = current.game.id;
    review(gameId);
    if (!choice) {
      // "Neutro" stores nothing on the server; remember it so the card is not asked again.
      const neutral = [...(hidden ? Array.from(hidden.neutral) : []), gameId];
      writeIds("local", neutralKey, neutral);
      setHiddenIds({
        key: dismissedKey,
        dismissed: hidden?.dismissed || new Set(),
        neutral: new Set(neutral),
      });
      return;
    }
    if (isDemo) return;
    let limitReached = false;
    void runOptimistic(
      "Salvando escolha…",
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
        // At the vote cap the card is skipped (the toast explains why); otherwise it comes back.
        if (!limitReached) restore(gameId);
      },
      async () => {
        const result = await supabase.from("votes").upsert(
          {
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
        if (!result.error) pendingRefresh.current = true;
        return result;
      },
    );
  }

  const position = reviewedGameIds.size + 1;
  const total = reviewedGameIds.size + cards.length;

  return (
    <div
      className="fixed inset-0 z-[300] grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-voting-title"
    >
      <section className="relative w-full max-w-sm rounded-[28px] border border-white/10 bg-zinc-950 p-5 shadow-[0_28px_90px_rgba(0,0,0,.66)] sm:p-6">
        <button
          type="button"
          onClick={close}
          aria-label="Fechar votação rápida"
          className="absolute right-3 top-3 z-20 grid size-9 place-items-center rounded-full bg-white/5 text-zinc-400 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          <X className="size-4" />
        </button>
        <p className="text-[10px] font-black uppercase tracking-[.18em] text-violet-300">
          Votação rápida
        </p>
        <h2
          id="quick-voting-title"
          className="mt-1 pr-10 text-xl font-black tracking-tight text-zinc-50"
        >
          Qual jogo você quer no clube?
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
          Deslize para votar ou toque na capa para saber mais.
        </p>

        <motion.article
          key={card.game.id}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.84}
          onDragEnd={(_event, info) => {
            if (info.offset.x >= SWIPE_THRESHOLD) choose("would_play");
            else if (info.offset.x <= -SWIPE_THRESHOLD)
              choose("would_not_play");
          }}
          className="mt-5 touch-pan-y overflow-hidden rounded-2xl border border-white/10 bg-white/[.035] shadow-xl shadow-black/30"
        >
          <Link
            href={`/jogos/${card.game.id}`}
            onClick={close}
            className="group relative block aspect-[16/10] overflow-hidden bg-zinc-900"
          >
            <img
              src={gameCoverUrl(card.game.image_url)}
              alt={`Capa de ${card.game.title}`}
              className="size-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
            <span className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-extrabold text-white">
              Toque para saber mais
            </span>
          </Link>
          <div className="p-4">
            <h3 className="text-lg font-black text-zinc-100">
              {card.game.title}
            </h3>
            <p className="mt-1 text-xs font-semibold text-zinc-500">
              {[
                card.game.release_year,
                card.game.duration_hours
                  ? `${card.game.duration_hours} h`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </motion.article>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <VoteButton
            label="Não"
            icon={<ThumbsDown className="size-4" />}
            tone="text-red-300"
            onClick={() => choose("would_not_play")}
          />
          <VoteButton
            label="Neutro"
            icon={<Minus className="size-4" />}
            tone="text-zinc-300"
            onClick={() => choose(null)}
          />
          <VoteButton
            label="Jogaria"
            icon={<ThumbsUp className="size-4" />}
            tone="text-emerald-300"
            disabled={wouldPlayBlocked}
            onClick={() => choose("would_play")}
          />
        </div>
        {voteLimit !== null && (
          <p
            className={`mt-3 text-center text-[11px] font-semibold ${wouldPlayBlocked ? "text-amber-200/90" : "text-zinc-500"}`}
          >
            {wouldPlayBlocked
              ? `Você já usou seus ${voteLimit} votos “Jogaria” neste ciclo. Remova um no ranking para escolher outro jogo.`
              : `${Math.min(usedVotes, voteLimit)} de ${voteLimit} votos “Jogaria” usados`}
          </p>
        )}
        <p className="mt-4 text-center text-[10px] font-black uppercase tracking-[.16em] text-zinc-600">
          {position} de {total}
        </p>
      </section>
    </div>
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
      className={`flex h-14 flex-col items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[.035] text-[10px] font-black transition hover:bg-white/[.08] active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-40 ${tone}`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
