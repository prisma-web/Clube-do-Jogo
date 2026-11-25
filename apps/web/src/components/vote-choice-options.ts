import { Minus, ThumbsDown, ThumbsUp, type LucideIcon } from "lucide-react";
import type { VoteChoice } from "@/lib/types";

/**
 * The three answers, in the order of the vote buttons ("Não · Neutro · Jogaria"). "Neutro" is
 * an answer worth zero points: the game leaves the member's quick deck and counts as answered.
 * It speaks the same visual language as the other two (tinted when chosen) in the system gray
 * (`tone-neutral`), so it has no color of its own.
 */
export const voteChoiceOptions = [
  { value: "would_not_play", label: "Não", tone: "tone-negative", Icon: ThumbsDown },
  { value: "neutral", label: "Neutro", tone: "tone-neutral", Icon: Minus },
  { value: "would_play", label: "Jogaria", tone: "tone-positive", Icon: ThumbsUp },
] as const satisfies ReadonlyArray<{ value: VoteChoice; label: string; tone: string; Icon: LucideIcon }>;

/** The participants sheet lists the positive answer first. */
export const participantChoiceOrder: readonly VoteChoice[] = ["would_play", "neutral", "would_not_play"];

export function voteChoiceOption(choice: VoteChoice) {
  return voteChoiceOptions.find((option) => option.value === choice)!;
}
