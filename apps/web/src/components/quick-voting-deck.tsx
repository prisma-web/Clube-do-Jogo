"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import Link from "./app-link";
import { motion } from "motion/react";
import { Minus, ThumbsDown, ThumbsUp, X } from "lucide-react";
import type { RankingItem, VoteChoice } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import { fetchRankingData, usedWouldPlayVotes } from "@/lib/data";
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
  // Votes belong to a club, and the deck only opens on its voting page (/c/<slug>/ranking), never
  // over the club page or anywhere else.
  const { clubId: routeClubId } = useClub();
  const onVotingPage = /^\/c\/[^/]+\/ranking\/?$/.test(usePathname());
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
  // As on the voting page: the open cycle's vote, whatever month was browsed before.
  const selectedMonth = activeCycle?.month ?? chosenMonth;
  const isHistorical = activeCycle ? false : chosenIsHistorical;
  const optimistic = useQuietOptimistic();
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
  // Jogos em que a pessoa já votou nesta visita. Tirar o voto no ranking é uma decisão dela: o baralho não
  // reabre para perguntar de novo sobre esse jogo (só para jogos que entraram depois).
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
  const candidates = useMemo(
    () =>
      newestUnvotedGames(rankingQuery.data || []).filter(
        (item) =>
          !hidden?.neutral.has(item.game.id) &&
          !(votedOnce.key === dismissedKey && votedOnce.ids.has(item.game.id)),
      ),
    [dismissedKey, hidden, rankingQuery.data, votedOnce],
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

  // Votes cast here are reflected in the shared ranking once the deck is done. The last vote usually lands
  // after the deck has already closed, so a vote saved with the deck closed refreshes by itself (below).
  const deckOpen = useRef(false);
  useEffect(() => {
    deckOpen.current = Boolean(card);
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

  // Esc e o Voltar do Android fecham o baralho antes de navegar.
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
  // No body (fora do contexto de empilhamento do shell), para ficar acima de tudo que flutua na tela.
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
          <VoteButton label="Neutro" icon={<Minus aria-hidden className="size-5" />} onClick={() => choose(null)} />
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
  tone?: string;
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
        tone ? `${tone} tone-soft tone-text` : "bg-fill-3 text-label-2 hover:bg-fill-2",
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
