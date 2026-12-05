import { CircleCheck, CircleMinus, CircleX, type LucideProps } from "lucide-react";
import type { ComponentType } from "react";
import { voteChoiceLabels } from "@clube-do-jogo/domain";
import type { VoteChoice } from "@/lib/types";

export const voteChoiceOptions = [
  { value: "would_not_play", label: voteChoiceLabels.would_not_play, tone: "tone-negative", Icon: CircleX },
  { value: "neutral", label: voteChoiceLabels.neutral, tone: "tone-neutral", Icon: CircleMinus },
  { value: "would_play", label: voteChoiceLabels.would_play, tone: "tone-positive", Icon: CircleCheck },
] as const satisfies ReadonlyArray<{ value: VoteChoice; label: string; tone: string; Icon: ComponentType<LucideProps> }>;
