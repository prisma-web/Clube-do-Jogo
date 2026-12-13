import type { Env } from "../env";
import { canonicalTarget, type RealtimeChangeEvent, type RealtimeScope } from "./protocol";

export type Delivery = { scope: RealtimeScope; target: string; event?: RealtimeChangeEvent; disconnectUserId?: string };

export function hubStub(env: Env, scope: RealtimeScope, target: string) {
  const namespace = { user: env.USER_DO, club: env.CLUB_DO, goty: env.GOTY_DO }[scope];
  if (!namespace) return null;
  return namespace.get(namespace.idFromName(canonicalTarget(scope, target)), { locationHint: "sam" });
}

export function userHub(env: Env, userId: string) {
  return env.USER_DO?.get(env.USER_DO.idFromName(canonicalTarget("user", userId)), { locationHint: "sam" }) ?? null;
}

export function clubHub(env: Env, clubId: string) {
  return env.CLUB_DO?.get(env.CLUB_DO.idFromName(canonicalTarget("club", clubId)), { locationHint: "sam" }) ?? null;
}

export async function deliver(env: Env, deliveries: readonly Delivery[]): Promise<{ delivered: number; disconnected: number }> {
  const results = await Promise.all(
    deliveries.map(async ({ scope, target, event, disconnectUserId }) => {
      const stub = hubStub(env, scope, target);
      if (!stub) return { delivered: 0, disconnected: 0 };
      const disconnected = disconnectUserId ? await stub.disconnectUser(disconnectUserId) : 0;
      const delivered = event ? await stub.broadcast(event) : 0;
      return { delivered, disconnected };
    }),
  );
  return results.reduce((sum, next) => ({ delivered: sum.delivered + next.delivered, disconnected: sum.disconnected + next.disconnected }), {
    delivered: 0,
    disconnected: 0,
  });
}
