import { sendVoteSideEffects as send } from "@clube-do-jogo/data";
import type { VoteSideEffect } from "@clube-do-jogo/domain";
import { apiFetch } from "@/lib/api-client";

export function sendVoteSideEffects(userId: string, effects: readonly VoteSideEffect[], generation: number) {
  send({ request: apiFetch }, userId, effects, generation);
}
