import { RealtimeHubDO } from "./hub-do";

export type TrackedScope = "club" | "goty";
export type TrackedTarget = { scope: TrackedScope; target: string };

const TARGET_PREFIX = "target:";

export class UserDO extends RealtimeHubDO {
  protected readonly scope = "user" as const;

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
}
