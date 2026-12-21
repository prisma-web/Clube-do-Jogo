"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { useNav } from "@/hooks/use-nav-target";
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
import { account, diaryGameOf, keys, useClientSession, useFollowedRegistros, useGame, useGameClubRelations, useGameMediaEnrichment, useGameRegistros, useMyPlatforms, writeQuery } from "@clube-do-jogo/client";
import { useQueryClient } from "@tanstack/react-query";
import { canEditCustomGame, clubGameAdminLabels, customGameLabels, GAME_STATUS_LABELS, gameDescriptionPreview, gameGalleryImages, genreLabels, latestRegistro, orderedGamePlatforms, registroLabels } from "@clube-do-jogo/domain";
import type { Game } from "@/lib/types";
import { cn, youtubeEmbedUrl } from "@/lib/utils";
import type { DiaryGame } from "@clube-do-jogo/data";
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
import { deleteCustomGame } from "@clube-do-jogo/data";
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
import { personal } from "@/components/diary/scope";
import { AverageRating } from "@/components/diary/stars";
import { AddToListSheet } from "@/components/game/add-to-list-sheet";
import { ClubRelations } from "@/components/game/club-relations";
import { GameTiles } from "@/components/game/game-tiles";
import { RegistroActions } from "@/components/registros/registro-actions";
import { FollowedRegistroRow, RegistroRow } from "@/components/registros/registro-row";
import { useGameActions } from "@/components/registros/use-game-actions";
import { userErrorMessage } from "@/lib/user-errors";
import { gameGridClass, GameHeading, gamePosterClass } from "@/components/game/game-heading";
import { GameSkeleton } from "./game-skeleton";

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
  const session = useClientSession();
  const { userId } = session;
  const queryClient = useQueryClient();
  const { clubs } = useClub();
  const nav = useNav();
  const goBack = useAppBack("/jogos");
  const toast = useToast();
  const { edit } = useGameActions();
  const signedIn = Boolean(userId);
  const signIn = useSignInHref();

  const gameQuery = useGame(params.id);
  const mineQuery = useGameRegistros(params.id);
  const relationsQuery = useGameClubRelations(params.id, !isPreview);
  const followedQuery = useFollowedRegistros(params.id, signedIn && !isPreview);
  const platformsQuery = useMyPlatforms();
  const game = gameQuery.data;
  useGameMediaEnrichment(game);
  const diaryGame = useMemo<DiaryGame | null>(() => (game ? diaryGameOf(game) : null), [game]);
  const ownedPlatformIds = new Set((platformsQuery.data || []).map((platform) => platform.igdb_platform_id));
  const adminClubs = clubs.filter(
    (club) =>
      (club.role === "owner" || club.role === "admin") &&
      (!game?.custom_club_id || club.id === game.custom_club_id),
  );
  const customClub = game?.custom_club_id ? clubs.find((club) => club.id === game.custom_club_id) : undefined;
  const canEditCustom = canEditCustomGame(game, customClub, userId);
  const [customEditOpen, setCustomEditOpen] = useState(false);
  const [customDeleteOpen, setCustomDeleteOpen] = useState(false);

  useEffect(() => {
    if (game?.merged_into) nav.replace(`/jogos/${encodeURIComponent(game.merged_into)}`);
  }, [game?.merged_into, nav]);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [listOpen, setListOpen] = useState(false);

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

  if (game === undefined && gameQuery.error)
    return (
      <EmptyState
        icon={<CloudOff />}
        title="Não foi possível carregar o jogo"
        message={userErrorMessage(gameQuery.error, "Verifique sua conexão e tente novamente.")}
        action={
          <Button variant="tinted" loading={gameQuery.isRefetching} onClick={() => void gameQuery.refetch()}>
            Tentar novamente
          </Button>
        }
      />
    );
  const mine = mineQuery.data ?? (mineQuery.error ? { status: null, registros: [] } : undefined);
  const mineReady = !signedIn || isPreview || (mine !== undefined && (followedQuery.data !== undefined || followedQuery.error !== null));
  if (game === undefined || !mineReady) return <DelayedSkeleton loading fallback={<GameSkeleton known={game} />} />;
  if (!game || !diaryGame) return <EmptyState icon={<Gamepad2 />} title="Jogo não encontrado" />;

  const trailer = youtubeEmbedUrl(game.trailer_url);
  const description = gameDescriptionPreview(game.description, 220);
  const galleryImages = gameGalleryImages(game);
  const ratingValue =
    game.average_rating === null || game.average_rating === undefined
      ? null
      : Math.max(0, Math.min(10, game.average_rating / 10));
  const orderedPlatforms = orderedGamePlatforms(game, ownedPlatformIds);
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
                  <button type="button" aria-label={clubGameAdminLabels.moreActions} className={overMediaButton}>
                    <Ellipsis aria-hidden />
                  </button>
                </MenuTrigger>
                <MenuContent align="end">
                  {canEditCustom && (
                    <>
                      <MenuItem icon={<Pencil />} onSelect={() => setCustomEditOpen(true)}>
                        {customGameLabels.editTitle}
                      </MenuItem>
                      <MenuItem icon={<Trash2 />} destructive onSelect={() => setCustomDeleteOpen(true)}>
                        {customGameLabels.deleteAction}
                      </MenuItem>
                    </>
                  )}
                  {adminClubs.length > 0 && <MenuLabel>{clubGameAdminLabels.section}</MenuLabel>}
                  {adminClubs.map((club) => (
                    <AdminClubItem key={club.id} club={club} gameId={game.id} />
                  ))}
                </MenuContent>
              </Menu>
            )}
          </div>
        }
      />

      <div className={gameGridClass}>
        <GameHeading
          title={game.title}
          poster={
            <ZoomableImage
              source="game-cover"
              src={game.image_url === "/game-placeholder.svg" ? null : game.image_url}
              label="Ampliar capa"
              title={`capa de ${game.title}`}
              className={gamePosterClass}
            >
              <GameCover
                src={game.image_url ?? undefined}
                alt={`Capa de ${game.title}`}
                loading="eager"
                hero
                className="aspect-[2/3] w-full object-cover"
              />
            </ZoomableImage>
          }
          badge={<CustomGameBadge game={game} className="mt-1.5" />}
          meta={
            <>
              {facts.length > 0 && <span className="tabular">{facts.join(" · ")}</span>}
              {ratingValue !== null && (
                <>
                  {facts.length > 0 && <span aria-hidden>·</span>}
                  <AverageRating value={ratingValue} />
                </>
              )}
            </>
          }
          status={
            personalUi && <p className="min-h-5 text-subhead font-semibold text-label">{mine?.status && GAME_STATUS_LABELS[mine.status]}</p>
          }
        />

        {personalUi && mine && (
          <div data-reveal className="mt-4 space-y-2.5 min-[900px]:self-start min-[900px]:[grid-area:actions]">
            <RegistroActions game={diaryGame} registros={mine} className="min-[900px]:gap-1.5 min-[900px]:[&>button]:text-footnote" />
            <GameTiles game={diaryGame} status={mine.status} onAddToList={() => setListOpen(true)} />
          </div>
        )}

        {!signedIn && (
          <div data-reveal className="mt-5 min-[900px]:mt-4 min-[900px]:self-start min-[900px]:[grid-area:actions]">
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
          <section data-reveal aria-labelledby="seus-registros" className="mt-3 min-[900px]:self-start min-[900px]:[grid-area:summary]">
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

        <div data-reveal className="mt-6 min-w-0 space-y-8 min-[900px]:mt-4 min-[900px]:[grid-area:main]">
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
            onSaved={(saved) => writeQuery<Game | null>(queryClient, keys.game(session, game.id), saved)}
          />
          <Confirm
            open={customDeleteOpen}
            onOpenChange={setCustomDeleteOpen}
            title={customGameLabels.deleteTitle}
            message={customGameLabels.deleteMessage}
            confirmLabel={customGameLabels.deleteConfirm}
            destructive
            onConfirm={async () => {
              try {
                await deleteCustomGame(account(session), game.id);
                toast.show({ message: customGameLabels.deleted(game.title) });
                goBack();
              } catch (error) {
                toast.show({ message: userErrorMessage(error, customGameLabels.deleteFailed) });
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
