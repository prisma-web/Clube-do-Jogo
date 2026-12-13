import { RealtimeHubDO } from "./hub-do";
import { sanitizeRealtimeEvent, type RealtimeChangeEvent } from "./protocol";

export type TrackedScope = "club" | "goty";
export type TrackedTarget = { scope: TrackedScope; target: string };

const TARGET_PREFIX = "target:";
const NOTIFICATION_PREFIX = "notif:";
const NOTIFICATION_DEDUPE_MS = 60_000;

export class UserDO extends RealtimeHubDO {
  protected readonly scope = "user" as const;

  override broadcast(event: RealtimeChangeEvent): number {
    const clean = sanitizeRealtimeEvent(event);
    if (!clean) return 0;
    if (clean.table === "user_notifications" && clean.eventType === "INSERT" && typeof clean.new.id === "string") {
      if (!this.claimNotification(clean.new.id, Date.now())) return 0;
    }
    return super.broadcast(clean);
  }

  trackTarget(scope: TrackedScope, target: string, expiresAt: number): void {
    const key = `${TARGET_PREFIX}${scope}:${target.toLowerCase()}`;
    const known = this.ctx.storage.kv.get<number>(key);
    if (known === undefined || known < expiresAt) this.ctx.storage.kv.put(key, expiresAt);
  }

  trackedTargets(now: number): TrackedTarget[] {
    const kv = this.ctx.storage.kv;
    const targets: TrackedTarget[] = [];
    for (const [key, expiresAt] of kv.list<number>({ prefix: TARGET_PREFIX })) {
      if (expiresAt <= now) {
        kv.delete(key);
        continue;
      }
      const entry = key.slice(TARGET_PREFIX.length);
      const separator = entry.indexOf(":");
      const scope = entry.slice(0, separator);
      if (scope === "club" || scope === "goty") targets.push({ scope, target: entry.slice(separator + 1) });
    }
    return targets;
  }

  private claimNotification(id: string, now: number): boolean {
    const kv = this.ctx.storage.kv;
    for (const [key, expiresAt] of kv.list<number>({ prefix: NOTIFICATION_PREFIX })) {
      if (expiresAt <= now) kv.delete(key);
    }
    const key = `${NOTIFICATION_PREFIX}${id.toLowerCase()}`;
    const known = kv.get<number>(key);
    if (known !== undefined && known > now) return false;
    kv.put(key, now + NOTIFICATION_DEDUPE_MS);
    return true;
  }
}
