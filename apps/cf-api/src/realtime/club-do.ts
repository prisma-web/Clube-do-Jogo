import { RealtimeHubDO } from "./hub-do";
import { TICKET_TTL_MS } from "./ticket";

export const MEMBERSHIP_MAX_AGE_MS = 6 * 60 * 60_000;

const MEMBERS = "members";

type CheckedAt = Record<string, number>;

export class ClubDO extends RealtimeHubDO {
  protected readonly scope = "club" as const;

  knownMember(userId: string): { known: boolean; now: number } {
    const now = Date.now();
    return { known: Object.hasOwn(this.members(now), userId.toLowerCase()), now };
  }

  rememberMembers(userIds: readonly string[], askedAt: number): void {
    const now = Date.now();
    if (now - askedAt >= TICKET_TTL_MS) return;
    const known = this.members(now);
    if (Object.values(known).some((checkedAt) => checkedAt > askedAt)) return;
    const listsTheClub = userIds.length > 1;
    const members = listsTheClub ? {} : known;
    for (const userId of userIds) {
      const user = userId.toLowerCase();
      if ((this.userRevokedAt(user) ?? -Infinity) < askedAt) members[user] = askedAt;
    }
    this.ctx.storage.kv.put(MEMBERS, members);
  }

  override disconnectUser(userId: string, code?: number, reason?: string): number {
    const members = this.members(Date.now());
    delete members[userId.toLowerCase()];
    this.ctx.storage.kv.put(MEMBERS, members);
    return super.disconnectUser(userId, code, reason);
  }

  private members(now: number): CheckedAt {
    const stored = this.ctx.storage.kv.get<CheckedAt>(MEMBERS) ?? {};
    return Object.fromEntries(Object.entries(stored).filter(([, checkedAt]) => now - checkedAt < MEMBERSHIP_MAX_AGE_MS));
  }
}
