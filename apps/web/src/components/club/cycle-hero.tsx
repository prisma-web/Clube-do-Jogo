"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Play } from "lucide-react";
import Link from "@/components/app-link";
import { SectionLink } from "@/components/section-link";
import { CatalogImage, useCatalogImage } from "@/components/catalog-image";
import { CustomGameBadge } from "@/components/custom-game/custom-game-badge";
import { notesHref, registrosHref } from "@/components/diary/parts";
import { personal } from "@/components/diary/scope";
import { Stars } from "@/components/diary/stars";
import type { ClassProgressRow } from "@/components/progress-list";
import { RegistroActions } from "@/components/registros/registro-actions";
import { useGameRegistros, useNoteTimes } from "@clube-do-jogo/client";
import { Avatar } from "@/components/ui/avatar";
import { Poster } from "@/components/ui/poster";
import type { DiaryGame } from "@clube-do-jogo/data";
import { GameLink } from "@/components/game/game-link";
import type { ClubCycle, CycleGame } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  currentRating,
  cycleGameName,
  cycleTiming,
  GAME_STATUS_LABELS,
  gameCoverUrl,
  clubProgressAccessibleLabel,
  groupProgress,
  PHONE_SHOT_SIZES,
  type GameStatus,
} from "@clube-do-jogo/domain";

const MAX_FACES = 7;

const faceMark = {
  finished: { Icon: Check, tone: "tone-positive" },
  started: { Icon: Play, tone: "tone-info" },
} as const;

function ClubFaces({ rows, href, onOpen }: { rows: readonly ClassProgressRow[]; href?: string; onOpen?: () => void }) {
  const label = clubProgressAccessibleLabel(rows);
  const people = groupProgress(rows).flatMap((group) => group.rows);
  const shown = people.length > MAX_FACES ? people.slice(0, MAX_FACES - 1) : people;
  const content = (
    <>
      <span aria-hidden className="flex min-w-0 flex-1 items-center gap-1.5">
        {shown.map((row) => {
          const mark = row.status === "not_started" ? null : faceMark[row.status];
          return (
            <span key={row.user_id} className="relative flex shrink-0">
              <Avatar
                src={row.profile.avatar_url}
                crop={row.profile.avatar_crop}
                name={row.profile.name}
                className="size-9 text-[11px] max-[370px]:size-8"
              />
              {mark && (
                <span
                  className={cn(
                    mark.tone,
                    "tone-text absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-current shadow-[0_0_0_2px_var(--bg-2)]",
                  )}
                >
                  <mark.Icon className="size-2.5 fill-current text-bg-2" strokeWidth={4} />
                </span>
              )}
            </span>
          );
        })}
        {people.length > shown.length && (
          <span className="tabular grid size-9 shrink-0 place-items-center rounded-full bg-fill-3 text-footnote font-semibold text-label-2 max-[370px]:size-8">
            +{people.length - shown.length}
          </span>
        )}
      </span>
      {(onOpen || href) && <ChevronRight aria-hidden className="size-4 shrink-0 text-label-3" />}
    </>
  );
  const className = "flex min-h-11 w-full min-w-0 max-w-xl items-center gap-2 rounded-control text-left";
  const linkClass = cn(className, "transition-opacity hover:opacity-85");
  return onOpen ? (
    <button type="button" onClick={onOpen} aria-label={label} className={linkClass}>
      {content}
    </button>
  ) : href?.startsWith("#") ? (
    <SectionLink section={href.slice(1)} aria-label={label} className={linkClass}>
      {content}
    </SectionLink>
  ) : (
    <div role="img" aria-label={label} className={className}>
      {content}
    </div>
  );
}

export const CycleActions = personal(function CycleActions({ game, onStatus }: { game: DiaryGame; onStatus?: (status: GameStatus | null) => void }) {
  const mine = useGameRegistros(game.id);
  const notes = useNoteTimes(game.id);
  const status = mine.data?.status;
  const report = useRef(onStatus);
  useEffect(() => {
    report.current = onStatus;
  });
  useEffect(() => {
    if (status !== undefined) report.current?.(status);
  }, [status]);
  const linkClass = "flex min-h-11 min-w-0 items-center gap-2 rounded-control text-subhead font-medium text-label transition-opacity hover:opacity-85";
  return (
    <div className="-mb-1.5 max-w-xl space-y-1">
      <div className="min-h-11">{mine.data && <RegistroActions game={game} registros={mine.data} />}</div>
      <div className="flex items-center justify-between gap-4">
        {status && mine.data!.registros.length > 0 ? (
          <Link href={registrosHref(game.id)} className={linkClass}>
            <span className="truncate">{GAME_STATUS_LABELS[status]}</span>
            <Stars rating={currentRating(mine.data!.registros)} size="sm" />
          </Link>
        ) : (
          <span className={linkClass}>{status && GAME_STATUS_LABELS[status]}</span>
        )}
        <Link href={notesHref(game.id)} className={linkClass}>
          Anotações
          {notes.data?.length ? <span className="tabular text-label-2">{notes.data.length}</span> : null}
          <ChevronRight aria-hidden className="size-4 shrink-0 text-label-3" />
        </Link>
      </div>
    </div>
  );
});

const artBox = "relative block aspect-[5/2] bg-fill-3 min-[720px]:order-2 min-[720px]:aspect-auto";
const GLOW_PX = 32;
const GLOW_BOX = 1024;
const ART_SIZES = `${PHONE_SHOT_SIZES}, (min-width: 720px) max(42vw, 640px), 100vw`;
const POSTER_SIZES = "(min-width: 640px) 144px, 112px";

function ArtGlow({ src, sizes }: { src: string; sizes: string }) {
  const { source, fallBack } = useCatalogImage(src, sizes);
  const { srcSet } = source;
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      const context = canvas.current?.getContext("2d");
      if (!context) return;
      const scale = GLOW_PX / Math.min(image.naturalWidth, image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      context.clearRect(0, 0, GLOW_PX, GLOW_PX);
      context.filter = `blur(${(6 * GLOW_PX) / 64}px) saturate(1.5)`;
      context.drawImage(image, (GLOW_PX - width) / 2, (GLOW_PX - height) / 2, width, height);
    };
    image.onerror = fallBack;
    if (srcSet) {
      image.sizes = sizes;
      image.srcset = srcSet;
    }
    image.src = src;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [src, srcSet, sizes, fallBack]);
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 opacity-[0.26] [mask-image:linear-gradient(to_top,light-dark(rgb(0_0_0/0.45),#000),transparent_75%)]"
    >
      <canvas
        ref={canvas}
        width={GLOW_PX}
        height={GLOW_PX}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ width: GLOW_BOX, height: GLOW_BOX }}
      />
    </span>
  );
}

export function CycleHero({
  game,
  cycle,
  past = false,
  artPending = false,
  rows,
  progressHref,
  onOpenProgress,
  actions,
  headingLevel = 2,
}: {
  game: CycleGame;
  cycle: ClubCycle;
  past?: boolean;
  artPending?: boolean;
  rows?: readonly ClassProgressRow[];
  progressHref?: string;
  onOpenProgress?: () => void;
  actions?: React.ReactNode;
  headingLevel?: 1 | 2;
}) {
  const [brokenArt, setBrokenArt] = useState<string | null>(null);
  const screenshot = game.screenshot_urls?.[0]?.trim() || null;
  const art = screenshot === brokenArt ? null : screenshot;
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const name = cycleGameName(cycle, { withYear: past });
  const timing = cycleTiming(cycle, past);
  return (
    <section
      aria-label={`${name}: ${game.title}`}
      className={cn("card relative isolate overflow-hidden", (art || artPending) && "min-[720px]:grid min-[720px]:grid-cols-[minmax(0,1fr)_42%]")}
    >
      {(art || game.image_url) && <ArtGlow src={art || gameCoverUrl(game.image_url)} sizes={art ? ART_SIZES : POSTER_SIZES} />}
      {artPending && <div aria-hidden className={artBox} />}
      {art && (
        <GameLink
          game={game}
          aria-hidden
          tabIndex={-1}
          draggable={false}
          className={artBox}
        >
          <CatalogImage
            src={art}
            sizes={ART_SIZES}
            alt=""
            loading="eager"
            fetchPriority="high"
            decoding="async"
            onError={() => setBrokenArt(art)}
            className="absolute inset-0 size-full object-cover"
          />
        </GameLink>
      )}
      <div className="relative space-y-4 p-4 sm:p-6">
        <div className="flex gap-4 sm:gap-6">
          <Poster
            eager
            sizes={POSTER_SIZES}
            src={game.image_url}
            title={game.title}
            gameId={game.id}
            className={cn("w-28 self-start sm:w-36", (art || artPending) && "-mt-14 shadow-[0_0_0_3px_var(--bg-2)] min-[720px]:mt-0 min-[720px]:shadow-none")}
          />
          <div className="min-w-0 flex-1">
            <p className="text-subhead text-label-2">{name}</p>
            <Heading className="font-display mt-0.5 text-title1 text-label [overflow-wrap:anywhere] sm:text-large-title">
              <GameLink game={game} className="hover:underline hover:decoration-2 hover:underline-offset-4">
                {game.title}
              </GameLink>
            </Heading>
            <CustomGameBadge game={game} className="mt-2" />
            {timing && <p className="tabular mt-1 text-subhead font-medium text-label">{timing}</p>}
            {game.description && (
              <p className="mt-2 hidden max-w-lg text-subhead text-label-2 sm:line-clamp-2">{game.description}</p>
            )}
          </div>
        </div>
        {actions}
        <div id={onOpenProgress ? "progresso" : undefined} className="min-h-11">
          {rows && rows.length > 0 && <ClubFaces rows={rows} href={progressHref} onOpen={onOpenProgress} />}
        </div>
      </div>
    </section>
  );
}
