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
  if (deck)
    return (
      <div className={cn("flex items-start justify-center gap-7", className)}>
        {voteChoiceOptions.map((option) => {
          const blocked = option.value === "would_play" && wouldPlayBlocked;
          return (
            <button
              key={option.value}
              type="button"
              data-choice={option.value}
              disabled={blocked}
              title={blocked ? "Você já usou todos os seus votos “Jogaria” neste ciclo." : undefined}
              aria-label={option.label}
              onClick={() => onChange(option.value)}
              className={cn("vote-deck-choice group flex w-16 flex-col items-center gap-1.5", option.tone)}
            >
              <span className="vote-deck-disc grid size-16 place-items-center rounded-full transition-[background-color,color,transform,box-shadow] duration-150 group-enabled:group-active:scale-[0.92]">
                <option.Icon aria-hidden className="size-7" strokeWidth={1.75} />
              </span>
              <span className="text-footnote text-label-2">{option.label}</span>
            </button>
          );
        })}
      </div>
    );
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
            aria-pressed={closed ? undefined : active}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex min-w-0 items-center justify-center rounded-button transition-[background-color,color,transform] duration-150 press:scale-[0.96]",
              "hit h-9 gap-1.5 px-1",
              option.tone,
              active ? "tone-soft tone-text" : "bg-fill-4 text-label-2 hover:bg-fill-3 hover:text-label",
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
