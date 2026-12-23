"use client";

import { memo, useCallback, useState } from "react";
import { useGameMarks } from "@clube-do-jogo/client";
import { firstSentence, gameCardFacts, gameMenuItems, gameScene, GAME_STATUS_LABELS, type Game, type GameMenuKey, type GameStatus } from "@clube-do-jogo/domain";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { CatalogImage } from "@/components/catalog-image";
import { useClub } from "@/components/club-context";
import { statusIcons } from "@/components/diary/game-icons";
import { personal, useDiary } from "@/components/diary/scope";
import { GameLink } from "@/components/game/game-link";
import { gameIcon, useGameMenu } from "@/components/game/game-wheel";
import { EdgeCover } from "@/components/ui/cover-card";
import { holdList } from "@/components/ui/hold-list";
import { holdTriggerClass } from "@/components/ui/hold-press";
import { useQuickMenu } from "@/components/ui/quick-menu";
import { TooltipGroup } from "@/components/ui/tooltip";
import { useGradualList } from "@/hooks/use-gradual-list";
import { cn } from "@/lib/utils";

export type TileGame = Pick<Game, "id" | "title" | "image_url" | "release_year"> & Partial<Game>;

export interface Tile {
  key: string;
  game: TileGame;
  meta?: React.ReactNode;
  extra?: React.ReactNode;
  badge?: React.ReactNode;
}

type TileMenu = ReturnType<typeof useGameMenu>;

interface CoverTileProps {
  tile: Tile;
  status: GameStatus | null;
  favorite: boolean;
  inClubs: boolean;
  menu: TileMenu | null;
  preview?: boolean;
}

function QuickActions({ tile: { game }, status, favorite, inClubs, menu }: CoverTileProps & { menu: TileMenu }) {
  const pick = (key: GameMenuKey, target: HTMLElement) =>
    menu({ game, status, favorite }).onPick(key, (next) => holdList.openFrom(next, target));
  return (
    <span className="dh-actions">
      {gameMenuItems({ status, favorite, inClubs }).map(({ key, label, active }) => (
        <button
          key={key}
          type="button"
          title={label}
          aria-label={`${label}: ${game.title}`}
          aria-pressed={key === "favorite" ? Boolean(active) : undefined}
          onClick={(event) => pick(key, event.currentTarget)}
        >
          {gameIcon(key, favorite)}
        </button>
      ))}
    </span>
  );
}

function GamePreview({ game }: { game: TileGame }) {
  const scene = gameScene({ image_url: game.image_url, screenshot_urls: game.screenshot_urls });
  const { genres, platforms, morePlatforms, year } = gameCardFacts(game, { genres: 2, platforms: 4 });
  const facts = [year, ...genres].filter(Boolean).join(" · ");
  const text = firstSentence(game.description);
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        side="right"
        align="end"
        sideOffset={14}
        collisionPadding={16}
        aria-label={[game.title, facts].filter(Boolean).join(", ")}
        className="ui-pop pointer-events-none z-[410] w-80 overflow-hidden rounded-[18px] bg-bg-3 text-label shadow-[0_26px_60px_rgb(0_0_0/0.5),0_0_0_1px_var(--separator)]"
      >
        {scene && <CatalogImage src={scene} sizes="320px" alt="" decoding="async" className="aspect-video w-full bg-fill-3 object-cover" />}
        <span className="block px-4 pb-4 pt-3.5">
          <span className="block text-headline [overflow-wrap:anywhere]">{game.title}</span>
          {facts && <span className="mt-0.5 block text-footnote text-label-2">{facts}</span>}
          {text && <span className="mt-2 line-clamp-4 text-subhead text-label-2">{text}</span>}
          {platforms.length > 0 && (
            <span className="mt-3 flex flex-wrap gap-1.5">
              {platforms.map((platform) => (
                <span key={platform} className="rounded-full bg-fill-3 px-2.5 py-1 text-caption font-medium">
                  {platform}
                </span>
              ))}
              {morePlatforms > 0 && <span className="px-1 py-1 text-caption text-label-2">+{morePlatforms}</span>}
            </span>
          )}
        </span>
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

const CoverTile = memo(function CoverTile(props: CoverTileProps) {
  const { tile, status, favorite, menu, preview } = props;
  const { game, meta, extra, badge } = tile;
  const [active, setActive] = useState(false);
  const quick = useQuickMenu(() => (menu ? menu({ game, status, favorite }) : null), { hold: "wheel", anchor: "pointer", key: "menu" });
  const StatusIcon = status && statusIcons[status];
  const link = (
    <GameLink
      game={game}
      draggable={false}
      {...(menu && { ...quick, "aria-keyshortcuts": "Shift+F10" })}
      className={cn(holdTriggerClass, "mt-2.5 block text-subhead font-semibold leading-snug text-label after:absolute after:inset-0")}
    >
      <span className="line-clamp-2 [overflow-wrap:anywhere]">{game.title}</span>
    </GameLink>
  );
  return (
    <div
      className="dh-tile group relative"
      onPointerEnter={(event) => event.pointerType === "mouse" && setActive(true)}
      onPointerLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setActive(false)}
    >
      <div className="dh-cover">
        <EdgeCover game={game} className="size-full" />
        {StatusIcon && (
          <span
            role="img"
            aria-label={`Status: ${GAME_STATUS_LABELS[status]}`}
            className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-black/65 text-white"
          >
            <StatusIcon aria-hidden className="size-3.5" strokeWidth={2.4} />
          </span>
        )}
        {badge}
        {active && menu && <QuickActions {...props} menu={menu} />}
      </div>
      {preview ? (
        <TooltipPrimitive.Root>
          <TooltipPrimitive.Trigger asChild>{link}</TooltipPrimitive.Trigger>
          <GamePreview game={game} />
        </TooltipPrimitive.Root>
      ) : (
        link
      )}
      {meta && <p className="mt-0.5 flex min-h-[1.125rem] min-w-0 items-center gap-2 text-footnote text-label-2">{meta}</p>}
      {extra && <div className="mt-0.5 flex min-h-[1.125rem] items-center">{extra}</div>}
    </div>
  );
});

function useTileProps() {
  const { userId } = useDiary();
  const { clubs } = useClub();
  const marks = useGameMarks();
  const menu = useGameMenu();
  return useCallback(
    (tile: Tile) => ({
      tile,
      status: marks.status.get(tile.game.id) ?? null,
      favorite: marks.favorites.has(tile.game.id),
      inClubs: clubs.length > 0,
      menu: userId ? menu : null,
    }),
    [clubs.length, marks, menu, userId],
  );
}

export const CoverTiles = personal(function CoverTiles({ tiles }: { tiles: readonly Tile[] }) {
  const props = useTileProps();
  return tiles.map((tile) => <CoverTile key={tile.key} {...props(tile)} />);
});

const FIRST_TILES = 16;

export const CoverGrid = personal(function CoverGrid({ tiles, className }: { tiles: readonly Tile[]; className?: string }) {
  const props = useTileProps();
  const shown = useGradualList(tiles, FIRST_TILES);
  return (
    <TooltipGroup delayDuration={350} skipDelayDuration={150} disableHoverableContent>
      <ul className={cn("dh-grid", className)}>
        {shown.map((tile) => (
          <li key={tile.key} className="min-w-0">
            <CoverTile {...props(tile)} preview />
          </li>
        ))}
      </ul>
    </TooltipGroup>
  );
});
