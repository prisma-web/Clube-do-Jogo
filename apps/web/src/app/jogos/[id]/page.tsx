"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ChevronLeft,
  CloudOff,
  Crown,
  Ellipsis,
  Gamepad2,
  ListPlus,
  LogIn,
  NotebookPen,
  Pencil,
  Share2,
  Trash2,
} from "lucide-react";
import { genreLabels, platformLabel } from "@clube-do-jogo/domain";
import { platformId } from "@/lib/catalog-taxonomy";
import { fetchGame, fetchUserPlatforms } from "@/lib/data";
import { clientLocalDevelopment } from "@/lib/local-preview";
import type { Game, UserPlatform } from "@/lib/types";
import { cn, youtubeEmbedUrl } from "@/lib/utils";
import {
  diaryKeys,
  fetchGameClubRelations,
  fetchGameDiary,
  fetchGameNotesCount,
  fetchIsFavorite,
  type DiaryEntry,
  type DiaryGame,
  type GameClubRelation,
  type GameDiary,
} from "@/lib/diary";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useUrlDialog } from "@/hooks/use-url-state";
import { useClub, type Club } from "@/components/club-provider";
import { GameGallery } from "@/components/game-gallery";
import { GameMugshots } from "@/components/game-mugshots";
import { GameCover } from "@/components/game-cover";
import { RatingDisplay } from "@/components/rating-slider";
import { GameHero, overMediaButton } from "@/components/game-hero";
import { ClubGameAdminDialog, clubGameDialogId } from "@/components/club-game-admin-dialog";
import { CustomGameBadge } from "@/components/custom-game/custom-game-badge";
import { CustomGameSheet } from "@/components/custom-game/custom-game-sheet";
import { Confirm } from "@/components/ui/confirm";
import { deleteCustomGame } from "@/lib/custom-games";
import { Button, ButtonLink, buttonClass } from "@/components/ui/button";
import { useSignInHref } from "@/components/public-chrome";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader, useAppBack } from "@/components/ui/page";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { DelayedSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { LogDetailSheet } from "@/components/diary/log-detail-sheet";
import { LogGameSheet } from "@/components/diary/log-game-sheet";
import { personal, useDiary } from "@/components/diary/scope";
import { LikeButton, heartColor } from "@/components/ui/like";
import { useDiaryActions } from "@/components/diary/use-diary-actions";
import { AddToListSheet } from "@/components/game/add-to-list-sheet";
import { ClubRelations } from "@/components/game/club-relations";
import { YourSummary } from "@/components/game/your-summary";
import { userErrorMessage } from "@/lib/user-errors";
import { ImageViewer } from "@/components/image-viewer";
import { GameSkeleton } from "./skeleton";

/** One fact in the Informações card: the label above its value; `wide` takes the whole row. */
function Fact({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <dt className="text-footnote text-label-2">{label}</dt>
      <dd className="mt-0.5 text-body text-label [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** "⋯" item for one club the person administers: opens the admin dialog for that club. */
function AdminClubItem({ club, gameId }: { club: Club; gameId: string }) {
  const dialog = useUrlDialog(clubGameDialogId(club), { item: gameId });
  return (
    <MenuItem icon={<Crown />} onSelect={() => dialog.show()}>
      {club.name}
    </MenuItem>
  );
}

/**
 * The sharp cover beside the title. With art, it is a button that opens the image viewer on the cover alone
 * (`?modal=gallery&source=game-cover`, so Back closes it); the gallery below shows only screenshots.
 */
function ZoomableCover({ src, title, className, children }: { src: string | null | undefined; title: string; className: string; children: React.ReactNode }) {
  const viewer = useUrlDialog("gallery", { source: "game-cover" });
  if (!src || src === "/game-placeholder.svg") return <div className={className}>{children}</div>;
  return (
    <>
      <button
        type="button"
        onClick={() => viewer.show()}
        aria-label="Ampliar capa"
        className={cn("block cursor-zoom-in text-left transition-transform duration-150 press:scale-[0.97]", className)}
      >
        {children}
      </button>
      <ImageViewer
        title={`capa de ${title}`}
        images={[src]}
        open={viewer.open}
        onOpenChange={(open) => {
          if (!open) viewer.close();
        }}
        activeIndex={0}
        onActiveIndexChange={() => {}}
      />
    </>
  );
}

/**
 * Ficha do jogo, catálogo primeiro (docs/phase3-redesign.md §1). Nada aqui lê o clube ativo: as
 * ações e o resumo são do diário da pessoa; as relações com clubes vêm de todos os clubes dela, no fim.
 * Ordem: pano de fundo → capa, título e fatos → ações pessoais → resumo pessoal → sinopse → galeria →
 * informações → personagens → nos seus clubes.
 */
function GamePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const isPreview = searchParams.get("preview") === "1";
  const { supabase, userId, isDemo } = useDiary();
  const { clubs } = useClub();
  const router = useRouter();
  const goBack = useAppBack("/jogos");
  const toast = useToast();
  const diary = useDiaryActions();
  const signedIn = Boolean(userId);
  const signIn = useSignInHref();

  const gameQuery = useStaleQuery(`game:${params.id}`, () => fetchGame(supabase, params.id, isDemo, { signedIn }));
  const mineQuery = useStaleQuery<GameDiary>(
    diaryKeys.game(params.id),
    () => (isDemo ? Promise.resolve({ status: null, logs: [] }) : fetchGameDiary(supabase, userId!, params.id)),
    signedIn,
  );
  const favoriteQuery = useStaleQuery<boolean>(
    diaryKeys.favorite(params.id),
    () => (isDemo ? Promise.resolve(false) : fetchIsFavorite(supabase, userId!, params.id)),
    signedIn,
  );
  const notesQuery = useStaleQuery<number>(
    diaryKeys.gameNotes(params.id),
    () => (isDemo ? Promise.resolve(0) : fetchGameNotesCount(supabase, userId!, params.id)),
    signedIn && !isPreview,
  );
  const relationsQuery = useStaleQuery<GameClubRelation[]>(
    diaryKeys.gameClubs(params.id),
    () => (isDemo ? Promise.resolve([]) : fetchGameClubRelations(supabase, params.id)),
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
  // A club custom game can only be the game of its own club.
  const adminClubs = clubs.filter(
    (club) =>
      (club.role === "owner" || club.role === "admin") &&
      (!game?.custom_club_id || club.id === game.custom_club_id),
  );
  const customClub = game?.custom_club_id ? clubs.find((club) => club.id === game.custom_club_id) : undefined;
  // The creator (still a member) or an admin of its club edits a custom game; a merged one is history.
  const canEditCustom = Boolean(
    game?.custom_club_id &&
      !game.merged_into &&
      customClub &&
      (game.created_by === userId || customClub.role === "owner" || customClub.role === "admin"),
  );
  const [customEditOpen, setCustomEditOpen] = useState(false);
  const [customDeleteOpen, setCustomDeleteOpen] = useState(false);

  // A custom game the catalog replaced: everything moved to the official game, so open that one.
  useEffect(() => {
    if (game?.merged_into) router.replace(`/jogos/${encodeURIComponent(game.merged_into)}`);
  }, [game?.merged_into, router]);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [openedLog, setOpenedLog] = useState<DiaryEntry | null>(null);

  useEffect(() => {
    if (
      isDemo ||
      // Completing the media queues catalog work: a member's request, not a visitor's.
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

  const favorite = favoriteQuery.data ?? false;
  async function toggleFavorite(next = !favorite, announce = true) {
    if (!diaryGame) return;
    favoriteQuery.setData(next);
    const saved = await diary.setFavorite(diaryGame, next, { quiet: true });
    if (!saved) return favoriteQuery.setData(!next);
    if (announce)
      toast.show({
        message: next ? "Adicionado aos favoritos" : "Removido dos favoritos",
        undo: () => void toggleFavorite(!next, false),
      });
  }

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
  // The personal summary sits above the synopsis: the page waits for it (usually already cached
  // by the status menu or the diary) so nothing below jumps when it arrives.
  const mine = mineQuery.data;
  const mineReady = !signedIn || isPreview || mine !== undefined || mineQuery.status === "error";
  if (game === undefined || !mineReady) return <DelayedSkeleton loading fallback={<GameSkeleton />} />;
  if (!game || !diaryGame) return <EmptyState icon={<Gamepad2 />} title="Jogo não encontrado" />;

  const trailer = youtubeEmbedUrl(game.trailer_url);
  // Screenshots only: the cover opens on its own from the poster beside the title.
  const galleryImages = Array.from(
    new Set((game.screenshot_urls || []).filter((url): url is string => Boolean(url) && url !== game.image_url)),
  );
  const ratingValue =
    game.average_rating === null || game.average_rating === undefined
      ? null
      : Math.max(0, Math.min(10, game.average_rating / 10));
  // Owned platforms first; two catalog names with the same short label ("PC", "Microsoft Windows") show once.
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

      {/* Celular: capa ao lado do título e tudo em uma coluna. Desktop (como a ficha de filme do Letterboxd):
          capa, ações e seu resumo numa coluna à esquerda; título, sinopse e o resto à direita. */}
      <div className="relative mx-auto max-w-3xl min-[900px]:grid min-[900px]:max-w-5xl min-[900px]:grid-cols-[13.5rem_minmax(0,1fr)] min-[900px]:grid-rows-[auto_auto_auto_auto_1fr] min-[900px]:gap-x-10 min-[900px]:px-4 min-[900px]:[grid-template-areas:'poster_title'_'poster_main'_'actions_main'_'summary_main'_'._main']">
        <header className="relative -mt-16 flex items-end gap-4 sm:-mt-20 min-[900px]:contents">
          <ZoomableCover
            src={game.image_url}
            title={game.title}
            className="w-[6.5rem] shrink-0 self-start overflow-hidden rounded-[calc(var(--r-card)-4px)] shadow-[0_10px_30px_rgb(0_0_0/0.45)] ring-1 ring-[rgb(255_255_255/0.08)] sm:w-32 min-[900px]:relative min-[900px]:-mt-32 min-[900px]:!w-full min-[900px]:[grid-area:poster]"
          >
            <GameCover
              src={game.image_url ?? undefined}
              alt={`Capa de ${game.title}`}
              loading="eager"
              className="aspect-[2/3] w-full object-cover"
            />
          </ZoomableCover>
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
                  <RatingDisplay value={ratingValue} />
                </>
              )}
            </p>
          </div>
        </header>

        {/* Ações: "Registrar" é a única ação cheia; ♥ e lista são redondas ao lado dele (no desktop, duas
            metades com rótulo embaixo dele). O status mora no cartão de resumo, como uma linha de pop-up. */}
        {personalUi && (
          <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2 min-[900px]:mt-4 min-[900px]:grid-cols-2 min-[900px]:self-start min-[900px]:[grid-area:actions]">
            <Button onClick={() => setLogOpen(true)} className="min-[900px]:col-span-2">
              <NotebookPen aria-hidden />
              Registrar
            </Button>
            <LikeButton
              liked={favorite}
              onLikedChange={(next) => void toggleFavorite(next)}
              aria-label={favorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
              title={favorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
              disabled={favoriteQuery.data === undefined && favoriteQuery.status !== "error"}
              className={buttonClass({
                variant: "gray",
                className: cn("w-11 px-0 min-[900px]:w-auto min-[900px]:px-3", favorite && heartColor),
              })}
            >
              <span className="hidden text-subhead min-[900px]:inline">Favorito</span>
            </LikeButton>
            <Button
              variant="gray"
              aria-label="Adicionar a uma lista"
              title="Adicionar a uma lista"
              onClick={() => setListOpen(true)}
              className="w-11 px-0 min-[900px]:w-auto min-[900px]:px-3"
            >
              <ListPlus aria-hidden />
              <span className="hidden text-subhead min-[900px]:inline">Lista</span>
            </Button>
          </div>
        )}

        {/* Sem conta: ler é aberto, fazer pede a conta. Um só convite no lugar das ações, que volta para esta ficha. */}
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

        {personalUi && (
          <YourSummary
            game={diaryGame}
            diary={mine || { status: null, logs: [] }}
            notes={notesQuery.data}
            onOpenLog={setOpenedLog}
            className="mt-3 min-[900px]:self-start min-[900px]:[grid-area:summary]"
          />
        )}

        <div className="mt-6 min-w-0 space-y-8 min-[900px]:mt-4 min-[900px]:[grid-area:main]">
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

          {galleryImages.length > 0 && (
            <section>
              <SectionHeader title="Galeria" />
              <div className="-mx-4 mt-2 sm:-mx-8 min-[900px]:-mx-10 min-[1400px]:-mx-14">
                <GameGallery title={game.title} images={galleryImages} />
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
            clubs={[customClub]}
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
        <>
          <LogGameSheet open={logOpen} onOpenChange={setLogOpen} game={diaryGame} />
          <AddToListSheet open={listOpen} onOpenChange={setListOpen} game={diaryGame} />
          <LogDetailSheet entry={openedLog} onClose={() => setOpenedLog(null)} />
        </>
      )}
    </div>
  );
}

export default personal(GamePage);
