import { Award, Film, Gamepad2, Mic2, Sparkles, Trophy, Users } from "lucide-react";
import type { GotyNomineeKind } from "@clube-do-jogo/domain";
import { Poster } from "@/components/ui/poster";
import { cn } from "@/lib/utils";

const kindIcon: Record<GotyNomineeKind, typeof Award> = {
  game: Gamepad2,
  performance: Mic2,
  adaptation: Film,
  creator: Sparkles,
  esports_athlete: Trophy,
  esports_team: Trophy,
  user_creation: Users,
};

/**
 * A nominee's art: the game cover (3:4) when there is one; otherwise, for people, teams and works
 * without a cover, the kind's icon and the name on the theme's fill, never a broken image. `compact`
 * (line-ups, list thumbnails) keeps only the icon.
 */
export function NomineeArt({
  title,
  subtitle,
  imageUrl,
  kind = "game",
  compact,
  className,
}: {
  title: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  kind?: GotyNomineeKind;
  compact?: boolean;
  className?: string;
}) {
  if (imageUrl?.trim())
    return <Poster thumb={compact} src={imageUrl} title={title} className={cn("w-full", className)} />;
  const Icon = kindIcon[kind] ?? Award;
  return (
    <span
      role="img"
      aria-label={subtitle ? `${title}, ${subtitle}` : title}
      className={cn(
        "flex aspect-[3/4] w-full overflow-hidden bg-fill-3 shadow-[inset_0_0_0_0.5px_var(--separator)]",
        compact
          ? "items-center justify-center rounded-[8px]"
          : "flex-col justify-between rounded-[calc(var(--r-card)-4px)] p-3",
        className,
      )}
    >
      <Icon aria-hidden className={cn("text-label-3", compact ? "size-4" : "size-5")} />
      {!compact && (
        <span aria-hidden className="line-clamp-4 text-subhead font-medium text-label-2 [overflow-wrap:anywhere]">
          {title}
        </span>
      )}
    </span>
  );
}
