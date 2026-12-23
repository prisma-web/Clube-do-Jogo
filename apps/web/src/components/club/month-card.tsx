"use client";

import { ChevronRight } from "lucide-react";
import {
  clubProgressAccessibleLabel,
  clubProgressSentence,
  cycleGameName,
  cycleTiming,
  groupProgress,
  type ProgressStatus,
} from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { MonthStatus } from "@/components/club/month-status";
import { useCycleProgress } from "@/components/club/use-cycle-progress";
import { CustomGameBadge } from "@/components/custom-game/custom-game-badge";
import { GameLink } from "@/components/game/game-link";
import type { ClassProgressRow } from "@/components/progress-list";
import { Avatar } from "@/components/ui/avatar";
import { CoverTint, EdgeCover } from "@/components/ui/cover-card";
import type { ClubCycle, CycleGame } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX_FACES = 6;
const statusDot: Partial<Record<ProgressStatus, string>> = { finished: "tone-positive", started: "tone-info" };

function ClubLine({ rows, onOpen }: { rows: readonly ClassProgressRow[]; onOpen: () => void }) {
  const { user } = useAppPick("user");
  const people = groupProgress(rows).flatMap((group) => group.rows);
  const shown = people.length > MAX_FACES ? people.slice(0, MAX_FACES - 1) : people;
  return (
    <button
      type="button"
      id="progresso"
      onClick={onOpen}
      aria-label={clubProgressAccessibleLabel(people)}
      className="group/line flex w-full min-w-0 items-center gap-3 text-left"
    >
      <span aria-hidden className="flex shrink-0 -space-x-1">
        {shown.map((row, index) => (
          <span key={row.user_id} className="relative flex" style={{ zIndex: shown.length - index }}>
            <Avatar
              src={row.profile.avatar_url}
              crop={row.profile.avatar_crop}
              name={row.profile.name}
              className="month-face no-scene-shadow size-7 text-[9px]"
            />
            {statusDot[row.status] && (
              <span className={cn("month-face-dot absolute -bottom-px -right-px size-[9px] rounded-full", statusDot[row.status])} />
            )}
          </span>
        ))}
        {people.length > shown.length && (
          <span className="month-face tabular no-scene-shadow grid size-7 place-items-center rounded-full text-[10px] font-semibold">
            +{people.length - shown.length}
          </span>
        )}
      </span>
      <span aria-hidden className="line-clamp-2 min-w-0 text-subhead text-white/85 transition-colors group-hover/line:text-white">
        {clubProgressSentence(people, user?.id).map((part, index) =>
          part.name ? <strong key={index} className="font-semibold text-white">{part.text}</strong> : <span key={index}>{part.text}</span>,
        )}
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-white/60 transition-transform group-hover/line:translate-x-0.5" />
    </button>
  );
}

export function MonthCard({ game, cycle, onOpenProgress }: { game: CycleGame; cycle: ClubCycle; onOpenProgress: () => void }) {
  const { rows, onStatus } = useCycleProgress(game.id);
  const name = cycleGameName(cycle);
  const timing = cycleTiming(cycle, false);
  return (
    <section aria-label={`${name}: ${game.title}`} className="month-card">
      <CoverTint src={game.image_url} sizes="280px" />
      <GameLink game={game} aria-hidden tabIndex={-1} draggable={false} className="month-card-cover">
        <EdgeCover eager sizes="280px" game={game} className="size-full" />
      </GameLink>
      <div className="month-card-text scene-text">
        <p className="flex items-baseline justify-between gap-4 text-subhead text-white/85">
          <span className="min-w-0 truncate">{name}</span>
          {timing && <span className="tabular shrink-0">{timing}</span>}
        </p>
        <h2 className="month-card-title font-display">
          <GameLink game={game} className="line-clamp-2 [overflow-wrap:anywhere]">
            {game.title}
          </GameLink>
        </h2>
        <CustomGameBadge game={game} className="scene-glass no-scene-shadow mb-2.5 self-start" />
        {game.description && <p className="line-clamp-2 max-w-[54ch] text-callout text-white/90">{game.description}</p>}
        <div className="mt-auto pt-5">
          <MonthStatus game={game} onStatus={onStatus} />
        </div>
        <div className="month-card-people">{rows && rows.length > 0 && <ClubLine rows={rows} onOpen={onOpenProgress} />}</div>
      </div>
    </section>
  );
}
