import { consoleIcon } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";

export function ConsoleIcon({ platform, className }: { platform: { igdb_platform_id?: number | null; name?: string | null }; className?: string }) {
  const icon = consoleIcon(platform);
  return (
    <svg aria-hidden viewBox={icon.viewBox} data-console-icon={icon.id} className={cn("size-6 shrink-0", className)} fill="currentColor">
      {icon.paths.map((path, index) => (
        <path key={index} d={path.d} fillRule={path.evenOdd ? "evenodd" : undefined} clipRule={path.evenOdd ? "evenodd" : undefined} />
      ))}
    </svg>
  );
}
