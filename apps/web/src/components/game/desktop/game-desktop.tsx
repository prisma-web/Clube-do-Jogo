"use client";

import { useState } from "react";
import { Bookmark, Link2, LogIn, Play } from "lucide-react";
import {
  canWant,
  GAME_STATUS_LABELS,
  gameClubRelationsTitle,
  gameDescriptionPreview,
  gamePageLabels,
  registroLabels,
  type Game,
  type GameClubRelationSource,
  type GameLog,
  type GamePlatformChip,
  type GameRegistros,
} from "@clube-do-jogo/domain";
import type { DiaryGame, FollowedRegistro } from "@clube-do-jogo/data";
import Link from "@/components/app-link";
import { CustomGameBadge } from "@/components/custom-game/custom-game-badge";
import { registrosHref } from "@/components/diary/parts";
import { AverageRating } from "@/components/diary/stars";
import { GameCover } from "@/components/game-cover";
import { GameMugshots } from "@/components/game-mugshots";
import { ClubRelationRows } from "@/components/game/club-relations";
import { CreditLinks, Fact, PlatformChips } from "@/components/game/game-info";
import { GameTiles } from "@/components/game/game-tiles";
import { useSignInHref } from "@/components/public-chrome";
import { RegistroActions } from "@/components/registros/registro-actions";
import { FollowedRegistroRow, RegistroRow } from "@/components/registros/registro-row";
import { useGameActions } from "@/components/registros/use-game-actions";
import { ButtonLink } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/page";
import { ZoomableImage } from "@/components/zoomable-image";
import { cn } from "@/lib/utils";
import { GameLists, GameReviews, SimilarGames } from "./game-community";
import { GameMedia, type TrailerStage } from "./game-media";
import { GameScene } from "./game-scene";

const HERO_SYNOPSIS = 280;
const actionClass = "inline-flex h-11 items-center gap-2 rounded-button px-5 text-callout font-semibold transition-[background-color,transform] press:scale-[0.96] [&_svg]:size-[1.1em]";
const rowsClass = "-mx-4 [&_a]:rounded-control [&_button]:rounded-control";

export interface GameDesktopProps {
  game: Game;
  diaryGame: DiaryGame;
  mine: GameRegistros | undefined;
  latest: GameLog | undefined;
  followed: readonly FollowedRegistro[];
  relations: readonly GameClubRelationSource[];
  personalUi: boolean;
  signedIn: boolean;
  isPreview: boolean;
  trailer: string | null;
  images: string[];
  rating: number | null;
  genres: readonly string[];
  platforms: readonly GamePlatformChip[];
  moreMenu: React.ReactNode;
  onCopyLink: () => void;
  onAddToList: () => void;
}

function WantButton({ game, status, primary }: { game: DiaryGame; status: GameRegistros["status"]; primary: boolean }) {
  const { want } = useGameActions();
  const wanted = status === "want";
  if (!canWant(status)) return null;
  return (
    <button type="button" aria-pressed={wanted} onClick={() => void want(game, !wanted)} className={cn(actionClass, primary ? "game-scene-primary" : "scene-glass")}>
      <Bookmark aria-hidden className={cn(wanted && "fill-current")} />
      {gamePageLabels.want}
    </button>
  );
}

function AsideSection({ title, action, label, children }: { title: React.ReactNode; action?: React.ReactNode; label?: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="min-w-0">
      <SectionHeader title={title} action={action} />
      <div className="mt-2">{children}</div>
    </section>
  );
}

function You({ game, mine, latest, onAddToList }: { game: DiaryGame; mine: GameRegistros; latest: GameLog | undefined; onAddToList: () => void }) {
  const { edit } = useGameActions();
  return (
    <AsideSection
      title={
        <>
          {gamePageLabels.you}
          {mine.status && <span className="ml-2 font-sans text-subhead font-normal tracking-normal text-label-2">{GAME_STATUS_LABELS[mine.status]}</span>}
        </>
      }
    >
      <RegistroActions game={game} registros={mine} />
      <GameTiles game={game} status={mine.status} onAddToList={onAddToList} hideWant className="mt-2.5" />
      {latest && (
        <section aria-label={registroLabels.section} className="mt-3">
          <ul className={rowsClass}>
            <RegistroRow registro={latest} onOpen={() => void edit(game, latest)} />
          </ul>
          <Link href={registrosHref(game.id)} className="hit mt-1 inline-block text-subhead font-medium text-accent-text">
            {registroLabels.all}
          </Link>
        </section>
      )}
    </AsideSection>
  );
}

function SignInInvite() {
  const signIn = useSignInHref();
  return (
    <section>
      <p className="text-subhead text-label-2">{gamePageLabels.signInHint}</p>
      <ButtonLink href={signIn} variant="gray" className="mt-3">
        <LogIn aria-hidden />
        {gamePageLabels.signIn}
      </ButtonLink>
    </section>
  );
}

export function GameDesktop(props: GameDesktopProps) {
  const { game, diaryGame, mine, latest, followed, relations, personalUi, signedIn, isPreview, trailer, images, rating, genres, platforms, moreMenu } = props;
  const [stage, setStage] = useState<TrailerStage>("idle");
  const signIn = useSignInHref();
  const description = gameDescriptionPreview(game.description, HERO_SYNOPSIS);
  const community = !isPreview && !game.custom_club_id;
  const playable = trailer !== null && stage !== "unavailable";
  const meta = [game.release_year, ...genres, game.duration_hours ? `${game.duration_hours} h` : null].filter(Boolean);
  const hasFacts = Boolean(game.release_year || game.duration_hours || platforms.length || game.catalog_credits?.length);

  return (
    <div className="game-detail-page">
      <GameScene
        title={game.title}
        art={{ image: images[0], trailer, cover: game.image_url }}
        poster={
          <ZoomableImage
            source="game-cover"
            src={game.image_url === "/game-placeholder.svg" ? null : game.image_url}
            label="Ampliar capa"
            title={`capa de ${game.title}`}
            className="game-scene-poster"
          >
            <GameCover src={game.image_url ?? undefined} alt={`Capa de ${game.title}`} loading="eager" hero className="aspect-[2/3] w-full object-cover" />
          </ZoomableImage>
        }
        meta={
          <>
            {meta.map((item) => (
              <span key={item} className="tabular">
                {item}
              </span>
            ))}
            {rating !== null && <AverageRating value={rating} />}
          </>
        }
        actions={
          <>
            {playable && (
              <button type="button" onClick={() => setStage("playing")} className={cn(actionClass, "game-scene-primary")}>
                <Play aria-hidden className="fill-current" />
                {gamePageLabels.trailer}
              </button>
            )}
            {personalUi && mine && <WantButton game={diaryGame} status={mine.status} primary={!playable} />}
            {!signedIn && (
              <Link href={signIn} className={cn(actionClass, playable ? "scene-glass" : "game-scene-primary")}>
                <Bookmark aria-hidden />
                {gamePageLabels.want}
              </Link>
            )}
            <button type="button" onClick={props.onCopyLink} className={cn(actionClass, "scene-glass")}>
              <Link2 aria-hidden />
              {gamePageLabels.copyLink}
            </button>
            {moreMenu}
          </>
        }
      >
        <CustomGameBadge game={game} className="mt-3" />
        <p className="game-scene-synopsis">{description.text}</p>
      </GameScene>

      <div className="game-columns page-wide">
        <aside className="game-aside">
          {personalUi && mine && <You game={diaryGame} mine={mine} latest={latest} onAddToList={props.onAddToList} />}
          {!signedIn && <SignInInvite />}
          {personalUi && followed.length > 0 && (
            <AsideSection title={registroLabels.followed}>
              <ul className={rowsClass}>
                {followed.map((item) => (
                  <FollowedRegistroRow key={item.registro.id} followed={item} />
                ))}
              </ul>
            </AsideSection>
          )}
          {personalUi && relations.length > 0 && (
            <AsideSection title={gameClubRelationsTitle}>
              <ul className={rowsClass}>
                <ClubRelationRows relations={relations} />
              </ul>
            </AsideSection>
          )}
          {hasFacts && (
            <dl className="space-y-4">
              {platforms.length > 0 && (
                <Fact label={gamePageLabels.platforms(platforms.length)}>
                  <PlatformChips platforms={platforms} />
                </Fact>
              )}
              {!!game.release_year && (
                <Fact label={gamePageLabels.release}>
                  <span className="tabular">{game.release_year}</span>
                </Fact>
              )}
              {!!game.duration_hours && (
                <Fact label={gamePageLabels.duration}>
                  <span className="tabular">{gamePageLabels.durationHours(game.duration_hours)}</span>
                </Fact>
              )}
              {!!game.catalog_credits?.length && (
                <Fact label={gamePageLabels.sources}>
                  <CreditLinks credits={game.catalog_credits} />
                </Fact>
              )}
            </dl>
          )}
        </aside>

        <div className="game-main">
          <GameMedia gameId={game.id} title={game.title} images={images} trailer={trailer} cover={game.image_url} stage={stage} onStage={setStage} />
          {description.hasMore && (
            <section>
              <SectionHeader title={gamePageLabels.about} />
              <p className="mt-2 max-w-[70ch] whitespace-pre-line text-body leading-relaxed text-label-2 [overflow-wrap:anywhere]">{description.text}</p>
            </section>
          )}
          {community && <GameReviews key={`reviews-${game.id}`} gameId={game.id} />}
          {community && <GameLists key={`lists-${game.id}`} gameId={game.id} />}
          {community && <GameMugshots gameId={game.id} title={game.title} />}
          {!isPreview && <SimilarGames game={game} />}
        </div>
      </div>
    </div>
  );
}
