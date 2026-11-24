"use client";

import { Settings2 } from "lucide-react";
import { cycleGameName } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import type { Club } from "@/components/club-context";
import { GameCover } from "@/components/game-cover";
import { AvatarStack } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { clubHomeHref } from "@/lib/sections";
import type { AvatarCrop } from "@/lib/types";
import { dayDistance } from "@/lib/when";
import { cn } from "@/lib/utils";
import { ClubCover } from "./club-art";

/** What the clubs page shows of each club (`my_club_cards()`). */
export interface ClubCardSummary {
  club_id: string;
  members: number;
  people: Array<{ id: string; name: string | null; avatar_url: string | null; avatar_crop?: AvatarCrop | null }>;
  cycle: {
    month: string;
    started_at?: string | null;
    ends_at: string | null;
    game: { id: string; title: string; image_url: string | null } | null;
  } | null;
  playing: number;
  finished: number;
}

export const roleLabel: Record<Club["role"], string> = {
  owner: "Dono",
  admin: "Administrador",
  member: "Membro",
};

function timeLeft(endsAt: string | null) {
  if (!endsAt) return null;
  const days = dayDistance(new Date(endsAt));
  if (days > 1) return `faltam ${days} dias`;
  if (days === 1) return "termina amanhã";
  if (days === 0) return "termina hoje";
  return null;
}

/** The cycle line under the banner: the game's cover and title, the time left and who is playing. */
function CycleLine({ summary }: { summary: ClubCardSummary | undefined }) {
  if (summary === undefined)
    return (
      <div className="flex min-h-[4.5rem] items-center gap-3 px-4 py-3">
        <Skeleton className="h-[3.25rem] w-10 rounded-[6px]" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
    );
  const game = summary.cycle?.game;
  const left = timeLeft(summary.cycle?.ends_at || null);
  // The same wording as the club page's progress line.
  const progress =
    [
      summary.finished > 0 && `${summary.finished} ${summary.finished === 1 ? "finalizou" : "finalizaram"}`,
      summary.playing > 0 && `${summary.playing} jogando`,
    ]
      .filter(Boolean)
      .join(" · ") || "Ninguém começou ainda";
  return (
    <div className="flex min-h-[4.5rem] items-center gap-3 px-4 py-3">
      {game ? (
        <GameCover
          src={game.image_url || undefined}
          alt={`Capa de ${game.title}`}
          className="aspect-[3/4] w-10 shrink-0 rounded-[6px] object-cover shadow-[0_0_0_0.5px_var(--separator)]"
        />
      ) : null}
      <div className="min-w-0 flex-1">
        {game ? (
          <>
            <p className="truncate text-caption font-medium uppercase tracking-wide text-label-2">
              {cycleGameName(summary.cycle!)}{left ? ` · ${left}` : ""}
            </p>
            <p className="truncate text-headline text-label">{game.title}</p>
            <p className="truncate text-footnote text-label-2">{progress}</p>
          </>
        ) : (
          <>
            <p className="text-headline text-label">Sem jogo no ciclo</p>
            <p className="text-footnote text-label-2">Um administrador escolhe o próximo no catálogo.</p>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * One club on the clubs page, as a large card: the club's photo or art as a banner with its name, the
 * member's role and the member count, then the cycle's game and the class's progress. The whole card
 * opens the club; the gear in the corner opens its settings.
 */
export function ClubShowcaseCard({
  club,
  summary,
  className,
}: {
  club: Club;
  /** undefined while it loads (skeleton), null when unknown (the banner only). */
  summary: ClubCardSummary | null | undefined;
  className?: string;
}) {
  const members = summary?.members;
  return (
    <article
      aria-label={club.name}
      className={cn("card group relative isolate overflow-hidden transition-transform press:scale-[0.99]", className)}
    >
      <div className="relative h-40 overflow-hidden min-[600px]:h-48">
        <ClubCover
          club={club}
          className="absolute inset-0 transition-transform duration-700 ease-smooth group-hover:scale-[1.04]"
        />
        {/* Text on the picture is white on this veil in every theme (the picture is not a theme surface). */}
        <span aria-hidden className="absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/0.78),rgb(0_0_0/0.25)_55%,rgb(0_0_0/0.05))]" />
        <span className="absolute left-3 top-3 inline-flex h-7 items-center rounded-full bg-black/45 px-3 text-caption font-semibold text-white">
          {roleLabel[club.role]}
        </span>
        <div className="absolute inset-x-4 bottom-3 text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.5)]">
          <h2 className="font-display truncate text-title1 leading-tight">{club.name}</h2>
          <p className="mt-1 flex min-h-6 items-center gap-2 text-subhead text-white/85">
            {summary && summary.people.length > 0 && (
              // On the picture: a solid dark ring and fill (the veil is not a theme surface).
              <span aria-hidden>
                <AvatarStack
                  people={summary.people}
                  max={4}
                  size="size-6"
                  ring="rgb(24 24 28)"
                  fill="rgb(52 52 60)"
                  avatarClassName="text-[9px] text-white/90 shadow-none"
                  className="-space-x-1.5"
                />
              </span>
            )}
            {members === undefined ? "\u00a0" : `${members} ${members === 1 ? "membro" : "membros"}`}
          </p>
        </div>
      </div>
      {summary !== null && <CycleLine summary={summary} />}
      {/* The card's link covers it; the settings gear sits above it. */}
      <Link
        href={clubHomeHref(club.slug)}
        aria-label={`Abrir ${club.name}`}
        className="absolute inset-0 z-[1] rounded-[inherit] focus-visible:outline-offset-[-3px]"
      />
      <Link
        href={`/c/${club.slug}/configuracoes`}
        aria-label={`Ajustes de ${club.name}`}
        title="Ajustes do clube"
        className="absolute right-1.5 top-1.5 z-[2] grid size-11 place-items-center text-white"
      >
        <span className="grid size-9 place-items-center rounded-full bg-black/45 transition-colors hover:bg-black/65">
          <Settings2 aria-hidden className="size-[18px]" />
        </span>
      </Link>
    </article>
  );
}

/** Placeholder of a showcase card while the club list loads. */
export function ClubShowcaseSkeleton() {
  return (
    <div className="card overflow-hidden" aria-hidden>
      <Skeleton className="h-40 rounded-none min-[600px]:h-48" />
      <div className="flex min-h-[4.5rem] items-center gap-3 px-4 py-3">
        <Skeleton className="h-[3.25rem] w-10 rounded-[6px]" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
    </div>
  );
}
