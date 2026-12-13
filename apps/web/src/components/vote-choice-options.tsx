import { CircleCheck, CircleMinus, CircleX, type LucideProps } from "lucide-react";
import type { ComponentType, CSSProperties } from "react";
import { NEUTRAL_SELECTED, voteChoiceLabels } from "@clube-do-jogo/domain";
import type { VoteChoice } from "@/lib/types";

export const voteChoiceOptions = [
  { value: "would_not_play", label: voteChoiceLabels.would_not_play, tone: "tone-negative", Icon: CircleX },
  { value: "neutral", label: voteChoiceLabels.neutral, tone: "tone-neutral", Icon: CircleMinus },
  { value: "would_play", label: voteChoiceLabels.would_play, tone: "tone-positive", Icon: CircleCheck },
] as const satisfies ReadonlyArray<{ value: VoteChoice; label: string; tone: string; Icon: ComponentType<LucideProps> }>;

export const neutralPaint = {
  "--neutral-fill": `${NEUTRAL_SELECTED.fill * 100}%`,
  "--neutral-edge": `${NEUTRAL_SELECTED.edge * 100}%`,
  "--neutral-edge-width": `${NEUTRAL_SELECTED.edgeWidth}px`,
} as CSSProperties;
