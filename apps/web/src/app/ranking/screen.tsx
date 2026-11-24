"use client";
import { useClub } from "@/components/club-provider";

import { useEffect, useMemo, useState } from "react";
import Link from "@/components/app-link";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { Check, Crown, Ellipsis, History, Library, Plus, Search, ThumbsDown, ThumbsUp, Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { apiFetch } from "@/lib/api-client";
import { fetchRankingData, usedWouldPlayVotes } from "@/lib/data";
import { readJsonResponse } from "@/lib/user-errors";
import {
  ACTIVE_RANKING_FORMULA,
  compareRankingItems,
  legacyPlaytimePoints,
  legacyRankingScore,
  preferenceRankingScore,
} from "@/lib/ranking";
import type { Game, RankingItem, VoteChoice, VoteParticipant, VoteReason } from "@/lib/types";
import { cn, formatCycle, shiftMonth } from "@/lib/utils";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "@/components/app-provider";
import { PreferenceParticipantsDialog } from "@/components/preference-participants-dialog";
import { useUrlDialog } from "@/hooks/use-url-state";
import { ClubGameAdminDialog } from "@/components/club-game-admin-dialog";
import { CustomGameBadge } from "@/components/custom-game/custom-game-badge";
import { CustomGameSheet } from "@/components/custom-game/custom-game-sheet";
import { searchCustomGames, withCustomGames } from "@/lib/custom-games";
import { VoteReasonDialog } from "@/components/vote-reason-dialog";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/form";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Page, PageHeader } from "@/components/ui/page";
import { Poster } from "@/components/ui/poster";
import { SearchField } from "@/components/ui/search-field";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useQuietOptimistic } from "@/components/ui/optimistic";
import { useToast } from "@/components/ui/toast";

const preferenceOptions = [
  { value: "would_not_play", label: "Não", tone: "tone-negative", Icon: ThumbsDown },
  { value: "would_play", label: "Jogaria", tone: "tone-positive", Icon: ThumbsUp },
] as const;

type RankingView = "ranking" | "recent";
const PAGE_SIZE = 20;

function AnimatedPoints({ value }: { value: number }) {
  const motionValue = useMotionValue(value);
  const springValue = useSpring(motionValue, { stiffness: 270, damping: 24, mass: 0.5 });
  const display = useTransform(springValue, (latest) =>
    latest.toFixed(ACTIVE_RANKING_FORMULA === "legacy" ? 1 : 0),
  );
  useEffect(() => {
    motionValue.set(value);
  }, [motionValue, value]);
  return (
    <motion.span className="tabular inline-block" aria-label={`${value} pontos`}>
      {display}
    </motion.span>
  );
}

/**
 * O par "Não" / "Jogaria" de um jogo: cada botão mostra quantas pessoas escolheram e fica marcado
 * (cor + peso + `aria-pressed`) quando é a minha escolha. Tocar de novo desfaz.
 */
function PreferenceButtons({
  value,
  counts,
  disabled,
  wouldPlayBlocked = false,
  onChange,
  className,
}: {
  value: VoteChoice | null;
  counts?: Record<VoteChoice, number>;
  disabled?: boolean;
  /** The member has no "Jogaria" vote left (they can still pick "Não"). */
  wouldPlayBlocked?: boolean;
  onChange: (choice: VoteChoice) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-2 gap-2", className)}>
      {preferenceOptions.map((option) => {
        const active = value === option.value;
        const blocked = option.value === "would_play" && wouldPlayBlocked && !active;
        const count = counts?.[option.value];
        return (
          <button
            key={option.value}
            type="button"
            disabled={disabled || blocked}
            title={blocked ? "Você já usou todos os seus votos “Jogaria” neste ciclo." : undefined}
            aria-label={count === undefined ? option.label : `${option.label}: ${count} ${count === 1 ? "voto" : "votos"}`}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-button px-3 text-subhead transition-colors duration-150 press:scale-[0.97] coarse:h-11",
              option.tone,
              active ? "tone-soft tone-text font-semibold" : "bg-fill-3 text-label-2 hover:bg-fill-2 hover:text-label",
              blocked && "opacity-40",
              disabled && "pointer-events-none",
            )}
          >
            <option.Icon aria-hidden className={cn("size-4 shrink-0", active && "fill-current/20")} />
            <span className="truncate">{option.label}</span>
            {count !== undefined && <span className="tabular opacity-80">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Colocação: os três primeiros ganham uma medalha discreta; o número é sempre o sinal principal. */
function Placement({ value }: { value: number }) {
  return (
    <span
      aria-label={`${value}º lugar`}
      className={cn(
        "tabular grid size-7 shrink-0 place-items-center rounded-full text-footnote",
        value === 1 && "bg-[color-mix(in_srgb,var(--yellow)_34%,transparent)] font-semibold text-label",
        value === 2 && "bg-fill font-semibold text-label",
        value === 3 && "bg-[color-mix(in_srgb,var(--orange)_30%,transparent)] font-semibold text-label",
        value > 3 && "text-label-2",
      )}
    >
      {value}
    </span>
  );
}

function RankingSkeleton() {
  return (
    <div className="card divide-y divide-separator overflow-hidden" aria-label="Carregando ranking">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="space-y-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Skeleton className="size-7 rounded-full" />
            <Skeleton className="aspect-[3/4] w-12 rounded-[8px]" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
          <Skeleton className="h-10 w-full rounded-button coarse:h-11" />
        </div>
      ))}
    </div>
  );
}

function RankingRow({
  item,
  placement,
  historical,
  wouldPlayBlocked,
  onChoose,
  onAddToMyGames,
  customClubId,
}: {
  item: RankingItem;
  /** The club, when this is one of its custom games (the ranking rows carry no custom marker). */
  customClubId?: string | null;
  /** Colocação no ranking; `null` na visão por data. */
  placement: number | null;
  historical: boolean;
  wouldPlayBlocked: boolean;
  onChoose: (choice: VoteChoice) => void;
  onAddToMyGames: () => void;
}) {
  const { isAdmin } = useApp();
  const adminDialog = useUrlDialog("club-game", { item: item.game.id });
  const hasMenu = !historical || isAdmin;
  return (
    <li
      data-my-choice={item.myChoice || undefined}
      className="px-4 py-3 sm:flex sm:items-center sm:gap-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {placement !== null && <Placement value={placement} />}
        <Link href={`/jogos/${item.game.id}`} tabIndex={-1} aria-hidden className="shrink-0">
          <Poster thumb src={item.game.image_url} title={item.game.title} className="w-12" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link href={`/jogos/${item.game.id}`} className="line-clamp-2 text-headline text-label [overflow-wrap:anywhere]">
            {item.game.title}
          </Link>
          {customClubId && <CustomGameBadge compact game={{ custom_club_id: customClubId }} className="mt-1" />}
          <PreferenceParticipantsDialog id={item.game.id} profiles={item.choiceProfiles}>
            {(openAt) => (
              <button
                type="button"
                onClick={() => openAt(item.choiceCounts.would_play ? "would_play" : "would_not_play")}
                aria-label={`${item.totalPoints} pontos, ${item.votesCount} ${item.votesCount === 1 ? "voto" : "votos"}. Ver quem votou`}
                className="hit mt-0.5 flex max-w-full items-center gap-1 text-footnote text-label-2 transition-colors hover:text-label"
              >
                <strong className="font-semibold text-label">
                  <AnimatedPoints value={item.totalPoints} /> pts
                </strong>
                <span aria-hidden>·</span>
                <span className="truncate">
                  {item.votesCount} {item.votesCount === 1 ? "voto" : "votos"}
                </span>
              </button>
            )}
          </PreferenceParticipantsDialog>
        </div>
        {hasMenu && (
          <Menu>
            <MenuTrigger asChild>
              <IconButton label={`Opções de ${item.game.title}`} variant="plain" size="sm" className="-mr-1.5">
                <Ellipsis />
              </IconButton>
            </MenuTrigger>
            <MenuContent>
              {!historical && (
                <MenuItem
                  disabled={item.inBacklog}
                  onSelect={onAddToMyGames}
                  icon={item.inBacklog ? <Check /> : <Library />}
                >
                  {item.inBacklog ? "Já está em Meus Jogos" : "Adicionar a Meus Jogos"}
                </MenuItem>
              )}
              {isAdmin && (
                <MenuItem onSelect={() => adminDialog.show()} icon={<Crown />}>
                  Definir como jogo do clube
                </MenuItem>
              )}
            </MenuContent>
          </Menu>
        )}
      </div>
      <PreferenceButtons
        value={item.myChoice}
        counts={item.choiceCounts}
        disabled={historical}
        wouldPlayBlocked={wouldPlayBlocked}
        onChange={onChoose}
        className="mt-3 sm:mt-0 sm:w-64 sm:shrink-0"
      />
      {isAdmin && <ClubGameAdminDialog game={item.game} variant="none" />}
    </li>
  );
}

function leaderOf(items: readonly RankingItem[]) {
  return [...items].sort(compareRankingItems)[0]?.game.id || null;
}

function emptyChoiceProfiles(): Record<VoteChoice, VoteParticipant[]> {
  return { would_play: [], would_not_play: [] };
}

function friendlyDay(value: string) {
  const date = new Date(value);
  const today = new Date();
  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  ).getTime();
  const day = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
  if (day === start) return "Hoje";
  if (day === start - 86_400_000) return "Ontem";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "long",
    year: date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  }).format(date);
}

export function RankingScreen() {
  const { clubId, club } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const {
    user,
    profile,
    isDemo,
    isAdmin,
    selectedMonth: chosenMonth,
    isHistorical: chosenIsHistorical,
    activeCycle,
    clubRevision,
    cycles,
    voteLimit,
  } = useApp();
  // The voting page is the open vote (for the cycle after the active one), whatever cycle was looked at
  // last; only a club with no open cycle shows the last result.
  const selectedMonth = activeCycle?.month ?? chosenMonth;
  const isHistorical = activeCycle ? false : chosenIsHistorical;
  const voteMonth = shiftMonth(selectedMonth, 1);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const toast = useToast();
  const optimistic = useQuietOptimistic();
  const [rankingSearch, setRankingSearch] = useState("");
  const [rankingView, setRankingView] = usePersistentState<RankingView>(
    "ranking:view",
    "ranking",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Game[]>([]);
  const [searchError, setSearchError] = useState("");
  // The query of the last finished search (offers a custom game when nothing matched it).
  const [searchedQuery, setSearchedQuery] = useState("");
  const [customSheetOpen, setCustomSheetOpen] = useState(false);
  // This club's custom games, to mark them in the ranking.
  const [customIds, setCustomIds] = useState<ReadonlySet<string>>(() => new Set());
  const [reasonTarget, setReasonTarget] = useState<{
    item?: RankingItem;
    game?: Game;
  } | null>(null);
  const [rankingParent, enableListAnimation] = useAutoAnimate<HTMLUListElement>({
    duration: 220,
    easing: "cubic-bezier(.22, 1, .36, 1)",
  });

  useEffect(() => {
    if (!clubId || isDemo) return;
    let alive = true;
    void supabase
      .from("games")
      .select("id")
      .eq("custom_club_id", clubId)
      .then(({ data }) => {
        if (alive && data) setCustomIds(new Set(data.map((row: { id: string }) => row.id)));
      });
    return () => {
      alive = false;
    };
  }, [clubId, clubRevision, isDemo, supabase]);

  const noCycleYet = Boolean(clubId) && cycles.length === 0;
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
    Boolean(user) && !noCycleYet,
    // Trocar de ciclo mantém a lista anterior (esmaecida e sem toque) até a nova chegar: nada de skeleton.
    { revision: clubRevision, keepPrevious: true },
  );
  const ranking = useMemo(() => rankingQuery.data || [], [rankingQuery.data]);
  const usedVotes = usedWouldPlayVotes(ranking);
  const wouldPlayBlocked =
    !isHistorical && voteLimit !== null && usedVotes >= voteLimit;
  const voteDialog = useUrlDialog("vote-game");
  const rankingPlacements = useMemo(() => {
    const placements = new Map<string, number>();
    let lastScore: number | null = null;
    let placement = 0;
    [...ranking].sort(compareRankingItems).forEach((item) => {
      if (lastScore === null || item.totalPoints !== lastScore) placement += 1;
      placements.set(item.game.id, placement);
      lastScore = item.totalPoints;
    });
    return placements;
  }, [ranking]);
  const filteredRanking = useMemo(() => {
    const normalizedSearch = rankingSearch
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR");
    const matches = normalizedSearch
      ? ranking.filter((item) =>
          [
            item.game.title,
            ...(item.game.genres || []),
            ...(item.game.platforms || []),
          ].some((value) =>
            value
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .toLocaleLowerCase("pt-BR")
              .includes(normalizedSearch),
          ),
        )
      : [...ranking];
    return rankingView === "recent"
      ? matches.sort(
          (a, b) =>
            b.addedAt.localeCompare(a.addedAt) || compareRankingItems(a, b),
        )
      : matches.sort(compareRankingItems);
  }, [ranking, rankingSearch, rankingView]);
  const sections = useMemo(() => {
    const visible = filteredRanking.slice(0, limit);
    if (rankingView !== "recent") return [{ key: "ranking", label: null as string | null, items: visible }];
    const groups = new Map<string, RankingItem[]>();
    visible.forEach((item) => {
      const key = item.addedAt.slice(0, 10);
      groups.set(key, [...(groups.get(key) || []), item]);
    });
    return Array.from(groups, ([key, items]) => ({
      key,
      label: friendlyDay(items[0].addedAt) as string | null,
      items,
    }));
  }, [filteredRanking, limit, rankingView]);

  function notifyRankingLeader(
    previousLeaderId: string | null,
    leaderId: string | null,
  ) {
    void apiFetch("/api/push/ranking-leader", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clubId, voteMonth, previousLeaderId, leaderId }),
    }).catch(() => {});
  }

  function notifyVotingThreshold(gameId: string) {
    void apiFetch("/api/push/voting-threshold", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clubId, action: "vote-saved", voteMonth, gameId }),
    }).catch(() => {});
  }

  function changedItem(
    item: RankingItem,
    choice: VoteChoice | null,
    reason?: VoteReason | null,
    reasonText?: string | null,
  ): RankingItem {
    const me: VoteParticipant = {
      ...(profile || { id: user!.id, name: "Você", avatar_url: null }),
      reason: choice === "would_not_play" ? reason : null,
      reasonText: choice === "would_not_play" ? reasonText : null,
    };
    const choiceProfiles = Object.fromEntries(
      preferenceOptions.map((option) => [
        option.value,
        item.choiceProfiles[option.value].filter(
          (person) => person.id !== user!.id,
        ),
      ]),
    ) as Record<VoteChoice, VoteParticipant[]>;
    if (choice) choiceProfiles[choice] = [...choiceProfiles[choice], me];
    const choiceCounts = Object.fromEntries(
      preferenceOptions.map((option) => [
        option.value,
        choiceProfiles[option.value].length,
      ]),
    ) as Record<VoteChoice, number>;
    const voters = preferenceOptions.flatMap(
      (option) => choiceProfiles[option.value],
    );
    const legacyTotalPoints = legacyRankingScore(
      item.game,
      voters.length,
      item.completedCount,
    );
    return {
      ...item,
      choiceProfiles,
      choiceCounts,
      myChoice: choice,
      myReason: choice === "would_not_play" ? reason : null,
      myReasonText: choice === "would_not_play" ? reasonText : null,
      voters,
      votesCount: voters.length,
      votedByMe: choice !== null,
      legacyTotalPoints,
      totalPoints:
        ACTIVE_RANKING_FORMULA === "legacy"
          ? legacyTotalPoints
          : preferenceRankingScore(choiceCounts),
    };
  }

  async function setPreference(
    item: RankingItem,
    choice: VoteChoice | null,
    reason?: VoteReason | null,
    reasonText?: string | null,
  ) {
    if (isHistorical) return;
    const previous = ranking;
    const previousRow = ranking.find((row) => row.game.id === item.game.id);
    // Functional, per-game updates: a concurrent change to another game is never undone.
    const applyChange = (current: RankingItem[] | undefined) =>
      (current || [])
        .map((row) =>
          row.game.id === item.game.id
            ? changedItem(row, choice, reason, reasonText)
            : row,
        )
        .filter((row) => row.votesCount > 0)
        .sort(compareRankingItems);
    const revertChange = (current: RankingItem[] | undefined) => {
      const others = (current || []).filter(
        (row) => row.game.id !== item.game.id,
      );
      return (previousRow ? [...others, previousRow] : others).sort(
        compareRankingItems,
      );
    };
    const next = applyChange(ranking);
    // Tirar o voto pode tirar o jogo da lista: o toast devolve o voto anterior.
    const offerUndo = () => {
      if (choice || !previousRow?.myChoice) return;
      const restored = previousRow.myChoice;
      toast.show({
        message: `Voto removido de ${item.game.title}`,
        undo: () => {
          if (isDemo) {
            rankingQuery.setData(revertChange);
            return;
          }
          void optimistic(
            () => rankingQuery.setData(revertChange),
            () => rankingQuery.setData(applyChange),
            () =>
              supabase.from("votes").upsert(
                {
                  user_id: user!.id,
                  game_id: item.game.id,
                  vote_month: voteMonth,
                  choice: restored,
                  reason: restored === "would_not_play" ? previousRow.myReason : null,
                  reason_text: restored === "would_not_play" ? previousRow.myReasonText : null,
                },
                { onConflict: "user_id,game_id,vote_month" },
              ),
          );
        },
      });
    };
    if (isDemo) {
      rankingQuery.setData(applyChange);
      offerUndo();
      return;
    }
    const request = choice
      ? supabase.from("votes").upsert(
          {
            user_id: user!.id,
            game_id: item.game.id,
            vote_month: voteMonth,
            choice,
            reason: choice === "would_not_play" ? reason : null,
            reason_text: choice === "would_not_play" ? reasonText : null,
          },
          { onConflict: "user_id,game_id,vote_month" },
        )
      : supabase
          .from("votes")
          .delete()
          .eq("user_id", user!.id)
          .eq("game_id", item.game.id)
          .eq("vote_month", voteMonth);
    const saved = await optimistic(
      () => rankingQuery.setData(applyChange),
      () => rankingQuery.setData(revertChange),
      () => request,
    );
    if (saved) {
      offerUndo();
      notifyRankingLeader(leaderOf(previous), leaderOf(next));
      // Only a new vote can add a game to the pool. A changed vote keeps its
      // created_at, so the route would still see this user as the first voter.
      if (choice && !item.myChoice) notifyVotingThreshold(item.game.id);
    }
  }

  async function searchGames(event: React.FormEvent) {
    event.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setSearchError("");
    if (isDemo) {
      const normalized = searchQuery.toLocaleLowerCase("pt-BR");
      const { demoGames } = await import("@/lib/demo-data");
      setResults(
        demoGames.filter((game) =>
          game.title.toLocaleLowerCase("pt-BR").includes(normalized),
        ),
      );
      setSearching(false);
      return;
    }
    try {
      // The club's own custom games come first; a failure there never hides the catalog.
      const [custom, catalog] = await Promise.all([
        clubId ? searchCustomGames(supabase, searchQuery, [clubId]).catch(() => []) : Promise.resolve([]),
        readJsonResponse<Game[]>(
          apiFetch(`/api/search?q=${encodeURIComponent(searchQuery)}`),
          "Não foi possível buscar jogos. Tente novamente.",
        ),
      ]);
      setResults(withCustomGames(custom, catalog));
      setSearchedQuery(searchQuery.trim());
    } catch (value) {
      setSearchError(
        value instanceof Error
          ? value.message
          : "Não foi possível buscar jogos.",
      );
    } finally {
      setSearching(false);
    }
  }

  async function chooseSearchGame(
    game: Game,
    choice: VoteChoice,
    reason?: VoteReason | null,
    reasonText?: string | null,
  ) {
    const existing = ranking.find((item) => item.game.id === game.id);
    if (existing) {
      await setPreference(existing, choice, reason, reasonText);
      return;
    }
    const choiceProfiles = emptyChoiceProfiles();
    choiceProfiles[choice] = [
      {
        ...(profile || { id: user!.id, name: "Você", avatar_url: null }),
        reason: choice === "would_not_play" ? reason : null,
        reasonText: choice === "would_not_play" ? reasonText : null,
      },
    ];
    const choiceCounts = {
      would_play: 0,
      would_not_play: 0,
      [choice]: 1,
    } as Record<VoteChoice, number>;
    const legacyTotalPoints = legacyRankingScore(game, 1, 0);
    const item: RankingItem = {
      game,
      addedAt: new Date().toISOString(),
      choiceCounts,
      choiceProfiles,
      myChoice: choice,
      myReason: reason || null,
      myReasonText: reasonText || null,
      votesCount: 1,
      completedCount: 0,
      voters: choiceProfiles[choice],
      completedBy: [],
      playtimePoints: legacyPlaytimePoints(game.duration_hours),
      ratingMultiplier: Number(game.average_rating ?? 50) / 100,
      totalPoints:
        ACTIVE_RANKING_FORMULA === "legacy"
          ? legacyTotalPoints
          : preferenceRankingScore(choiceCounts),
      legacyTotalPoints,
      votedByMe: true,
      completedByMe: false,
      inBacklog: false,
    };
    const next = [...ranking, item].sort(compareRankingItems);
    const addItem = (current: RankingItem[] | undefined) =>
      [...(current || []).filter((row) => row.game.id !== game.id), item].sort(
        compareRankingItems,
      );
    const removeItem = (current: RankingItem[] | undefined) =>
      (current || []).filter((row) => row.game.id !== game.id);
    if (isDemo) {
      rankingQuery.setData(addItem);
      toast.show({ message: `${game.title} entrou na votação` });
      return;
    }
    const saved = await optimistic(
      () => rankingQuery.setData(addItem),
      () => rankingQuery.setData(removeItem),
      () =>
        supabase.from("votes").upsert(
          {
            user_id: user!.id,
            game_id: game.id,
            vote_month: voteMonth,
            choice,
            reason: choice === "would_not_play" ? reason : null,
            reason_text: choice === "would_not_play" ? reasonText : null,
          },
          { onConflict: "user_id,game_id,vote_month" },
        ),
    );
    if (saved) {
      toast.show({ message: `${game.title} entrou na votação` });
      notifyRankingLeader(leaderOf(ranking), leaderOf(next));
      notifyVotingThreshold(game.id);
    }
  }

  function choose(item: RankingItem, choice: VoteChoice) {
    if (choice === "would_not_play") {
      if (item.myChoice === choice) void setPreference(item, null);
      else setReasonTarget({ item });
      return;
    }
    void setPreference(item, item.myChoice === choice ? null : choice);
  }

  function chooseSearch(game: Game, choice: VoteChoice) {
    const existing = ranking.find((row) => row.game.id === game.id);
    if (choice === "would_not_play") {
      if (existing?.myChoice === choice) void setPreference(existing, null);
      else setReasonTarget({ game, item: existing });
      return;
    }
    if (existing)
      void setPreference(
        existing,
        existing.myChoice === choice ? null : choice,
      );
    else void chooseSearchGame(game, choice);
  }

  async function addToMyGames(item: RankingItem) {
    if (item.inBacklog || isHistorical) return;
    const setInBacklog =
      (inBacklog: boolean) => (current: RankingItem[] | undefined) =>
        (current || []).map((row) =>
          row.game.id === item.game.id ? { ...row, inBacklog } : row,
        );
    const undo = () => {
      if (isDemo) {
        rankingQuery.setData(setInBacklog(false));
        return;
      }
      void optimistic(
        () => rankingQuery.setData(setInBacklog(false)),
        () => rankingQuery.setData(setInBacklog(true)),
        () => supabase.from("backlogs").delete().eq("user_id", user!.id).eq("game_id", item.game.id),
      );
    };
    const saved = isDemo
      ? (rankingQuery.setData(setInBacklog(true)), true)
      : await optimistic(
          () => rankingQuery.setData(setInBacklog(true)),
          () => rankingQuery.setData(setInBacklog(false)),
          () =>
            supabase
              .from("backlogs")
              .upsert({ user_id: user!.id, game_id: item.game.id }, { onConflict: "user_id,game_id" }),
        );
    if (saved) toast.show({ message: "Adicionado a Meus Jogos", undo });
  }

  const loading = !noCycleYet && rankingQuery.data === undefined && rankingQuery.status === "loading";
  const stale = rankingQuery.isPlaceholder;
  // A animação da lista é para a reordenação por voto. Enquanto outro ciclo carrega ela fica desligada, para a
  // lista nova entrar de uma vez (sem as linhas antigas saindo e as novas surgindo do nada).
  useEffect(() => {
    if (stale) {
      enableListAnimation(false);
      return;
    }
    // Religa só depois que a lista nova já está no DOM (o observador da animação roda após este efeito).
    const timer = window.setTimeout(() => enableListAnimation(true), 300);
    return () => window.clearTimeout(timer);
  }, [enableListAnimation, stale]);
  const cycleLabel = formatCycle(cycles, selectedMonth);
  return (
    <Page>
      <PageHeader
        title="Votação"
        back={club ? `/c/${club.slug}` : undefined}
        backLabel={club?.name}
        subtitle={
          noCycleYet
            ? "O clube ainda não começou o primeiro ciclo"
            : isHistorical
              ? `Resultado preservado de ${cycleLabel}`
              : "Para o próximo ciclo do clube"
        }
        trailing={
          !isHistorical &&
          !noCycleYet && (
            <Button size="sm" className="h-9 px-4" onClick={() => voteDialog.show()} aria-label="Adicionar jogo à votação">
              <Plus aria-hidden />
              Adicionar
            </Button>
          )
        }
      />

      {isHistorical && !noCycleYet && (
        <p className="flex items-center gap-2 text-subhead text-label-2">
          <History aria-hidden className="size-4 shrink-0" />
          Ciclo encerrado: os votos não podem mais ser alterados.
        </p>
      )}

      {!isHistorical && voteLimit !== null && !noCycleYet && (
        // Duas linhas de altura fixa: nada pula quando os votos chegam nem quando o limite é atingido.
        <div role="status" className={cn("min-h-[2.375rem]", (!rankingQuery.data || stale) && "invisible")}>
          <p className="flex items-center gap-2.5 text-subhead text-label">
            <span aria-hidden className="flex gap-1">
              {Array.from({ length: Math.min(voteLimit, 10) }).map((_, index) => (
                <span
                  key={index}
                  className={cn("size-2 rounded-full", index < usedVotes ? "tone-positive bg-[var(--tone)]" : "bg-fill")}
                />
              ))}
            </span>
            {Math.min(usedVotes, voteLimit)} de {voteLimit} votos “Jogaria” usados
          </p>
          <p className={cn("truncate text-footnote", wouldPlayBlocked ? "tone-warning tone-text font-medium" : "text-label-2")}>
            {wouldPlayBlocked
              ? "Remova um “Jogaria” para votar em outro."
              : "“Não” não gasta voto."}
          </p>
        </div>
      )}

      {!noCycleYet && !(rankingQuery.data && !ranking.length) && (
        <div className="space-y-3">
          <SearchField
            label="Buscar na votação"
            placeholder="Buscar na votação"
            value={rankingSearch}
            onValueChange={(value) => {
              setRankingSearch(value);
              setLimit(PAGE_SIZE);
            }}
          />
          <Segmented
            label="Ordem da lista"
            value={rankingView}
            onChange={(value) => {
              setRankingView(value);
              setLimit(PAGE_SIZE);
            }}
            options={[
              { value: "ranking", label: "Ranking" },
              { value: "recent", label: "Recém-adicionados" },
            ]}
            className="flex w-full"
          />
        </div>
      )}

      <div className="min-h-[50svh]">
        {noCycleYet ? (
          <EmptyState
            icon={<Trophy />}
            title={isAdmin ? "Escolha o primeiro jogo do clube" : "O clube ainda não começou"}
            message={
              isAdmin
                ? "Abra um jogo no catálogo e toque em “Gerenciar jogo do clube” para iniciar o primeiro ciclo. A votação abre logo depois."
                : "Quando um administrador escolher o primeiro jogo, a votação abre aqui."
            }
            action={isAdmin && club && <ButtonLink href={`/c/${club.slug}/jogos`}>Abrir catálogo</ButtonLink>}
          />
        ) : rankingQuery.status === "error" ? (
          <EmptyState
            icon={<Trophy />}
            title="Não foi possível carregar o ranking"
            action={
              <Button variant="tinted" onClick={() => void rankingQuery.refresh()}>
                Tentar novamente
              </Button>
            }
          />
        ) : (
          <DelayedSkeleton loading={loading} fallback={<RankingSkeleton />}>
            {!ranking.length ? (
              <EmptyState
                icon={<Trophy />}
                title="A votação está vazia"
                message={isHistorical ? "Ninguém votou neste ciclo." : "Adicione o primeiro jogo para o clube votar."}
                action={
                  !isHistorical && (
                    <Button onClick={() => voteDialog.show()}>
                      <Plus aria-hidden />
                      Adicionar jogo
                    </Button>
                  )
                }
              />
            ) : !filteredRanking.length ? (
              <EmptyState icon={<Search />} title="Nenhum jogo encontrado" message="Confira o nome ou limpe a busca." />
            ) : (
              <div
                aria-busy={stale || undefined}
                className={cn("space-y-6 transition-opacity duration-200", stale && "pointer-events-none opacity-50")}
              >
                {sections.map((section) => (
                  <section key={section.key} className="min-w-0">
                    {section.label && (
                      <h2 className="mb-1.5 px-4 text-footnote font-medium uppercase tracking-wide text-label-2">
                        {section.label}
                      </h2>
                    )}
                    {/* A chave por ciclo troca a lista de uma vez; a animação fica só para a reordenação por voto. */}
                    <div key={selectedMonth} className="card overflow-hidden">
                      <ul
                        ref={section.key === "ranking" ? rankingParent : undefined}
                        className="divide-y divide-separator"
                      >
                        {section.items.map((item) => (
                          <RankingRow
                            key={item.game.id}
                            item={item}
                            placement={
                              rankingView === "ranking" ? rankingPlacements.get(item.game.id) || null : null
                            }
                            historical={isHistorical}
                            wouldPlayBlocked={wouldPlayBlocked}
                            onChoose={(choice) => choose(item, choice)}
                            onAddToMyGames={() => void addToMyGames(item)}
                            customClubId={customIds.has(item.game.id) ? clubId : null}
                          />
                        ))}
                      </ul>
                    </div>
                  </section>
                ))}
                {filteredRanking.length > limit && (
                  <Button variant="gray" block onClick={() => setLimit((value) => value + PAGE_SIZE)}>
                    Mostrar mais ({filteredRanking.length - limit})
                  </Button>
                )}
              </div>
            )}
          </DelayedSkeleton>
        )}
      </div>

      <Sheet
        open={voteDialog.open}
        onOpenChange={(open) => (open ? voteDialog.show() : voteDialog.close())}
        title="Adicionar jogo à votação"
      >
        <form onSubmit={searchGames} className="flex gap-2 pt-1">
          <SearchField
            autoFocus
            label="Nome do jogo"
            placeholder="Nome do jogo"
            value={searchQuery}
            onValueChange={setSearchQuery}
            containerClassName="flex-1"
          />
          <Button type="submit" loading={searching} disabled={!searchQuery.trim()}>
            Buscar
          </Button>
        </form>
        <div className="mt-4 min-h-64">
          {searching ? (
            <DelayedSkeleton
              loading
              fallback={
                <div className="space-y-3">
                  {Array.from({ length: 3 }).map((_, index) => (
                    <Skeleton key={index} className="h-28 w-full rounded-card" />
                  ))}
                </div>
              }
            />
          ) : searchError ? (
            <Notice tone="error">{searchError}</Notice>
          ) : results.length ? (
            <div className="card overflow-hidden">
              <ul className="divide-y divide-separator">
                {results.map((game) => {
                  const existing = ranking.find((item) => item.game.id === game.id);
                  return (
                    <li key={game.id} className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <Poster thumb src={game.image_url} title={game.title} className="w-12" />
                        <div className="min-w-0">
                          <div className="line-clamp-2 text-headline text-label">{game.title}</div>
                          <CustomGameBadge compact game={game} className="mt-1" />
                          {(game.release_year || game.duration_hours) && (
                            <div className="mt-0.5 text-footnote text-label-2">
                              {[game.release_year, game.duration_hours ? `${game.duration_hours} h` : null]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          )}
                        </div>
                      </div>
                      <PreferenceButtons
                        className="mt-3"
                        value={existing?.myChoice || null}
                        wouldPlayBlocked={wouldPlayBlocked}
                        onChange={(choice) => chooseSearch(game, choice)}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <EmptyState
              compact
              icon={<Search />}
              title={searchedQuery ? "Nenhum jogo encontrado" : "Busque pelo nome do jogo"}
              message={
                searchedQuery
                  ? "O catálogo ainda não tem este jogo. Adicione-o só para o clube."
                  : "Seu voto coloca o jogo na votação do clube."
              }
            />
          )}
          {searchedQuery && !searching && !isDemo && club && (
            <div className="mt-4 text-center">
              {results.length > 0 && <p className="mb-2 text-footnote text-label-2">Não achou o jogo?</p>}
              <Button
                block
                variant={results.length ? "gray" : "filled"}
                className="h-auto min-h-11 whitespace-normal py-2.5"
                onClick={() => setCustomSheetOpen(true)}
              >
                <Plus aria-hidden className="size-4" />
                Adicionar jogo personalizado ao clube
              </Button>
            </div>
          )}
        </div>
      </Sheet>

      <CustomGameSheet
        open={customSheetOpen}
        onOpenChange={setCustomSheetOpen}
        clubs={club ? [club] : []}
        initialTitle={searchedQuery}
        onSaved={(game) => {
          setCustomIds((current) => new Set([...current, game.id]));
          setResults((current) => withCustomGames([game], current));
        }}
      />

      <VoteReasonDialog
        open={Boolean(reasonTarget)}
        initialReason={reasonTarget?.item?.myReason}
        initialText={reasonTarget?.item?.myReasonText}
        onOpenChange={(open) => {
          if (!open) setReasonTarget(null);
        }}
        onConfirm={(reason, reasonText) => {
          const target = reasonTarget;
          setReasonTarget(null);
          if (target?.item) void setPreference(target.item, "would_not_play", reason, reasonText);
          else if (target?.game) void chooseSearchGame(target.game, "would_not_play", reason, reasonText);
        }}
      />
    </Page>
  );
}
