import { apiRoutes, voteSideEffectRequest } from "@clube-do-jogo/data";
import type { VoteSideEffect } from "@clube-do-jogo/domain";
import { apiFetch } from "@/lib/api-client";

export function sendVoteSideEffects(effects: readonly VoteSideEffect[]) {
  for (const effect of effects) {
    const { route, body } = voteSideEffectRequest(effect);
    void apiFetch(apiRoutes[route].path, {
      method: apiRoutes[route].method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => {});
  }
}
