import { Minus, ThumbsDown, ThumbsUp, type LucideIcon } from "lucide-react";
import { voteChoiceLabels } from "@clube-do-jogo/domain";
import type { VoteChoice } from "@/lib/types";

export const voteChoiceOptions = [
  { value: "would_not_play", label: voteChoiceLabels.would_not_play, tone: "tone-negative", Icon: ThumbsDown },
  { value: "neutral", label: voteChoiceLabels.neutral, tone: "tone-neutral", Icon: Minus },
  { value: "would_play", label: voteChoiceLabels.would_play, tone: "tone-positive", Icon: ThumbsUp },
] as const satisfies ReadonlyArray<{ value: VoteChoice; label: string; tone: string; Icon: LucideIcon }>;

export const participantChoiceOrder: readonly VoteChoice[] = ["would_play", "neutral", "would_not_play"];

export function voteChoiceOption(choice: VoteChoice) {
  return voteChoiceOptions.find((option) => option.value === choice)!;
}
