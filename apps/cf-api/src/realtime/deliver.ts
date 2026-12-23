import type { Env } from "../env";
import type { EventContent } from "./audience";
import { canonicalTarget, type RealtimeChangeEvent, type RealtimeScope } from "./protocol";

export type Delivery = { scope: RealtimeScope; target: string; event?: RealtimeChangeEvent; content?: EventContent; disconnectUserId?: string };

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

const DISCONNECT_RETRY_MS = [100, 1_000] as const;

async function disconnect(env: Env, scope: RealtimeScope, target: string, userId: string): Promise<number> {
  for (const waitMs of DISCONNECT_RETRY_MS) {
    try {
      return (await hubStub(env, scope, target)?.disconnectUser(userId)) ?? 0;
    } catch (error) {
      console.warn("disconnect failed, trying again", error);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  return (await hubStub(env, scope, target)?.disconnectUser(userId)) ?? 0;
}

export async function deliver(env: Env, deliveries: readonly Delivery[]): Promise<{ delivered: number; disconnected: number }> {
  const results = await Promise.all(
    deliveries.map(async ({ scope, target, event, content, disconnectUserId }) => {
      const stub = hubStub(env, scope, target);
      if (!stub) return { delivered: 0, disconnected: 0 };
      const disconnected = disconnectUserId ? await disconnect(env, scope, target, disconnectUserId) : 0;
      const delivered = event ? await stub.broadcast(event, content) : 0;
      return { delivered, disconnected };
    }),
  );
  return results.reduce((sum, next) => ({ delivered: sum.delivered + next.delivered, disconnected: sum.disconnected + next.disconnected }), {
    delivered: 0,
    disconnected: 0,
  });
}
