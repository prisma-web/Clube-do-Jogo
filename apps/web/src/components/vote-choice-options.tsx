import { ThumbsDown, ThumbsUp, type LucideProps } from "lucide-react";
import type { ComponentType } from "react";
import { voteChoiceLabels } from "@clube-do-jogo/domain";
import type { VoteChoice } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ThumbsSideways({ className, ...props }: LucideProps) {
  return <ThumbsUp {...props} className={cn("rotate-90", className)} />;
}

export const voteChoiceOptions = [
  { value: "would_not_play", label: voteChoiceLabels.would_not_play, tone: "tone-negative", Icon: ThumbsDown },
  { value: "neutral", label: voteChoiceLabels.neutral, tone: "tone-neutral", Icon: ThumbsSideways },
  { value: "would_play", label: voteChoiceLabels.would_play, tone: "tone-positive", Icon: ThumbsUp },
] as const satisfies ReadonlyArray<{ value: VoteChoice; label: string; tone: string; Icon: ComponentType<LucideProps> }>;
