"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { useAppRouter } from "@/hooks/use-app-router";
import {
  CheckCircle2,
  ChevronLeft,
  CloudOff,
  Crown,
  Ellipsis,
  Gamepad2,
  LogIn,
  Pencil,
  Share2,
  Trash2,
} from "lucide-react";
import { fetchFollowedRegistros, type FollowedRegistro } from "@clube-do-jogo/data";
import { GAME_STATUS_LABELS, gameDescriptionPreview, genreLabels, latestRegistro, platformLabel, registroLabels } from "@clube-do-jogo/domain";
import { platformId } from "@clube-do-jogo/domain/catalog-taxonomy";
import { fetchGame, fetchUserPlatforms } from "@/lib/data";
import { clientLocalDevelopment } from "@/lib/local-preview";
import type { Game, UserPlatform } from "@/lib/types";
import { cn, youtubeEmbedUrl } from "@/lib/utils";
import { diaryKeys } from "@/lib/diary";
import { fetchGameClubRelations, type DiaryGame, type GameClubRelation } from "@clube-do-jogo/data";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useUrlDialog } from "@/hooks/use-url-state";
import { useClub, type Club } from "@/components/club-provider";
import { GameGallery } from "@/components/game-gallery";
import { GameMugshots } from "@/components/game-mugshots";
import { ZoomableImage } from "@/components/zoomable-image";
import { GameCover } from "@/components/game-cover";
import { GameHero, overMediaButton } from "@/components/game-hero";
import { ClubGameAdminDialog, clubGameDialogId } from "@/components/club-game-admin-dialog";
import { CustomGameBadge } from "@/components/custom-game/custom-game-badge";
import { CustomGameSheet } from "@/components/custom-game/custom-game-sheet";
import { Confirm } from "@/components/ui/confirm";
import { deleteCustomGame } from "@/lib/custom-games";
import { Button, ButtonLink } from "@/components/ui/button";
import { useSignInHref } from "@/components/public-chrome";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader, useAppBack } from "@/components/ui/page";
import { ListSection } from "@/components/ui/list";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { DelayedSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import Link from "@/components/app-link";
import { registrosHref } from "@/components/diary/parts";
import { personal, useDiary } from "@/components/diary/scope";
import { AverageRating } from "@/components/diary/stars";
import { AddToListSheet } from "@/components/game/add-to-list-sheet";
import { ClubRelations } from "@/components/game/club-relations";
import { GameTiles } from "@/components/game/game-tiles";
import { RegistroActions } from "@/components/registros/registro-actions";
import { FollowedRegistroRow, RegistroRow } from "@/components/registros/registro-row";
import { useGameActions } from "@/components/registros/use-game-actions";
import { useGameRegistros } from "@/components/registros/use-registros";
import { userErrorMessage } from "@/lib/user-errors";
import { GameSkeleton } from "./skeleton";

function Fact({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <dt className="text-footnote text-label-2">{label}</dt>
      <dd className="mt-0.5 text-body text-label [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function AdminClubItem({ club, gameId }: { club: Club; gameId: string }) {
  const dialog = useUrlDialog(clubGameDialogId(club), { item: gameId });
  return (
    <MenuItem icon={<Crown />} onSelect={() => dialog.show()}>
      {club.name}
    </MenuItem>
  );
}

function GamePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const isPreview = searchParams.get("preview") === "1";
  const { supabase, userId, isDemo } = useDiary();
  const { clubs } = useClub();
  const router = useAppRouter();
  const goBack = useAppBack("/jogos");
  const toast = useToast();
  const { edit } = useGameActions();
  const signedIn = Boolean(userId);
  const signIn = useSignInHref();

  const gameQuery = useStaleQuery(`game:${params.id}`, () => fetchGame(supabase, params.id, isDemo, { signedIn }));
  const mineQuery = useGameRegistros(params.id);
  const relationsQuery = useStaleQuery<GameClubRelation[]>(
    diaryKeys.gameClubs(params.id),
    () => (isDemo ? Promise.resolve([]) : fetchGameClubRelations(supabase, params.id)),
    signedIn && !isPreview,
  );
  const followedQuery = useStaleQuery<FollowedRegistro[]>(
    diaryKeys.followedRegistros(params.id),
    () => (isDemo ? Promise.resolve([]) : fetchFollowedRegistros(supabase, params.id)),
    signedIn && !isPreview,
  );
  const platformsQuery = useStaleQuery<UserPlatform[]>(
    `user-platforms:${userId}`,
    () => fetchUserPlatforms(supabase, userId!, isDemo),
    signedIn,
  );
  const mediaRequested = useRef(new Set<string>());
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
  const ownedPlatformIds = new Set((platformsQuery.data || []).map((platform) => platform.igdb_platform_id));
  const adminClubs = clubs.filter(
    (club) =>
      (club.role === "owner" || club.role === "admin") &&
      (!game?.custom_club_id || club.id === game.custom_club_id),
  );
  const customClub = game?.custom_club_id ? clubs.find((club) => club.id === game.custom_club_id) : undefined;
  const canEditCustom = Boolean(
    game?.custom_club_id &&
      !game.merged_into &&
      customClub &&
      (game.created_by === userId || customClub.role === "owner" || customClub.role === "admin"),
  );
  const [customEditOpen, setCustomEditOpen] = useState(false);
  const [customDeleteOpen, setCustomDeleteOpen] = useState(false);

  useEffect(() => {
    if (game?.merged_into) router.replace(`/jogos/${encodeURIComponent(game.merged_into)}`);
  }, [game?.merged_into, router]);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  useEffect(() => {
    if (
      isDemo ||
      !signedIn ||
      (clientLocalDevelopment() && process.env.NEXT_PUBLIC_LOCAL_CATALOG_FULLSTACK === "true") ||
      !game ||
      game.custom_club_id ||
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
      .then((updated: Game | null) => {
        if (updated?.id === game.id && updated.title) gameQuery.setData(updated);
      })
      .catch(() => undefined);
  }, [game, gameQuery, isDemo, signedIn]);

  async function shareGame() {
    if (!game) return;
    const url = `${window.location.origin}/jogos/${encodeURIComponent(game.id)}`;
    const shareData = { title: game.title, text: `Veja ${game.title} no Clube do Jogo`, url };
    if (navigator.share) await navigator.share(shareData).catch(() => undefined);
    else
      await navigator.clipboard
        ?.writeText(url)
        .then(() => toast.show({ message: "Link copiado" }))
        .catch(() => undefined);
  }

  if (!game && gameQuery.status === "error")
    return (
      <EmptyState
        icon={<CloudOff />}
        title="Não foi possível carregar o jogo"
        message={userErrorMessage(gameQuery.error, "Verifique sua conexão e tente novamente.")}
        action={
          <Button variant="tinted" loading={gameQuery.isRefreshing} onClick={() => void gameQuery.refresh()}>
            Tentar novamente
          </Button>
        }
      />
    );
  const mine = mineQuery.data ?? (mineQuery.status === "error" ? { status: null, registros: [] } : undefined);
  const mineReady = !signedIn || isPreview || (mine !== undefined && (followedQuery.data !== undefined || followedQuery.status === "error"));
  if (game === undefined || !mineReady) return <DelayedSkeleton loading fallback={<GameSkeleton />} />;
  if (!game || !diaryGame) return <EmptyState icon={<Gamepad2 />} title="Jogo não encontrado" />;

  const trailer = youtubeEmbedUrl(game.trailer_url);
  const description = gameDescriptionPreview(game.description, 220);
  const galleryImages = Array.from(
    new Set((game.screenshot_urls || []).filter((url): url is string => Boolean(url) && url !== game.image_url)),
  );
  const ratingValue =
    game.average_rating === null || game.average_rating === undefined
      ? null
      : Math.max(0, Math.min(10, game.average_rating / 10));
  const orderedPlatforms = Array.from(
    (game.platforms || [])
      .map((name, index) => ({
        label: platformLabel(name),
        owned: ownedPlatformIds.has(platformId(name) ?? game.platform_ids?.[index] ?? -1),
        index,
      }))
      .reduce((byLabel, platform) => {
        const seen = byLabel.get(platform.label);
        if (!seen) byLabel.set(platform.label, platform);
        else if (platform.owned) seen.owned = true;
        return byLabel;
      }, new Map<string, { label: string; owned: boolean; index: number }>())
      .values(),
  ).sort((first, second) => Number(second.owned) - Number(first.owned) || first.index - second.index);
  const genres = genreLabels(game.genres);
  const facts = [game.release_year, game.duration_hours ? `${game.duration_hours} h` : null].filter(Boolean);
  const hasInformation = Boolean(game.release_year || game.duration_hours || genres.length || orderedPlatforms.length);

  const personalUi = signedIn && !isPreview;
  const latest = mine && (latestRegistro(mine.registros) ?? mine.registros[0]);

  return (
    <div className="game-detail-page">
      <GameHero
        title={game.title}
        cover={game.image_url}
        trailer={trailer}
        leading={
          <button type="button" aria-label="Voltar" onClick={goBack} className={overMediaButton}>
            <ChevronLeft aria-hidden strokeWidth={2.4} />
          </button>
        }
        trailing={
          <div className="flex gap-2">
            <button type="button" aria-label="Compartilhar jogo" onClick={() => void shareGame()} className={overMediaButton}>
              <Share2 aria-hidden />
            </button>
            {personalUi && (adminClubs.length > 0 || canEditCustom) && (
              <Menu>
                <MenuTrigger asChild>
                  <button type="button" aria-label="Mais ações" className={overMediaButton}>
                    <Ellipsis aria-hidden />
                  </button>
                </MenuTrigger>
                <MenuContent align="end">
                  {canEditCustom && (
                    <>
                      <MenuItem icon={<Pencil />} onSelect={() => setCustomEditOpen(true)}>
                        Editar jogo personalizado
                      </MenuItem>
                      <MenuItem icon={<Trash2 />} destructive onSelect={() => setCustomDeleteOpen(true)}>
                        Excluir jogo personalizado
                      </MenuItem>
                    </>
                  )}
                  {adminClubs.length > 0 && <MenuLabel>Definir como jogo do clube</MenuLabel>}
                  {adminClubs.map((club) => (
                    <AdminClubItem key={club.id} club={club} gameId={game.id} />
                  ))}
                </MenuContent>
              </Menu>
            )}
          </div>
        }
      />

      <div className="relative mx-auto max-w-3xl min-[900px]:grid min-[900px]:max-w-5xl min-[900px]:grid-cols-[16.5rem_minmax(0,1fr)] min-[900px]:grid-rows-[auto_auto_auto_auto_1fr] min-[900px]:gap-x-10 min-[900px]:px-4 min-[900px]:[grid-template-areas:'poster_title'_'poster_main'_'actions_main'_'summary_main'_'._main']">
        <header className="relative -mt-16 flex items-end gap-4 sm:-mt-20 min-[900px]:contents">
          <ZoomableImage
            source="game-cover"
            src={game.image_url === "/game-placeholder.svg" ? null : game.image_url}
            label="Ampliar capa"
            title={`capa de ${game.title}`}
            className="w-[6.5rem] shrink-0 self-start overflow-hidden rounded-[calc(var(--r-card)-4px)] shadow-[0_10px_30px_rgb(0_0_0/0.45)] ring-1 ring-[rgb(255_255_255/0.08)] sm:w-32 min-[900px]:relative min-[900px]:-mt-32 min-[900px]:!w-full min-[900px]:[grid-area:poster]"
          >
            <GameCover
              src={game.image_url ?? undefined}
              alt={`Capa de ${game.title}`}
              loading="eager"
              className="aspect-[2/3] w-full object-cover"
            />
          </ZoomableImage>
          <div className="min-w-0 flex-1 pb-0.5 min-[900px]:self-end min-[900px]:pb-0 min-[900px]:[grid-area:title]">
            <h1 className="font-display text-title2 text-label [overflow-wrap:anywhere] sm:text-title1 min-[900px]:text-large-title">
              {game.title}
            </h1>
            <CustomGameBadge game={game} className="mt-1.5" />
            <p className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 text-subhead text-label-2">
              {facts.length > 0 && <span className="tabular">{facts.join(" · ")}</span>}
              {ratingValue !== null && (
                <>
                  {facts.length > 0 && <span aria-hidden>·</span>}
                  <AverageRating value={ratingValue} />
                </>
              )}
            </p>
            {personalUi && (
              <p className="min-h-5 text-subhead font-semibold text-label">{mine?.status && GAME_STATUS_LABELS[mine.status]}</p>
            )}
          </div>
        </header>

        {personalUi && mine && (
          <div className="mt-4 space-y-2.5 min-[900px]:self-start min-[900px]:[grid-area:actions]">
            <RegistroActions game={diaryGame} registros={mine} className="min-[900px]:gap-1.5 min-[900px]:[&>button]:text-footnote" />
            <GameTiles game={diaryGame} status={mine.status} onAddToList={() => setListOpen(true)} />
          </div>
        )}

        {!signedIn && (
          <div className="mt-5 min-[900px]:mt-4 min-[900px]:self-start min-[900px]:[grid-area:actions]">
            <ButtonLink href={signIn} block>
              <LogIn aria-hidden />
              Entrar para registrar
            </ButtonLink>
            <p className="mt-2 text-center text-footnote text-label-2">
              Com uma conta você registra, avalia, favorita e monta listas.
            </p>
          </div>
        )}

        {personalUi && latest && (
          <section aria-labelledby="seus-registros" className="mt-3 min-[900px]:self-start min-[900px]:[grid-area:summary]">
            <Link href={registrosHref(game.id)} className="flex min-h-11 items-center justify-between gap-3 rounded-button px-4">
              <h2 id="seus-registros" className="list-title">
                {registroLabels.section}
              </h2>
              <span className="text-subhead font-medium text-accent-text">{registroLabels.all}</span>
            </Link>
            <ul className="card overflow-hidden">
              <RegistroRow registro={latest} onOpen={() => void edit(diaryGame, latest)} />
            </ul>
          </section>
        )}

        <div className="mt-6 min-w-0 space-y-8 min-[900px]:mt-4 min-[900px]:[grid-area:main]">
          {personalUi && Boolean(followedQuery.data?.length) && (
            <ListSection title={registroLabels.followed}>
              {followedQuery.data?.map((followed) => <FollowedRegistroRow key={followed.registro.id} followed={followed} />)}
            </ListSection>
          )}

          <div>
            <p
              className={cn(
                "max-w-2xl text-body text-label-2 [overflow-wrap:anywhere]",
                !descriptionExpanded && "line-clamp-4",
              )}
            >
              {description.text}
            </p>
            {description.hasMore && (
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

          {galleryImages.length > 0 && (
            <section>
              <SectionHeader title="Galeria" />
              <div className="-mx-4 mt-2 sm:-mx-8 min-[900px]:-mx-10 min-[1400px]:-mx-14">
                <GameGallery gameId={game.id} title={game.title} images={galleryImages} />
              </div>
            </section>
          )}

          {hasInformation && (
            <section>
              <SectionHeader title="Informações" />
              <dl className="card mt-2 grid grid-cols-2 gap-x-6 gap-y-4 p-4">
                {!!game.release_year && (
                  <Fact label="Lançamento">
                    <span className="tabular">{game.release_year}</span>
                  </Fact>
                )}
                {!!game.duration_hours && (
                  <Fact label="Duração">
                    <span className="tabular">cerca de {game.duration_hours} h</span>
                  </Fact>
                )}
                {genres.length > 0 && (
                  <Fact label={genres.length === 1 ? "Gênero" : "Gêneros"} wide>
                    {genres.join(" · ")}
                  </Fact>
                )}
                {orderedPlatforms.length > 0 && (
                  <Fact label={orderedPlatforms.length === 1 ? "Plataforma" : "Plataformas"} wide>
                    <ul className="flex flex-wrap gap-1.5 pt-0.5">
                      {orderedPlatforms.map((platform) => (
                        <li
                          key={platform.label}
                          className={cn(
                            "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-subhead",
                            platform.owned ? "tone-positive tone-soft tone-text font-medium" : "bg-fill-3 text-label",
                          )}
                        >
                          {platform.owned && <CheckCircle2 aria-hidden className="-ml-0.5 size-3.5 shrink-0" />}
                          {platform.label}
                          {platform.owned && <span className="sr-only"> (você tem)</span>}
                        </li>
                      ))}
                    </ul>
                  </Fact>
                )}
              </dl>
              {!!game.catalog_credits?.length && (
                <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-4 text-footnote text-label-3">
                  {game.catalog_credits.map((credit) => (
                    <span key={credit.field}>
                      {credit.field}:{" "}
                      <a href={credit.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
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

          {!isPreview && !game.custom_club_id && <GameMugshots gameId={game.id} title={game.title} />}

          {personalUi && <ClubRelations relations={relationsQuery.data || []} />}
        </div>
      </div>

      {personalUi &&
        adminClubs.map((club) => <ClubGameAdminDialog key={club.id} game={game} club={club} variant="none" />)}
      {canEditCustom && customClub && (
        <>
          <CustomGameSheet
            open={customEditOpen}
            onOpenChange={setCustomEditOpen}
            club={customClub}
            game={game}
            onSaved={(saved) => gameQuery.setData(saved)}
          />
          <Confirm
            open={customDeleteOpen}
            onOpenChange={setCustomDeleteOpen}
            title="Excluir jogo personalizado?"
            message="Só dá para excluir um jogo que ainda não foi usado no clube (votos, ciclo ou diário)."
            confirmLabel="Excluir"
            destructive
            onConfirm={async () => {
              try {
                await deleteCustomGame(supabase, game.id);
                toast.show({ message: `${game.title} foi excluído` });
                goBack();
              } catch (error) {
                toast.show({ message: userErrorMessage(error, "Não foi possível excluir o jogo.") });
              }
            }}
          />
        </>
      )}
      {personalUi && (
        <AddToListSheet open={listOpen} onOpenChange={setListOpen} game={diaryGame} />
      )}
    </div>
  );
}

export default personal(GamePage);
