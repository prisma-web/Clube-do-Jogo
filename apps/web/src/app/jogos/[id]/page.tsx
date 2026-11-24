"use client";
import { clubParticipantIds } from "@/lib/club-participants";
import { platformId } from "@/lib/catalog-taxonomy";
import { useClub } from "@/components/club-provider";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ChevronLeft,
  CloudOff,
  Crown,
  Ellipsis,
  Gamepad2,
  Heart,
  NotebookPen,
  Share2,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchGame, fetchUserPlatforms } from "@/lib/data";
import type {
  Profile,
  UserPlatform,
  VoteChoice,
  VoteParticipant,
  VoteReason,
} from "@/lib/types";
import {
  ACTIVE_RANKING_FORMULA,
  legacyRankingScore,
  preferenceRankingScore,
} from "@/lib/ranking";
import { cn, shiftMonth, youtubeEmbedUrl } from "@/lib/utils";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "@/components/app-provider";
import { GameGallery } from "@/components/game-gallery";
import { GameMugshots } from "@/components/game-mugshots";
import { GameCover } from "@/components/game-cover";
import { RatingDisplay } from "@/components/rating-slider";
import { GameHero, overMediaButton } from "@/components/game-hero";
import { ClubGameAdminDialog } from "@/components/club-game-admin-dialog";
import { PreferenceParticipantsDialog } from "@/components/preference-participants-dialog";
import { VoteReasonDialog } from "@/components/vote-reason-dialog";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader, useAppBack } from "@/components/ui/page";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useUrlDialog } from "@/hooks/use-url-state";
import { Segmented } from "@/components/ui/segmented";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useQuietOptimistic } from "@/components/ui/optimistic";
import { useToast } from "@/components/ui/toast";
import { GameStatusMenu } from "@/components/diary/game-status-menu";
import { LogGameSheet } from "@/components/diary/log-game-sheet";
import { useDiaryActions } from "@/components/diary/use-diary-actions";
import type { DiaryGame } from "@/lib/diary";
import { useTabParam } from "@/components/ui/use-tab-param";
import { userErrorMessage } from "@/lib/user-errors";
import { GameSkeleton } from "./skeleton";

function TabSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-40 w-full rounded-card" />
    </div>
  );
}

// Secondary tabs: their code (and react-virtuoso) loads only when opened.
const ProgressList = dynamic(
  () => import("@/components/progress-list").then((mod) => mod.ProgressList),
  { loading: TabSkeleton },
);
const NotesChat = dynamic(
  () => import("@/components/notes-chat").then((mod) => mod.NotesChat),
  { loading: TabSkeleton },
);

interface GamePeople {
  voters: Profile[];
  completed: Profile[];
  choiceProfiles: Record<VoteChoice, VoteParticipant[]>;
  myChoice: VoteChoice | null;
  myReason?: VoteReason | null;
  myReasonText?: string | null;
  votedByMe: boolean;
  completedByMe: boolean;
  favorite: boolean;
}

const preferenceOptions = [
  {
    value: "would_not_play",
    label: "Não",
    tone: "tone-negative",
    Icon: ThumbsDown,
  },
  {
    value: "would_play",
    label: "Jogaria",
    tone: "tone-positive",
    Icon: ThumbsUp,
  },
] as const;

const tabs = [
  { value: "overview", label: "Visão geral" },
  { value: "progress", label: "Progresso" },
  { value: "notes", label: "Anotações" },
] as const;

/** Rótulos do Wikidata vêm como "jogo eletrônico de ação-aventura": fica só o gênero. */
function genreLabel(genre: string) {
  const label =
    genre.replace(/^jogos? eletr[oô]nicos? (?:de |do |da )?/i, "").trim() ||
    genre;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default function GamePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const isPreview = searchParams.get("preview") === "1";
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const {
    user,
    isDemo,
    selectedMonth,
    isHistorical,
    activeCycle,
    clubRevision,
    isAdmin,
  } = useApp();
  const goBack = useAppBack("/jogos");
  const clubGameDialog = useUrlDialog("club-game", { item: params.id });
  const toast = useToast();
  const optimistic = useQuietOptimistic();
  const diary = useDiaryActions();
  // Votes go to the open cycle only; the database refuses them otherwise.
  const canVote = Boolean(clubId && activeCycle) && !isHistorical;
  const voteMonth = shiftMonth(selectedMonth, 1);
  const gameQuery = useStaleQuery(`game:${params.id}`, () =>
    fetchGame(supabase, params.id, isDemo),
  );
  const mediaRequested = useRef(new Set<string>());
  const peopleQuery = useStaleQuery<GamePeople>(
    `game-people:${params.id}:${voteMonth}`,
    async () => {
      if (isDemo) {
        const { demoRanking } = await import("@/lib/demo-data");
        const item =
          demoRanking().find((row) => row.game.id === params.id) ||
          demoRanking()[0];
        return {
          voters: item.voters,
          completed: item.completedBy,
          choiceProfiles: item.choiceProfiles,
          myChoice: item.myChoice,
          myReason: item.myReason,
          myReasonText: item.myReasonText,
          votedByMe: item.votedByMe,
          completedByMe: item.completedByMe,
          favorite: item.game.id === "hollow-knight",
        };
      }
      const participantIds = await clubParticipantIds(
        supabase,
        clubId,
        user!.id,
      );
      const [
        { data: votes, error: votesError },
        { data: completed, error: completedError },
        { data: favorite },
      ] = await Promise.all([
        clubId
          ? supabase
              .from("votes")
              .select("user_id, choice, reason, reason_text")
              .eq("game_id", params.id)
              .eq("vote_month", voteMonth)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from("game_progress")
          .select("user_id")
          .in("user_id", participantIds)
          .eq("game_id", params.id)
          .eq("status", "finished"),
        supabase
          .from("favorite_games")
          .select("id")
          .eq("game_id", params.id)
          .eq("user_id", user!.id)
          .maybeSingle(),
      ]);
      if (votesError) throw votesError;
      if (completedError) throw completedError;
      const ids = Array.from(
        new Set([
          ...(votes || []).map((item) => item.user_id),
          ...(completed || []).map((item) => item.user_id),
        ]),
      );
      let profiles: Profile[] = [];
      if (ids.length) {
        const response = await supabase
          .from("profiles")
          .select("id, name, avatar_url, avatar_crop")
          .in("id", ids);
        if (response.error) throw response.error;
        profiles = response.data as Profile[];
      }
      const profileMap = new Map(
        profiles.map((profile) => [profile.id, profile]),
      );
      const validVotes = (votes || []).filter(
        (item) =>
          item.choice === "would_play" || item.choice === "would_not_play",
      );
      const choiceProfiles: Record<VoteChoice, VoteParticipant[]> = {
        would_play: validVotes
          .filter((item) => item.choice === "would_play")
          .map((item) => ({
            ...(profileMap.get(item.user_id) || {
              id: item.user_id,
              name: "Membro",
              avatar_url: null,
            }),
            reason: null,
            reasonText: null,
          })),
        would_not_play: validVotes
          .filter((item) => item.choice === "would_not_play")
          .map((item) => ({
            ...(profileMap.get(item.user_id) || {
              id: item.user_id,
              name: "Membro",
              avatar_url: null,
            }),
            reason: item.reason as VoteReason | null,
            reasonText: item.reason_text,
          })),
      };
      const myVote = validVotes.find((item) => item.user_id === user!.id);
      return {
        voters: validVotes.map(
          (item) =>
            profileMap.get(item.user_id) || {
              id: item.user_id,
              name: "Membro",
              avatar_url: null,
            },
        ),
        completed: (completed || []).map(
          (item) =>
            profileMap.get(item.user_id) || {
              id: item.user_id,
              name: "Membro",
              avatar_url: null,
            },
        ),
        choiceProfiles,
        myChoice: myVote
          ? ((myVote.choice || "would_play") as VoteChoice)
          : null,
        myReason: (myVote?.reason as VoteReason | null) || null,
        myReasonText: myVote?.reason_text || null,
        votedByMe: Boolean(myVote),
        completedByMe: (completed || []).some(
          (item) => item.user_id === user!.id,
        ),
        favorite: Boolean(favorite),
      };
    },
    Boolean(user),
    { revision: clubRevision },
  );
  const game = gameQuery.data;
  const diaryGame = useMemo<DiaryGame | null>(
    () =>
      game
        ? {
            id: game.id,
            title: game.title,
            image_url: game.image_url ?? null,
            release_year: game.release_year ?? null,
            platforms: game.platforms ?? null,
          }
        : null,
    [game],
  );
  const people = peopleQuery.data || {
    voters: [],
    completed: [],
    choiceProfiles: { would_play: [], would_not_play: [] },
    myChoice: null,
    myReason: null,
    myReasonText: null,
    votedByMe: false,
    completedByMe: false,
    favorite: false,
  };
  const platformsQuery = useStaleQuery<UserPlatform[]>(
    `user-platforms:${user?.id}`,
    () => fetchUserPlatforms(supabase, user!.id, isDemo),
    Boolean(user),
  );
  const ownedPlatformIds = new Set(
    (platformsQuery.data || []).map((platform) => platform.igdb_platform_id),
  );
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [activeTab, setActiveTab] = useTabParam(
    "section",
    ["overview", "progress", "notes"] as const,
    "overview",
  );

  useEffect(() => {
    if (
      isDemo ||
      (process.env.NODE_ENV === "development" &&
        process.env.NEXT_PUBLIC_LOCAL_CATALOG_FULLSTACK === "true") ||
      !game ||
      ((game.screenshot_urls?.length || 0) >= 3 &&
        game.genres?.length &&
        game.platforms?.length &&
        game.platform_ids?.length) ||
      mediaRequested.current.has(game.id)
    )
      return;
    mediaRequested.current.add(game.id);
    void fetch(`/api/games/${game.id}/media`, { method: "POST" })
      .then((response) => (response.status === 200 ? response.json() : null))
      .then((updated) => {
        if (updated?.id === game.id && updated.title)
          gameQuery.setData(updated);
      })
      .catch(() => undefined);
  }, [game, gameQuery, isDemo]);

  // Optimistic changes touch one field each, so undoing one never reverts another that
  // succeeded meanwhile (or a refresh that arrived in between).
  function patchPeople(patch: Partial<GamePeople>) {
    peopleQuery.setData((current) => ({ ...(current || people), ...patch }));
  }

  async function setPreference(
    choice: VoteChoice | null,
    reason?: VoteReason | null,
    reasonText?: string | null,
  ) {
    if (!game || !canVote) return;
    const mine: VoteParticipant = {
      id: user!.id,
      name: "Você",
      avatar_url: null,
      reason: choice === "would_not_play" ? reason : null,
      reasonText: choice === "would_not_play" ? reasonText : null,
    };
    const choiceProfiles = {
      would_play: people.choiceProfiles.would_play.filter(
        (person) => person.id !== user!.id,
      ),
      would_not_play: people.choiceProfiles.would_not_play.filter(
        (person) => person.id !== user!.id,
      ),
    };
    if (choice) choiceProfiles[choice] = [...choiceProfiles[choice], mine];
    const voters = [
      ...choiceProfiles.would_play,
      ...choiceProfiles.would_not_play,
    ];
    const previousVote: Partial<GamePeople> = {
      myChoice: people.myChoice,
      myReason: people.myReason,
      myReasonText: people.myReasonText,
      votedByMe: people.votedByMe,
      choiceProfiles: people.choiceProfiles,
      voters: people.voters,
    };
    const next: Partial<GamePeople> = {
      myChoice: choice,
      myReason: choice === "would_not_play" ? reason : null,
      myReasonText: choice === "would_not_play" ? reasonText : null,
      votedByMe: choice !== null,
      choiceProfiles,
      voters,
    };
    if (isDemo) {
      patchPeople(next);
      return;
    }
    const request = choice
      ? supabase.from("votes").upsert(
          {
            user_id: user!.id,
            game_id: game.id,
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
          .eq("game_id", game.id)
          .eq("vote_month", voteMonth);
    await optimistic(
      () => patchPeople(next),
      () => patchPeople(previousVote),
      () => request,
    );
  }

  async function toggleFavorite(favorite = !people.favorite, announce = true) {
    if (!game) return;
    patchPeople({ favorite });
    const saved = await diary.setFavorite(diaryGame!, favorite, {
      quiet: true,
    });
    if (!saved) return patchPeople({ favorite: !favorite });
    if (announce)
      toast.show({
        message: favorite
          ? "Adicionado aos favoritos"
          : "Removido dos favoritos",
        undo: () => void toggleFavorite(!favorite, false),
      });
  }

  async function shareGame() {
    if (!game) return;
    const shareData = {
      title: game.title,
      text: `Veja ${game.title} no Clube do Jogo`,
      url: window.location.href,
    };
    if (navigator.share)
      await navigator.share(shareData).catch(() => undefined);
    else
      await navigator.clipboard
        ?.writeText(window.location.href)
        .then(() => toast.show({ message: "Link copiado" }))
        .catch(() => undefined);
  }

  if (!game && gameQuery.status === "error")
    return (
      <EmptyState
        icon={<CloudOff />}
        title="Não foi possível carregar o jogo"
        message={userErrorMessage(
          gameQuery.error,
          "Verifique sua conexão e tente novamente.",
        )}
        action={
          <Button
            variant="tinted"
            loading={gameQuery.isRefreshing}
            onClick={() => void gameQuery.refresh()}
          >
            Tentar novamente
          </Button>
        }
      />
    );
  if (game === undefined)
    return <DelayedSkeleton loading fallback={<GameSkeleton />} />;
  if (!game)
    return <EmptyState icon={<Gamepad2 />} title="Jogo não encontrado" />;

  const trailer = youtubeEmbedUrl(game.trailer_url);
  const screenshots = game.screenshot_urls || [];
  const galleryImages = Array.from(
    new Set(
      [game.image_url, ...screenshots].filter((url): url is string =>
        Boolean(url),
      ),
    ),
  );
  const choiceCounts = {
    would_play: people.choiceProfiles.would_play.length,
    would_not_play: people.choiceProfiles.would_not_play.length,
  };
  const totalPoints =
    ACTIVE_RANKING_FORMULA === "legacy"
      ? legacyRankingScore(game, people.voters.length, people.completed.length)
      : preferenceRankingScore(choiceCounts);
  const ratingValue =
    game.average_rating === null || game.average_rating === undefined
      ? null
      : Math.max(0, Math.min(10, game.average_rating / 10));
  const orderedPlatforms = (game.platforms || [])
    .map((name, index) => ({
      name,
      platformId: platformId(name) ?? game.platform_ids?.[index] ?? -1,
      index,
    }))
    .sort(
      (first, second) =>
        Number(ownedPlatformIds.has(second.platformId)) -
          Number(ownedPlatformIds.has(first.platformId)) ||
        first.index - second.index,
    );

  const facts = [
    game.release_year,
    game.duration_hours ? `${game.duration_hours} h` : null,
  ].filter(Boolean);
  // Enquanto meus dados do jogo não chegam, as ações reservam o espaço: nada de "Adicionar" virar "Em Meus Jogos".
  const peopleReady =
    peopleQuery.data !== undefined || peopleQuery.status === "error";

  const information: Array<{ label: string; value: React.ReactNode }> = [];
  if (game.release_year)
    information.push({
      label: "Lançamento",
      value: <span className="tabular">{game.release_year}</span>,
    });
  if (game.duration_hours)
    information.push({
      label: "Duração",
      value: <span className="tabular">cerca de {game.duration_hours} h</span>,
    });
  if (game.genres?.length)
    information.push({
      label: game.genres.length === 1 ? "Gênero" : "Gêneros",
      value: game.genres.map(genreLabel).join(", "),
    });
  if (orderedPlatforms.length)
    information.push({
      label: orderedPlatforms.length === 1 ? "Plataforma" : "Plataformas",
      value: (
        <ul className="flex flex-col items-end gap-1">
          {orderedPlatforms.map((platform) => {
            const owned = ownedPlatformIds.has(platform.platformId);
            return (
              <li
                key={platform.name}
                className={cn(
                  "inline-flex items-center gap-1.5",
                  owned && "tone-positive tone-text font-medium",
                )}
              >
                {owned && (
                  <CheckCircle2 aria-hidden className="size-4 shrink-0" />
                )}
                {platform.name}
                {owned && <span className="sr-only"> (você tem)</span>}
              </li>
            );
          })}
        </ul>
      ),
    });

  const overviewContent = (
    <div className="space-y-8">
      {galleryImages.length > 1 && (
        <section>
          <SectionHeader title="Galeria" />
          <div className="-mx-4 mt-2 sm:-mx-8 min-[900px]:-mx-10 min-[1400px]:-mx-14">
            <GameGallery title={game.title} images={galleryImages} />
          </div>
        </section>
      )}

      {!isPreview && <GameMugshots gameId={game.id} title={game.title} />}

      {information.length > 0 && (
        <section>
          <SectionHeader title="Informações" />
          <dl className="card mt-2 divide-y divide-separator overflow-hidden">
            {information.map((row) => (
              <div
                key={row.label}
                className="flex min-h-11 items-start justify-between gap-6 px-4 py-2.5"
              >
                <dt className="shrink-0 text-body text-label-2">{row.label}</dt>
                <dd className="min-w-0 text-right text-body text-label [overflow-wrap:anywhere]">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
          {!!game.catalog_credits?.length && (
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-4 text-footnote text-label-3">
              {game.catalog_credits.map((credit) => (
                <span key={credit.field}>
                  {credit.field}:{" "}
                  <a
                    href={credit.url}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2"
                  >
                    {credit.label}
                  </a>
                  {credit.license && (
                    <>
                      {" "}
                      · colaboradores da Wikipédia,{" "}
                      <a
                        href="https://creativecommons.org/licenses/by-sa/4.0/"
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-2"
                      >
                        {credit.license}
                      </a>
                    </>
                  )}
                </span>
              ))}
            </p>
          )}
        </section>
      )}
    </div>
  );

  const clubVote = !isPreview && clubId && (
    <section className="card p-4">
      <DelayedSkeleton
        loading={!peopleReady}
        fallback={<Skeleton className="h-[6.25rem] w-full coarse:h-[6.5rem]" />}
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-subhead text-label-2">Na votação do clube</h2>
          <PreferenceParticipantsDialog profiles={people.choiceProfiles}>
            {(openAt) => (
              <button
                type="button"
                onClick={() =>
                  openAt(
                    choiceCounts.would_play ? "would_play" : "would_not_play",
                  )
                }
                className="hit text-subhead font-medium text-accent-text"
              >
                Ver quem votou
              </button>
            )}
          </PreferenceParticipantsDialog>
        </div>
        <p className="tabular mt-0.5 text-title1 text-label">
          {totalPoints.toFixed(ACTIVE_RANKING_FORMULA === "legacy" ? 1 : 0)}
          <span className="ml-1.5 text-subhead font-normal text-label-2">
            {Math.abs(totalPoints) === 1 ? "ponto" : "pontos"}
          </span>
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {preferenceOptions.map((option) => {
            const active = people.myChoice === option.value;
            const count = choiceCounts[option.value];
            return (
              <button
                key={option.value}
                type="button"
                disabled={!canVote}
                title={
                  canVote ? undefined : "A votação deste ciclo não está aberta."
                }
                aria-pressed={active}
                aria-label={`${option.label}: ${count} ${count === 1 ? "voto" : "votos"}`}
                onClick={() =>
                  option.value === "would_not_play" && !active
                    ? setReasonOpen(true)
                    : void setPreference(active ? null : option.value)
                }
                className={cn(
                  "flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-button px-3 text-subhead transition-colors duration-150 press:scale-[0.97] disabled:pointer-events-none",
                  option.tone,
                  active
                    ? "tone-soft tone-text font-semibold"
                    : "bg-fill-3 text-label-2 hover:bg-fill-2 hover:text-label",
                )}
              >
                <option.Icon aria-hidden className="size-4 shrink-0" />
                <span className="truncate">{option.label}</span>
                <span className="tabular opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
        {!canVote && (
          <p className="mt-2 text-footnote text-label-2">
            A votação deste ciclo não está aberta.
          </p>
        )}
      </DelayedSkeleton>
    </section>
  );

  return (
    <div className="game-detail-page">
      <GameHero
        title={game.title}
        cover={game.image_url}
        backdrop={screenshots[0]}
        trailer={trailer}
        overlay={
          <>
            <button
              type="button"
              aria-label="Voltar"
              onClick={goBack}
              className={overMediaButton}
            >
              <ChevronLeft aria-hidden strokeWidth={2.4} />
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                aria-label="Compartilhar jogo"
                onClick={() => void shareGame()}
                className={overMediaButton}
              >
                <Share2 aria-hidden />
              </button>
              {!isPreview && isAdmin && (
                <Menu>
                  <MenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Mais ações"
                      className={overMediaButton}
                    >
                      <Ellipsis aria-hidden />
                    </button>
                  </MenuTrigger>
                  <MenuContent>
                    <MenuItem
                      icon={<Crown />}
                      onSelect={() => clubGameDialog.show()}
                    >
                      Gerenciar jogo do clube
                    </MenuItem>
                  </MenuContent>
                </Menu>
              )}
            </div>
          </>
        }
      />

      {/* Celular: capa ao lado do título e tudo em uma coluna. Desktop (como a ficha de filme do Letterboxd):
          capa e ações numa coluna à esquerda; título, sinopse, votação e abas à direita. */}
      <div className="relative mx-auto max-w-3xl min-[900px]:grid min-[900px]:max-w-5xl min-[900px]:grid-cols-[13.5rem_minmax(0,1fr)] min-[900px]:gap-x-10 min-[900px]:px-4 min-[900px]:grid-rows-[auto_auto_auto_1fr] min-[900px]:[grid-template-areas:'poster_title'_'poster_main'_'actions_main'_'._main']">
        <header className="relative -mt-16 flex items-end gap-4 sm:-mt-20 min-[900px]:contents">
          <div className="w-[6.5rem] shrink-0 self-start overflow-hidden rounded-[calc(var(--r-card)-4px)] shadow-[0_10px_30px_rgb(0_0_0/0.45)] ring-1 ring-[rgb(255_255_255/0.08)] sm:w-32 min-[900px]:relative min-[900px]:-mt-32 min-[900px]:!w-full min-[900px]:[grid-area:poster]">
            <GameCover
              src={game.image_url ?? undefined}
              alt={`Capa de ${game.title}`}
              loading="eager"
              className="aspect-[2/3] w-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1 pb-0.5 min-[900px]:self-end min-[900px]:pb-0 min-[900px]:[grid-area:title]">
            <h1 className="font-display text-title2 text-label [overflow-wrap:anywhere] sm:text-title1 min-[900px]:text-large-title">
              {game.title}
            </h1>
            <p className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 text-subhead text-label-2">
              {facts.length > 0 && (
                <span className="tabular">{facts.join(" · ")}</span>
              )}
              {ratingValue !== null && (
                <>
                  {facts.length > 0 && <span aria-hidden>·</span>}
                  <RatingDisplay value={ratingValue} />
                </>
              )}
            </p>
          </div>
        </header>

        {!isPreview && (
          <div className="mt-5 flex min-h-11 gap-2 min-[900px]:mt-4 min-[900px]:flex-wrap min-[900px]:self-start min-[900px]:[grid-area:actions]">
            <Button
              onClick={() => setLogOpen(true)}
              className="min-w-0 flex-1 shrink px-4 sm:flex-none min-[900px]:!basis-full"
            >
              <NotebookPen aria-hidden />
              Registrar
            </Button>
            <GameStatusMenu game={diaryGame!} />
            <IconButton
              label={
                people.favorite
                  ? "Remover dos favoritos"
                  : "Adicionar aos favoritos"
              }
              aria-pressed={people.favorite}
              disabled={!peopleReady}
              onClick={() => void toggleFavorite()}
              className={cn(
                people.favorite && "text-sys-pink hover:text-sys-pink",
              )}
            >
              <Heart
                className={cn(
                  "transition-transform duration-200",
                  people.favorite && "scale-110 fill-current",
                )}
              />
            </IconButton>
          </div>
        )}

        <div className="mt-5 min-w-0 min-[900px]:mt-4 min-[900px]:[grid-area:main]">
          <div>
            <p
              className={cn(
                "max-w-2xl text-body text-label-2 [overflow-wrap:anywhere]",
                !descriptionExpanded && "line-clamp-4",
              )}
            >
              {game.description || "Sem descrição disponível."}
            </p>
            {game.description && game.description.length > 220 && (
              <button
                type="button"
                aria-expanded={descriptionExpanded}
                onClick={() => setDescriptionExpanded((value) => !value)}
                className="hit mt-1 text-subhead font-medium text-accent-text"
              >
                {descriptionExpanded ? "menos" : "mais"}
              </button>
            )}
          </div>

          <div className="mt-6 space-y-6">
            {clubVote}
            {!isPreview ? (
              <>
                <Segmented
                  label="Seções do jogo"
                  value={activeTab}
                  onChange={setActiveTab}
                  options={tabs}
                  className="flex w-full"
                />
                <div className="min-h-[40dvh]">
                  {activeTab === "overview" && overviewContent}
                  {activeTab === "progress" && <ProgressList game={game} />}
                  {activeTab === "notes" && <NotesChat game={game} />}
                </div>
              </>
            ) : (
              overviewContent
            )}
          </div>
        </div>
      </div>
      {!isPreview && <ClubGameAdminDialog game={game} variant="none" />}
      {!isPreview && (
        <LogGameSheet
          open={logOpen}
          onOpenChange={setLogOpen}
          game={diaryGame}
        />
      )}
      <VoteReasonDialog
        open={reasonOpen}
        initialReason={people.myReason}
        initialText={people.myReasonText}
        onOpenChange={setReasonOpen}
        onConfirm={(reason, reasonText) => {
          setReasonOpen(false);
          void setPreference("would_not_play", reason, reasonText);
        }}
      />
    </div>
  );
}
