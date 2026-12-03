import { voteChoiceOptions } from "@/components/vote-choice-options";
import type { VoteChoice } from "@/lib/types";
import { cn } from "@/lib/utils";

export function VoteButtons({
  value,
  counts,
  closed = false,
  tinted = false,
  wouldPlayBlocked = false,
  onChange,
  className,
}: {
  value: VoteChoice | null;
  counts?: Record<VoteChoice, number>;
  closed?: boolean;
  tinted?: boolean;
  wouldPlayBlocked?: boolean;
  onChange: (choice: VoteChoice) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-3 gap-2", className)}>
      {voteChoiceOptions.map((option) => {
        const active = value === option.value;
        const blocked = option.value === "would_play" && wouldPlayBlocked && !active;
        const count = counts?.[option.value];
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
            aria-pressed={closed || tinted ? undefined : active}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-control transition-[background-color,color,transform] duration-150 press:scale-[0.97]",
              option.tone,
              active || (tinted && !blocked) ? "tone-soft tone-text" : "bg-fill-4 text-label-2 hover:bg-fill-3 hover:text-label",
            )}
          >
            <span className="flex h-5 items-center gap-1.5">
              <option.Icon aria-hidden className={cn("size-4 shrink-0", active && "fill-current/20", blocked && "opacity-70")} />
              {count !== undefined && <span className="tabular text-callout font-semibold leading-none">{count}</span>}
            </span>
            <span className={cn("text-footnote leading-4", active && "font-semibold", blocked && "opacity-70")}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
