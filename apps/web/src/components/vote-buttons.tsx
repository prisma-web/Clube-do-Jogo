import { Users } from "lucide-react";
import { secretVotingLabels } from "@clube-do-jogo/domain";
import { neutralPaint, voteChoiceOptions } from "@/components/vote-choice-options";
import { RollingNumber } from "@/components/ui/rolling-number";
import type { VoteChoice } from "@/lib/types";
import { cn } from "@/lib/utils";

export function VoteButtons({
  id,
  value,
  counts,
  hideCounts = false,
  closed = false,
  deck = false,
  wouldPlayBlocked = false,
  onChange,
  className,
}: {
  id?: string;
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
              aria-disabled={blocked || undefined}
              aria-label={option.label}
              onClick={() => onChange(option.value)}
              className={cn("vote-deck-choice group flex w-16 flex-col items-center gap-1.5", option.tone)}
            >
              <span className="vote-deck-disc grid size-16 place-items-center rounded-full transition-[background-color,color,transform,box-shadow] duration-150 group-active:scale-[0.92]">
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
            style={neutralPaint}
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
            <option.Icon aria-hidden className={cn("size-4 shrink-0", hideCounts && "max-[420px]:hidden", active && (option.value === "neutral" ? "stroke-[2.8]" : "fill-current/20"), blocked && "opacity-70")} />
            <span
              className={cn(
                "truncate leading-4",
                count === undefined ? "text-footnote" : "tabular text-subhead",
                active && "font-semibold",
                blocked && "opacity-70",
              )}
            >
              {count === undefined ? option.label : <RollingNumber id={id && `${id}:${option.value}`} value={count} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function RevealedVote({ value, onSeeVotes, className }: { value: VoteChoice | null; onSeeVotes: () => void; className?: string }) {
  const option = voteChoiceOptions.find((choice) => choice.value === value);
  return (
    <div className={cn("@container flex min-w-0 items-center gap-2", className)}>
      <span
        data-my-vote={value ?? "none"}
        style={neutralPaint}
        aria-label={option ? `${secretVotingLabels.yourVote}: ${option.label}` : secretVotingLabels.noVote}
        className={cn(
          "flex h-11 min-w-0 flex-1 items-center gap-2 rounded-button px-2.5",
          option ? `${option.tone} tone-soft tone-text` : "bg-fill-4 text-label-2",
        )}
      >
        {option && <option.Icon aria-hidden className="size-4 shrink-0 @max-[15rem]:hidden" />}
        <span aria-hidden className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-caption opacity-80">{option ? secretVotingLabels.yourVote : secretVotingLabels.noVote}</span>
          {option && <span className="truncate text-footnote font-semibold">{option.label}</span>}
        </span>
      </span>
      <button
        type="button"
        data-see-votes
        onClick={onSeeVotes}
        className="hit flex h-11 shrink-0 items-center gap-1.5 rounded-button bg-fill-3 px-3 text-footnote font-semibold text-label transition-[background-color,transform] duration-150 hover:bg-fill-2 press:scale-[0.96]"
      >
        <Users aria-hidden className="size-4 shrink-0 @max-[15rem]:hidden" />
        {secretVotingLabels.seeVotes}
      </button>
    </div>
  );
}
