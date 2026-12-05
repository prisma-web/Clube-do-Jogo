import { Award, Film, Gamepad2, Mic2, Trophy, Users, Video } from "lucide-react";
import { openGameLabel, type GotyNomineeKind } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { Poster } from "@/components/ui/poster";
import { gameHref } from "@/lib/sections";
import { cn } from "@/lib/utils";

const kindIcon: Record<GotyNomineeKind, typeof Award> = {
  game: Gamepad2,
  performance: Mic2,
  adaptation: Film,
  creator: Video,
  esports_athlete: Trophy,
  esports_team: Trophy,
  user_creation: Users,
};

export function NomineeArt({
  title,
  subtitle,
  imageUrl,
  kind = "game",
  compact,
  gameId,
  className,
}: {
  title: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  kind?: GotyNomineeKind;
  compact?: boolean;
  gameId?: string | null;
  className?: string;
}) {
  if (imageUrl?.trim())
    return <Poster thumb={compact} src={imageUrl} title={title} gameId={gameId} className={cn("w-full", className)} />;
  const Icon = kindIcon[kind] ?? Award;
  const frame = cn(
    "flex aspect-[3/4] w-full overflow-hidden bg-fill-3 shadow-[inset_0_0_0_0.5px_var(--separator)]",
    compact
      ? "items-center justify-center rounded-[8px]"
      : "flex-col justify-between rounded-[calc(var(--r-card)-4px)] p-3",
    className,
  );
  const art = (
    <>
      <Icon aria-hidden className={cn("text-label-3", compact ? "size-4" : "size-5")} />
      {!compact && (
        <span aria-hidden className="line-clamp-4 text-subhead font-medium text-label-2 [overflow-wrap:anywhere]">
          {title}
        </span>
      )}
    </>
  );
  if (gameId)
    return (
      <Link href={gameHref(gameId)} aria-label={openGameLabel(title)} draggable={false} className={frame}>
        {art}
      </Link>
    );
  return (
    <span role="img" aria-label={subtitle ? `${title}, ${subtitle}` : title} className={frame}>
      {art}
    </span>
  );
}
