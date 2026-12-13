import { RealtimeHubDO } from "./hub-do";

const CLUB_PREFIX = "club:";

export class UserDO extends RealtimeHubDO {
  protected readonly scope = "user" as const;

  trackClub(clubId: string, expiresAt: number): void {
    const key = `${CLUB_PREFIX}${clubId.toLowerCase()}`;
    const known = this.ctx.storage.kv.get<number>(key);
    if (known === undefined || known < expiresAt) this.ctx.storage.kv.put(key, expiresAt);
  }

  trackedClubs(now: number): string[] {
    const kv = this.ctx.storage.kv;
    const clubs: string[] = [];
    for (const [key, expiresAt] of kv.list<number>({ prefix: CLUB_PREFIX })) {
      if (expiresAt <= now) kv.delete(key);
      else clubs.push(key.slice(CLUB_PREFIX.length));
    }
    return clubs;
  }
}
