"use client";
import { useClub } from "@/components/club-provider";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/app-link";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { Check, Crown, Ellipsis, Library, Plus, Search, Trophy } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { apiFetch } from "@/lib/api-client";
import { fetchRankingData, usedWouldPlayVotes } from "@/lib/data";
import { motionTokens } from "@/lib/motion";
import { readJsonResponse } from "@/lib/user-errors";
import {
  ACTIVE_RANKING_FORMULA,
  applyMyVote,
  compareRankingItems,
  countChoices,
  emptyChoiceProfiles,
  legacyPlaytimePoints,
  voteChoices,
} from "@/lib/ranking";
import type { Game, RankingItem, VoteChoice, VoteParticipant, VoteReason } from "@/lib/types";
import { cn, formatCycle, shiftMonth } from "@/lib/utils";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { rankingGroups, rankingPointsUnit, takeRankingGroups, type RankingGroup, type RankingView } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { PreferenceParticipantsDialog } from "@/components/preference-participants-dialog";
import { voteChoiceOptions } from "@/components/vote-choice-options";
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
import { AvatarStack } from "@/components/ui/avatar";
import { Poster } from "@/components/ui/poster";
import { SearchField } from "@/components/ui/search-field";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useQuietOptimistic } from "@/components/ui/optimistic";
import { useToast } from "@/components/ui/toast";

const PAGE_SIZE = 20;
const GROUP_LAYOUT = "@2xl:grid @2xl:grid-cols-[5rem_minmax(0,1fr)] @2xl:gap-3";

function Points({ value, className }: { value: number; className?: string }) {
  const motionValue = useMotionValue(value);
  const display = useTransform(motionValue, (latest) =>
    latest.toFixed(ACTIVE_RANKING_FORMULA === "legacy" ? 1 : 0),
  );
  useEffect(() => {
    const running = animate(motionValue, value, motionTokens.disclose);
    return () => running.stop();
  }, [motionValue, value]);
  return (
    <span className={cn("tabular whitespace-nowrap", className)}>
      <motion.span>{display}</motion.span> {rankingPointsUnit(value)}
    </span>
  );
}

function PreferenceButtons({
  value,
  counts,
  closed = false,
  wouldPlayBlocked = false,
  onChange,
  className,
}: {
  value: VoteChoice | null;
  counts?: Record<VoteChoice, number>;
  closed?: boolean;
  wouldPlayBlocked?: boolean;
  onChange: (choice: VoteChoice) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-3 gap-2", className)}>
      {voteChoiceOptions.map((option) => {
        const active = value === option.value;
        const blocked = option.value === "would_play" && wouldPlayBlocked && !active;
        const count = counts?.[option.value];
        return (
          <button
            key={option.value}
            type="button"
            data-choice={option.value}
            disabled={blocked}
            title={blocked ? "Você já usou todos os seus votos “Jogaria” neste ciclo." : undefined}
            aria-label={[
              count === undefined ? option.label : `${option.label}: ${count} ${count === 1 ? "voto" : "votos"}`,
              closed && "Ver quem votou",
            ].filter(Boolean).join(". ")}
            aria-pressed={closed ? undefined : active}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-control transition-[background-color,color,transform] duration-150 press:scale-[0.97]",
              option.tone,
              active ? "tone-soft tone-text" : "bg-fill-4 text-label-2 hover:bg-fill-3 hover:text-label",
            )}
          >
            <span className="flex h-5 items-center gap-1.5">
              <option.Icon aria-hidden className={cn("size-4 shrink-0", active && "fill-current/20", blocked && "opacity-40")} />
              {count !== undefined && <span className="tabular text-callout font-semibold leading-none">{count}</span>}
            </span>
            <span className={cn("text-footnote leading-4", active && "font-semibold", blocked && "opacity-40")}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function GroupHeader({ group }: { group: RankingGroup }) {
  if (group.placement === null || group.points === null) return <h3 className="list-title mb-1.5 px-4">{group.label}</h3>;
  return (
    <header className="mb-2 flex items-center gap-3 px-1 @2xl:mb-0 @2xl:flex-col @2xl:gap-1.5 @2xl:px-0 @2xl:pt-3">
      <h3
        aria-label={`${group.label} lugar`}
        data-placement={group.placement}
        className="placement-medal font-display tabular grid h-11 min-w-11 shrink-0 place-items-center rounded-button px-2 text-title3 font-bold"
      >
        {group.label}
      </h3>
      <Points value={group.points} className="text-title3 font-semibold text-label @2xl:text-callout" />
      {group.items.length > 1 && (
        <span className="ml-auto text-footnote text-label-2 @2xl:ml-0">{group.items.length} jogos</span>
      )}
    </header>
  );
}

function RankingSkeleton() {
  return (
    <div className="space-y-6" aria-label="Carregando ranking">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className={GROUP_LAYOUT}>
          <Skeleton className="mb-2 size-11 rounded-button @2xl:mx-auto @2xl:mb-0 @2xl:mt-3" />
          <div className="card p-3 @2xl:flex @2xl:items-center @2xl:gap-4">
            <div className="flex flex-1 items-center gap-3">
              <Skeleton className="aspect-[3/4] w-16 rounded-[8px]" />
              <div className="flex-1 space-y-3">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-7 w-24" />
              </div>
            </div>
            <Skeleton className="mt-3 h-14 w-full rounded-control @2xl:mt-0 @2xl:w-72" />
          </div>
        </div>
      ))}
    </div>
  );
}

function RankingRow({
  item,
  showPoints,
  historical,
  wouldPlayBlocked,
  onChoose,
  onAddToMyGames,
  customClubId,
}: {
  item: RankingItem;
  customClubId?: string | null;
  showPoints: boolean;
  historical: boolean;
  wouldPlayBlocked: boolean;
  onChoose: (choice: VoteChoice) => void;
  onAddToMyGames: () => void;
}) {
  const { isAdmin } = useApp();
  const adminDialog = useUrlDialog("club-game", { item: item.game.id });
  const hasMenu = !historical || isAdmin;
  return (
    <li data-game={item.game.id} data-my-choice={item.myChoice || undefined} className="p-3">
      <PreferenceParticipantsDialog id={item.game.id} profiles={item.choiceProfiles}>
        {(openAt) => (
          <div className="@2xl:flex @2xl:items-center @2xl:gap-4">
            <div className="flex min-w-0 flex-1 gap-3">
              <Link href={`/jogos/${item.game.id}`} tabIndex={-1} aria-hidden className="shrink-0">
                <Poster thumb src={item.game.image_url} title={item.game.title} className="w-16" />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col justify-center">
                <Link href={`/jogos/${item.game.id}`} className="line-clamp-2 text-headline text-label [overflow-wrap:anywhere]">
                  {item.game.title}
                </Link>
                {customClubId && <CustomGameBadge compact game={{ custom_club_id: customClubId }} className="mt-1" />}
                <div className="flex items-center gap-3">
                  {showPoints && <Points value={item.totalPoints} className="text-callout font-semibold text-label" />}
                  <button
                    type="button"
                    onClick={() => openAt(voteChoices.findLast((choice) => item.choiceCounts[choice]) ?? "would_play")}
                    aria-label={`${item.votesCount} ${item.votesCount === 1 ? "voto" : "votos"}. Ver quem votou`}
                    className="flex h-11 min-w-11 items-center rounded-button transition-opacity hover:opacity-80"
                  >
                    <AvatarStack people={item.voters} max={showPoints ? 3 : 4} size="size-7" />
                  </button>
                </div>
              </div>
              {hasMenu && (
                <Menu>
                  <MenuTrigger asChild>
                    <IconButton label={`Opções de ${item.game.title}`} variant="plain" size="sm" className="-mr-1 shrink-0">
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
              closed={historical}
              wouldPlayBlocked={wouldPlayBlocked}
              onChange={historical ? openAt : onChoose}
              className="mt-3 @2xl:mt-0 @2xl:w-72 @2xl:shrink-0"
            />
          </div>
        )}
      </PreferenceParticipantsDialog>
      {isAdmin && <ClubGameAdminDialog game={item.game} variant="none" />}
    </li>
  );
}

function leaderOf(items: readonly RankingItem[]) {
  return [...items].sort(compareRankingItems)[0]?.game.id || null;
}

export function VotingTab() {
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
  const [searchedQuery, setSearchedQuery] = useState("");
  const [customSheetOpen, setCustomSheetOpen] = useState(false);
  const [customIds, setCustomIds] = useState<ReadonlySet<string>>(() => new Set());
  const [reasonTarget, setReasonTarget] = useState<{
    item?: RankingItem;
    game?: Game;
  } | null>(null);
  const [rankingParent, enableListAnimation] = useAutoAnimate<HTMLDivElement>({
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
    { revision: clubRevision, keepPrevious: true },
  );
  const ranking = useMemo(() => rankingQuery.data || [], [rankingQuery.data]);
  const usedVotes = usedWouldPlayVotes(ranking);
  const wouldPlayBlocked =
    !isHistorical && voteLimit !== null && usedVotes >= voteLimit;
  const voteDialog = useUrlDialog("vote-game");
  const groups = useMemo(
    () => rankingGroups(ranking, rankingView, rankingSearch),
    [ranking, rankingSearch, rankingView],
  );
  const visibleGroups = takeRankingGroups(groups, limit);
  const lastVote = useRef<{ gameId: string; choice: VoteChoice } | null>(null);
  useEffect(() => {
    const vote = lastVote.current;
    lastVote.current = null;
    if (!vote || document.activeElement !== document.body) return;
    document
      .querySelector<HTMLElement>(`[data-game="${CSS.escape(vote.gameId)}"] [data-choice="${vote.choice}"]`)
      ?.focus({ preventScroll: true });
  }, [groups]);
  const hiddenGames = groups.slice(visibleGroups.length).reduce((total, group) => total + group.items.length, 0);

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

  function me(reason?: VoteReason | null, reasonText?: string | null): VoteParticipant {
    return {
      ...(profile || { id: user!.id, name: "Você", avatar_url: null }),
      reason: reason ?? null,
      reasonText: reasonText ?? null,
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
    const applyChange = (current: RankingItem[] | undefined) =>
      (current || [])
        .map((row) =>
          row.game.id === item.game.id
            ? applyMyVote(row, me(reason, reasonText), choice, ACTIVE_RANKING_FORMULA)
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
                  club_id: clubId!,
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
            club_id: clubId!,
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
    const unvoted: RankingItem = {
      game,
      addedAt: new Date().toISOString(),
      choiceCounts: countChoices(emptyChoiceProfiles()),
      choiceProfiles: emptyChoiceProfiles(),
      myChoice: null,
      votesCount: 0,
      completedCount: 0,
      voters: [],
      completedBy: [],
      playtimePoints: legacyPlaytimePoints(game.duration_hours),
      ratingMultiplier: Number(game.average_rating ?? 50) / 100,
      totalPoints: 0,
      legacyTotalPoints: 0,
      votedByMe: false,
      completedByMe: false,
      inBacklog: false,
    };
    const item = applyMyVote(unvoted, me(reason, reasonText), choice, ACTIVE_RANKING_FORMULA);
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
            club_id: clubId!,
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
    lastVote.current = { gameId: item.game.id, choice };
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
  useEffect(() => {
    if (stale) {
      enableListAnimation(false);
      return;
    }
    const timer = window.setTimeout(() => enableListAnimation(true), 300);
    return () => window.clearTimeout(timer);
  }, [enableListAnimation, stale]);
  const cycleLabel = formatCycle(cycles, selectedMonth);
  return (
    <div className="@container mx-auto w-full max-w-3xl space-y-4">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <h2 className="sr-only">Votação</h2>
          {noCycleYet ? (
            <p className="text-subhead text-label-2">Abre com o primeiro ciclo do clube</p>
          ) : isHistorical ? (
            <p className="text-subhead text-label-2">Resultado de {cycleLabel}. Os votos não mudam mais.</p>
          ) : voteLimit === null ? (
            <p className="text-subhead text-label-2">Para o próximo jogo do clube</p>
          ) : (
            <p className={cn("tabular text-headline text-label", (!rankingQuery.data || stale) && "invisible")}>
              {Math.min(usedVotes, voteLimit)} de {voteLimit} votos
            </p>
          )}
        </div>
        {!isHistorical && !noCycleYet && (
          <Button onClick={() => voteDialog.show()} aria-label="Adicionar jogo à votação">
            <Plus aria-hidden />
            Adicionar
          </Button>
        )}
        {!isHistorical && !noCycleYet && voteLimit !== null && (
          <p
            role="status"
            className={cn(
              "w-full text-footnote",
              wouldPlayBlocked ? "tone-warning tone-text" : "text-label-2",
              (!rankingQuery.data || stale) && "invisible",
            )}
          >
            {wouldPlayBlocked ? "Remova um “Jogaria” para trocar." : "Só “Jogaria” gasta voto."}
          </p>
        )}
      </div>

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
            ) : !groups.length ? (
              <EmptyState icon={<Search />} title="Nenhum jogo encontrado" message="Confira o nome ou limpe a busca." />
            ) : (
              <div
                key={selectedMonth}
                ref={rankingParent}
                aria-busy={stale || undefined}
                className={cn("space-y-6 transition-opacity duration-200", stale && "pointer-events-none opacity-50")}
              >
                {visibleGroups.map((group) => (
                  <section key={`${rankingView}-${group.key}`} className={cn("min-w-0", group.placement !== null && GROUP_LAYOUT)}>
                    <GroupHeader group={group} />
                    <ul className="card divide-y divide-separator overflow-hidden">
                      {group.items.map((item) => (
                        <RankingRow
                          key={item.game.id}
                          item={item}
                          showPoints={group.points === null}
                          historical={isHistorical}
                          wouldPlayBlocked={wouldPlayBlocked}
                          onChoose={(choice) => choose(item, choice)}
                          onAddToMyGames={() => void addToMyGames(item)}
                          customClubId={customIds.has(item.game.id) ? clubId : null}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
                {hiddenGames > 0 && (
                  <Button key="more" variant="gray" block onClick={() => setLimit((value) => value + PAGE_SIZE)}>
                    Mostrar mais ({hiddenGames})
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
    </div>
  );
}
