"use client";
import { useClub } from "@/components/club-provider";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import { Check, Crown, Ellipsis, Library, Lock, Plus, Search, Trophy, Users, Zap } from "lucide-react";
import { createDataPort } from "@/lib/supabase/client";
import { useGameSearch } from "@/hooks/use-game-search";
import { ACTIVE_RANKING_FORMULA, voteChoices } from "@/lib/ranking";
import type { Game, RankingItem, VoteChoice, VoteParticipant, VoteReason } from "@/lib/types";
import { cn, formatCycle, shiftMonth } from "@/lib/utils";
import {
  allVoted,
  pendingVotesMessage,
  rankingGroups,
  rankingViewsFor,
  shownRankingView,
  rankingPointsUnit,
  rankingVoters,
  secretVotingLabels,
  takeRankingGroups,
  justFinishedVoting,
  unvotedGroups,
  type BallotProgress,
  votesHidden,
  votesLocked,
  votingProgress,
  votingProgressLabels,
  votingTabLabels,
  type RankingGroup,
  type RankingView,
  wouldPlayUsed, REVEAL_PACK_PROTOTYPE, revealCards } from "@clube-do-jogo/domain";
import { SecretVotingBanner } from "@/components/club/secret-voting";
import { useVotePrivacy } from "@/hooks/use-vote-privacy";
import { VoteParticipationSheet } from "@/components/club/vote-participation";
import { dropQuickVotingRequest, isQuickVotingOpen, prepareQuickVoting, requestQuickVoting, useQuickVotingPreparing } from "@/lib/quick-voting";
import { useRanking, useVoteActions } from "@clube-do-jogo/client";
import { readCustomGameIds } from "@clube-do-jogo/data";
import { useAppPick } from "@/components/app-provider";
import { PARTICIPANTS_DIALOG, PreferenceParticipantsDialog } from "@/components/preference-participants-dialog";
import { PlacementMedal } from "@/components/placement-medal";
import { RevealedVote, VoteButtons } from "@/components/vote-buttons";
import { RevealPack } from "@/components/club/reveal-pack";
import { RollingNumber } from "@/components/ui/rolling-number";
import { replaceUrlParams, useUrlDialog, useUrlParams, useUrlText } from "@/hooks/use-url-state";
import { GameLink } from "@/components/game/game-link";
import { ClubGameAdminDialog, clubGameDialogId } from "@/components/club-game-admin-dialog";
import { CustomGameBadge } from "@/components/custom-game/custom-game-badge";
import { CustomGameSheet } from "@/components/custom-game/custom-game-sheet";
import { matchesSearch, withCustomGames } from "@clube-do-jogo/domain";
import { VoteReasonDialog } from "@/components/vote-reason-dialog";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { useDesktop } from "@/hooks/use-desktop";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/form";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { AvatarStack } from "@/components/ui/avatar";
import { Poster } from "@/components/ui/poster";
import { SearchField } from "@/components/ui/search-field";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

const PAGE_SIZE = 20;
const GROUP_LAYOUT = "@2xl:grid @2xl:grid-cols-[5rem_minmax(0,1fr)] @2xl:gap-3";

function Points({ value, id, className }: { value: number; id: string; className?: string }) {
  return (
    <span className={cn("tabular whitespace-nowrap", className)}>
      <RollingNumber id={id} value={value} format={(points) => points.toFixed(ACTIVE_RANKING_FORMULA === "legacy" ? 1 : 0)} /> {rankingPointsUnit(value)}
    </span>
  );
}

function GroupHeader({ group }: { group: RankingGroup }) {
  if (group.placement === null || group.points === null) return <h3 className="list-title mb-1.5 px-4">{group.label}</h3>;
  return (
    <header className="mb-2 flex items-center gap-3 px-1 @2xl:mb-0 @2xl:flex-col @2xl:gap-1.5 @2xl:px-0 @2xl:pt-3">
      <h3>
        <PlacementMedal value={group.placement} />
      </h3>
      <Points id={group.key} value={group.points} className="text-title3 font-semibold text-label @2xl:text-callout" />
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
          <div className="card flex gap-3 p-3">
            <Skeleton className="aspect-[3/4] w-[4.5rem] rounded-[8px]" />
            <div className="flex flex-1 flex-col justify-between">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-9 w-full rounded-button @2xl:w-[13.5rem]" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

const RankingRow = memo(function RankingRow({
  item,
  showPoints,
  historical,
  secret,
  locked,
  wouldPlayBlocked,
  onChoose,
  onSeeVotes,
  onAddToMyGames,
  onSetClubGame,
  isAdmin,
  customClubId,
  boxed,
}: {
  item: RankingItem;
  boxed: boolean;
  customClubId?: string | null;
  showPoints: boolean;
  historical: boolean;
  secret: boolean;
  locked: boolean;
  wouldPlayBlocked: boolean;
  onChoose: (item: RankingItem, choice: VoteChoice) => void;
  onSeeVotes: (item: RankingItem, choice: VoteChoice) => void;
  onAddToMyGames: (item: RankingItem) => void;
  onSetClubGame: (item: RankingItem) => void;
  isAdmin: boolean;
}) {
  const openAt = (choice: VoteChoice) => onSeeVotes(item, choice);
  const hasMenu = !historical || isAdmin;
  return (
    <li data-game={item.game.id} data-my-choice={item.myChoice || undefined} className={cn("p-3", boxed && "card @container")}>
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 @2xl:grid-cols-[4.5rem_minmax(0,1fr)_13.5rem] @2xl:items-center">
        <Poster
          thumb
          exactSizes
          src={item.game.image_url}
          title={item.game.title}
          gameId={item.game.id}
          hiddenLink
          className="row-span-2 w-full self-start @2xl:row-span-1"
        />
        <div className="flex min-w-0 items-start gap-1">
          <div className="min-w-0 flex-1">
            <GameLink game={item.game} className="line-clamp-2 text-headline text-label [overflow-wrap:anywhere]">
              {item.game.title}
            </GameLink>
            {customClubId && <CustomGameBadge compact game={{ custom_club_id: customClubId }} className="mt-1" />}
            <div className="flex h-9 items-center gap-3">
              {secret ? (
                <span className="flex items-center gap-1.5 text-footnote text-label-2">
                  <Lock aria-hidden className="size-3.5" />
                  {secretVotingLabels.hiddenVotes}
                </span>
              ) : (
                <>
                  {showPoints && <Points id={`points:${item.game.id}`} value={item.totalPoints} className="text-subhead font-semibold text-label" />}
                  <button
                    type="button"
                    onClick={() => openAt(voteChoices.findLast((choice) => item.choiceCounts[choice]) ?? "would_play")}
                    aria-label={`${item.votesCount} ${item.votesCount === 1 ? "voto" : "votos"}. Ver quem votou`}
                    className="hit flex h-7 min-w-7 items-center rounded-button transition-opacity hover:opacity-80"
                  >
                    <AvatarStack people={rankingVoters(item)} max={showPoints ? 3 : 5} size="size-6" avatarClassName="text-[9px]" />
                  </button>
                </>
              )}
            </div>
          </div>
          {hasMenu && (
            <Menu>
              <MenuTrigger asChild>
                <IconButton label={`Opções de ${item.game.title}`} variant="plain" size="sm" className="-mr-1 -mt-1 shrink-0">
                  <Ellipsis />
                </IconButton>
              </MenuTrigger>
              <MenuContent>
                {!historical && (
                  <MenuItem
                    disabled={item.inBacklog}
                    onSelect={() => onAddToMyGames(item)}
                    icon={item.inBacklog ? <Check /> : <Library />}
                  >
                    {item.inBacklog ? votingTabLabels.alreadyInMyGames : votingTabLabels.addToMyGames}
                  </MenuItem>
                )}
                {isAdmin && (
                  <MenuItem onSelect={() => onSetClubGame(item)} icon={<Crown />}>
                    Definir como jogo do clube
                  </MenuItem>
                )}
              </MenuContent>
            </Menu>
          )}
        </div>
        {locked && !historical ? (
          <RevealedVote
            value={item.myChoice}
            onSeeVotes={() => openAt(item.myChoice ?? voteChoices.findLast((choice) => item.choiceCounts[choice]) ?? "would_play")}
            className="col-start-2 self-end @2xl:col-start-3 @2xl:self-auto"
          />
        ) : (
          <VoteButtons
            value={item.myChoice}
            id={item.game.id}
            counts={item.choiceCounts}
            hideCounts={secret}
            closed={historical}
            wouldPlayBlocked={wouldPlayBlocked}
            onChange={historical ? openAt : (choice) => onChoose(item, choice)}
            className="col-start-2 self-end @2xl:col-start-3 @2xl:self-auto"
          />
        )}
      </div>
    </li>
  );
});

interface RowActions {
  choose: (item: RankingItem, choice: VoteChoice) => void;
  seeVotes: (item: RankingItem, choice: VoteChoice) => void;
  addToMyGames: (item: RankingItem) => void;
  setClubGame: (item: RankingItem) => void;
}

function useRowActions(current: RowActions): RowActions {
  const latest = useRef(current);
  useLayoutEffect(() => {
    latest.current = current;
  });
  return {
    choose: useCallback((item, choice) => latest.current.choose(item, choice), []),
    seeVotes: useCallback((item, choice) => latest.current.seeVotes(item, choice), []),
    addToMyGames: useCallback((item) => latest.current.addToMyGames(item), []),
    setClubGame: useCallback((item) => latest.current.setClubGame(item), []),
  };
}

function useDialogItem(dialog: ReturnType<typeof useUrlDialog>, ranking: readonly RankingItem[]) {
  const id = dialog.open ? dialog.getParam("item") : null;
  const listed = id ? ranking.find((item) => item.game.id === id) : undefined;
  const [last, setLast] = useState(listed);
  if (listed && listed !== last) setLast(listed);
  return { item: listed ?? last ?? ranking[0], gone: Boolean(id) && !listed };
}

function RankingDialogs({ ranking, secret, isAdmin }: { ranking: readonly RankingItem[]; secret: boolean; isAdmin: boolean }) {
  const voted = useDialogItem(useUrlDialog(PARTICIPANTS_DIALOG), ranking);
  const managed = useDialogItem(useUrlDialog(clubGameDialogId()), ranking);
  return (
    <>
      {voted.item && <PreferenceParticipantsDialog game={voted.item.game} profiles={voted.item.choiceProfiles} disabled={secret || voted.gone} />}
      {isAdmin && managed.item && <ClubGameAdminDialog game={managed.item.game} variant="none" />}
    </>
  );
}

export function VotingTab() {
  const { clubId, club } = useClub();
  const desktop = useDesktop();
  const supabase = useMemo(() => createDataPort(clubId).database, [clubId]);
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
  } = useAppPick("user", "profile", "isDemo", "isAdmin", "selectedMonth", "isHistorical", "activeCycle", "clubRevision", "cycles", "voteLimit");
  const selectedMonth = activeCycle?.month ?? chosenMonth;
  const isHistorical = activeCycle ? false : chosenIsHistorical;
  const voteMonth = shiftMonth(selectedMonth, 1);
  const listParams = useUrlParams();
  const limit = Math.max(PAGE_SIZE, Number(listParams.get("mostrar")) || PAGE_SIZE);
  const rankingSearch = listParams.get("busca") ?? "";
  const onlyUnvoted = listParams.get("pendentes") === "1";
  const setListParams = (patch: Record<string, string | null>) => replaceUrlParams({ mostrar: null, ...patch });
  const toast = useToast();
  const [rankingView, setRankingView] = usePersistentState<RankingView>(
    "ranking:view",
    "ranking",
  );
  const participation = useUrlDialog("quem-falta-votar");
  const participants = useUrlDialog(PARTICIPANTS_DIALOG);
  const clubGame = useUrlDialog(clubGameDialogId());
  const quickPreparing = useQuickVotingPreparing();
  const [searchQuery, setSearchQuery] = useUrlText("modalQuery");
  const { search, waiting: searching, busy: searchBusy } = useGameSearch(searchQuery, { isDemo, clubId: clubId ?? undefined });
  const [createdGames, setCreatedGames] = useState<readonly Game[]>([]);
  const searchedQuery = search?.term ?? "";
  const results = search ? withCustomGames(createdGames.filter((game) => matchesSearch(game, searchedQuery)), search.games) : [];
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

  useEffect(() => dropQuickVotingRequest, [clubId, selectedMonth]);

  useEffect(() => {
    if (!clubId || isDemo) return;
    let alive = true;
    void readCustomGameIds(supabase, clubId).then(
      (ids) => {
        if (alive) setCustomIds(new Set(ids));
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [clubId, clubRevision, isDemo, supabase]);

  const noCycleYet = Boolean(clubId) && cycles.length === 0;
  const votePrivacy = useVotePrivacy(voteMonth, !noCycleYet && !isHistorical);
  const { privacy } = votePrivacy;
  const secretHidden = votesHidden(privacy);
  const locked = !isHistorical && votesLocked(privacy);
  const rankingQuery = useRanking(selectedMonth, isHistorical, Boolean(user) && !noCycleYet);
  const voter: VoteParticipant = {
    ...(profile || { id: user?.id ?? "", name: "Você", avatar_url: null }),
    reason: null,
    reasonText: null,
  };
  const actions = useVoteActions({ month: selectedMonth, hidden: secretHidden, me: voter });
  const ranking = useMemo(() => rankingQuery.data || [], [rankingQuery.data]);
  const usedVotes = wouldPlayUsed(ranking);
  const wouldPlayBlocked =
    !isHistorical && voteLimit !== null && usedVotes >= voteLimit;
  const voteDialog = useUrlDialog("vote-game");
  const progress = votingProgress(ranking);
  const filterUnvoted = onlyUnvoted && !isHistorical;
  const views = rankingViewsFor({ hidden: secretHidden, locked });
  const shownView = shownRankingView(rankingView, views);
  const allGroups = rankingGroups(ranking, shownView, rankingSearch);
  const groups = filterUnvoted ? unvotedGroups(allGroups) : allGroups;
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

  async function setPreference(
    item: RankingItem,
    choice: VoteChoice | null,
    reason?: VoteReason | null,
    reasonText?: string | null,
  ) {
    if (isHistorical || locked) return;
    await actions.setPreference(item, choice, reason ?? null, reasonText ?? null);
  }

  async function chooseSearchGame(
    game: Game,
    choice: VoteChoice,
    reason?: VoteReason | null,
    reasonText?: string | null,
  ) {
    if (locked) return;
    const existing = ranking.find((item) => item.game.id === game.id);
    if (existing) {
      await setPreference(existing, choice, reason, reasonText);
      return;
    }
    await actions.addGame(game, choice, reason ?? null, reasonText ?? null);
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
    await actions.addToMyGames(item);
  }

  const rowActions = useRowActions({
    choose,
    seeVotes: (item, choice) => participants.show({ item: item.game.id, modalTab: choice }),
    addToMyGames: (item) => void addToMyGames(item),
    setClubGame: (item) => clubGame.show({ item: item.game.id }),
  });

  const loading = !noCycleYet && (votePrivacy.loading || (rankingQuery.data === undefined && !rankingQuery.error));
  const stale = rankingQuery.isPlaceholderData;
  useEffect(() => {
    if (stale) {
      enableListAnimation(false);
      return;
    }
    const timer = window.setTimeout(() => enableListAnimation(true), 300);
    return () => window.clearTimeout(timer);
  }, [enableListAnimation, stale]);
  const progressKey = `${clubId}:${selectedMonth}:${user?.id}`;
  const lastProgress = useRef<BallotProgress | null>(null);
  const loaded = rankingQuery.data !== undefined && !stale && !isHistorical;
  useEffect(() => {
    if (!loaded) return;
    const previous = lastProgress.current;
    const current = { ballot: progressKey, total: progress.total, voted: progress.voted, pending: progress.pending };
    lastProgress.current = current;
    if (justFinishedVoting(previous, current) && !isQuickVotingOpen()) toast.show({ message: votingProgressLabels.allVotedTitle });
  }, [loaded, progress.pending, progress.total, progress.voted, progressKey, toast]);
  const onBallot = !noCycleYet && loaded && ranking.length > 0;
  const cycleLabel = formatCycle(cycles, selectedMonth);
  return (
    <div className={cn("@container mx-auto w-full space-y-4", !desktop && "max-w-3xl")}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <h2 className="sr-only">Votação</h2>
          {noCycleYet ? (
            <p className="text-subhead text-label-2">Abre com o primeiro ciclo do clube</p>
          ) : isHistorical ? (
            <p className="text-subhead text-label-2">Resultado de {cycleLabel}. Os votos não mudam mais.</p>
          ) : voteLimit === null ? (
            <p className="text-subhead text-label-2">{votingTabLabels.nextGame}</p>
          ) : (
            <p className={cn("tabular text-headline text-label", (!rankingQuery.data || stale) && "invisible")}>
              {votingTabLabels.votesUsed(usedVotes, voteLimit)}
            </p>
          )}
        </div>
        {!isHistorical && !noCycleYet && !locked && (
          <Button onClick={() => voteDialog.show()} aria-label="Adicionar jogo à votação">
            <Plus aria-hidden />
            Adicionar
          </Button>
        )}
        {!isHistorical && !noCycleYet && !locked && voteLimit !== null && (
          <p
            role="status"
            className={cn(
              "w-full text-footnote",
              wouldPlayBlocked ? "tone-warning tone-text" : "text-label-2",
              (!rankingQuery.data || stale) && "invisible",
            )}
          >
            {wouldPlayBlocked ? votingTabLabels.removeWouldPlayToSwap : votingTabLabels.wouldPlaySpendsVotes}
          </p>
        )}
      </div>

      {!noCycleYet && !isHistorical && (
        <SecretVotingBanner state={privacy.state} onChanged={votePrivacy.setData} />
      )}

      {onBallot && !locked && !votePrivacy.loading && (allVoted(progress) ? (
        <Notice tone="success" title={votingProgressLabels.allVotedTitle}>
          {votingProgressLabels.allVotedMessage}
        </Notice>
      ) : progress.pending > 0 && (
        <div role="status" className="card flex items-center gap-3 py-3 pl-4 pr-3">
          <div className="min-w-0 flex-1">
            <p className="text-subhead font-semibold text-label">{pendingVotesMessage(progress.pending)}</p>
            <div
              aria-hidden
              className="mt-2 h-1 overflow-hidden rounded-full bg-fill-3"
            >
              <div
                className="h-full rounded-full bg-accent transition-transform duration-300"
                style={{ transform: `translateX(${(progress.voted / progress.total) * 100 - 100}%)` }}
              />
            </div>
          </div>
          <Button size="sm" loading={quickPreparing} onPointerDown={prepareQuickVoting} onClick={() => requestQuickVoting()} onFullCharge={() => requestQuickVoting("heavy")} className="h-9 shrink-0">
            <Zap aria-hidden className="size-4" />
            {votingProgressLabels.quickVotingAction}
          </Button>
        </div>
      ))}

      {!noCycleYet && !(rankingQuery.data && !ranking.length) && (
        <div className="space-y-3">
          <SearchField
            label="Buscar na votação"
            placeholder="Buscar na votação"
            value={rankingSearch}
            onValueChange={(value) => setListParams({ busca: value || null })}
          />
          {views.length > 1 && (
            <Segmented
              label="Ordem da lista"
              value={shownView}
              onChange={(value) => {
                setRankingView(value);
                setListParams({});
              }}
              options={[
                { value: "ranking", label: "Ranking" },
                { value: "recent", label: "Recém-adicionados" },
              ]}
              className="flex w-full"
            />
          )}
          {onBallot && (
            <div className="flex items-center justify-between gap-2">
              <Chip
                selected={onlyUnvoted}
                onClick={() => setListParams({ pendentes: onlyUnvoted ? null : "1" })}
              >
                {votingProgressLabels.unvotedFilter}
                <span className="tabular">· {progress.pending}</span>
              </Chip>
              {isAdmin && !isDemo && (
                <Button size="sm" variant="plain" className="-mr-2 h-9" onClick={() => participation.show()}>
                  <Users aria-hidden className="size-4" />
                  {votingProgressLabels.participation}
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="min-h-[50svh]">
        {REVEAL_PACK_PROTOTYPE && locked && !isHistorical && ranking.length > 0 && <RevealPack cards={revealCards(ranking)} />}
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
        ) : rankingQuery.error && !rankingQuery.data ? (
          <EmptyState
            icon={<Trophy />}
            title="Não foi possível carregar o ranking"
            action={
              <Button variant="tinted" onClick={() => void rankingQuery.refetch()}>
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
                message={isHistorical || locked ? "Ninguém votou neste ciclo." : "Adicione o primeiro jogo para o clube votar."}
                action={
                  !isHistorical && !locked && (
                    <Button onClick={() => voteDialog.show()}>
                      <Plus aria-hidden />
                      Adicionar jogo
                    </Button>
                  )
                }
              />
            ) : filterUnvoted && progress.pending === 0 ? (
              <EmptyState icon={<Check />} title={votingProgressLabels.noneUnvoted} />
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
                  <section key={`${shownView}-${group.key}`} className={cn("min-w-0", group.placement !== null && GROUP_LAYOUT)}>
                    <GroupHeader group={group} />
                    <ul className={desktop ? "voting-grid" : "card divide-y divide-separator overflow-hidden"}>
                      {group.items.map((item) => (
                        <RankingRow
                          key={item.game.id}
                          item={item}
                          showPoints={group.points === null}
                          historical={isHistorical}
                          secret={secretHidden}
                          locked={locked}
                          wouldPlayBlocked={wouldPlayBlocked}
                          onChoose={rowActions.choose}
                          onSeeVotes={rowActions.seeVotes}
                          onAddToMyGames={rowActions.addToMyGames}
                          onSetClubGame={rowActions.setClubGame}
                          isAdmin={isAdmin}
                          customClubId={customIds.has(item.game.id) ? clubId : null}
                          boxed={desktop}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
                {hiddenGames > 0 && (
                  <Button key="more" variant="gray" block onClick={() => replaceUrlParams({ mostrar: limit + PAGE_SIZE })}>
                    Mostrar mais ({hiddenGames})
                  </Button>
                )}
              </div>
            )}
          </DelayedSkeleton>
        )}
      </div>

      <RankingDialogs ranking={ranking} secret={secretHidden} isAdmin={isAdmin} />

      <Sheet
        open={voteDialog.open && !locked}
        onOpenChange={(open) => (open ? voteDialog.show() : voteDialog.close())}
        title="Adicionar jogo à votação"
      >
        <SearchField
          autoFocus
          label="Nome do jogo"
          placeholder="Nome do jogo"
          value={searchQuery}
          onValueChange={setSearchQuery}
          busy={searchBusy}
        />
        <div className="mt-4 min-h-64">
          {searching && !results.length ? (
            searchBusy && (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, index) => (
                  <Skeleton key={index} className="h-28 w-full rounded-card" />
                ))}
              </div>
            )
          ) : search?.error ? (
            <Notice tone="error">{search.error}</Notice>
          ) : results.length ? (
            <div className={cn("card overflow-hidden", searching && "opacity-60 transition-opacity")}>
              <ul className="divide-y divide-separator">
                {results.map((game) => {
                  const existing = ranking.find((item) => item.game.id === game.id);
                  return (
                    <li key={game.id} className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <Poster thumb src={game.image_url} title={game.title} gameId={game.id} className="w-12" />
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
                      <VoteButtons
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
              title={searchedQuery ? votingTabLabels.searchNotFound : votingTabLabels.searchPrompt}
              message={searchedQuery ? votingTabLabels.searchNotFoundMessage : votingTabLabels.searchPromptMessage}
            />
          )}
          {searchedQuery && !search?.error && !searching && !isDemo && club && (
            <div className="mt-4 text-center">
              {results.length > 0 && <p className="mb-2 text-footnote text-label-2">{votingTabLabels.notFoundQuestion}</p>}
              <Button
                block
                variant={results.length ? "gray" : "filled"}
                className="h-auto min-h-11 whitespace-normal py-2.5"
                onClick={() => setCustomSheetOpen(true)}
              >
                <Plus aria-hidden className="size-4" />
                {votingTabLabels.addCustomGame(club.name)}
              </Button>
            </div>
          )}
        </div>
      </Sheet>

      {club && (
        <CustomGameSheet
          open={customSheetOpen}
          onOpenChange={setCustomSheetOpen}
          club={club}
          initialTitle={searchedQuery}
          onSaved={(game) => {
            setCustomIds((current) => new Set([...current, game.id]));
            setCreatedGames((current) => [game, ...current]);
          }}
        />
      )}

      {isAdmin && !isDemo && !isHistorical && !noCycleYet && (
        <VoteParticipationSheet
          open={participation.open}
          onOpenChange={(open) => (open ? participation.show() : participation.close())}
        />
      )}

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
