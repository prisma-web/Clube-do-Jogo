import { voteChoiceOptions } from "@/components/vote-choice-options";
import type { VoteChoice } from "@/lib/types";
import { cn } from "@/lib/utils";

export function VoteButtons({
  value,
  counts,
  hideCounts = false,
  closed = false,
  deck = false,
  wouldPlayBlocked = false,
  onChange,
  className,
}: {
  value: VoteChoice | null;
  counts?: Record<VoteChoice, number>;
  hideCounts?: boolean;
  closed?: boolean;
  deck?: boolean;
  wouldPlayBlocked?: boolean;
  onChange: (choice: VoteChoice) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-3 gap-2", className)}>
      {voteChoiceOptions.map((option) => {
        const active = value === option.value;
        const blocked = option.value === "would_play" && wouldPlayBlocked && !active;
        const count = hideCounts ? undefined : counts?.[option.value];
        return (
          <button
            key={option.value}
            type="button"
            data-choice={option.value}
            disabled={blocked}
            title={blocked ? "Você já usou todos os seus votos “Jogaria” neste ciclo." : undefined}
            aria-label={[
              count === undefined ? option.label : `${option.label}: ${count} ${count === 1 ? "voto" : "votos"}`,
              closed && "Ver quem votou",
            ].filter(Boolean).join(". ")}
            aria-pressed={closed || deck ? undefined : active}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex min-w-0 items-center justify-center rounded-button transition-[background-color,color,transform] duration-150 press:scale-[0.96]",
              deck ? "vote-deck-choice h-14 flex-col gap-0.5 rounded-control" : "hit h-9 gap-1.5 px-1",
              option.tone,
              deck ? undefined : active ? "tone-soft tone-text" : "bg-fill-4 text-label-2 hover:bg-fill-3 hover:text-label",
            )}
          >
            <option.Icon aria-hidden className={cn("size-4 shrink-0", hideCounts && "max-[420px]:hidden", active && "fill-current/20", blocked && "opacity-70")} />
            <span
              className={cn(
                "truncate leading-4",
                count === undefined ? "text-footnote" : "tabular text-subhead",
                active && "font-semibold",
                blocked && "opacity-70",
              )}
            >
              {count ?? option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
