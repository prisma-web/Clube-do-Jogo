import { pendingVotesReminder } from "@clube-do-jogo/domain/labels";
import { quickVotingHref } from "@clube-do-jogo/domain/sections";
import { serviceDatabase } from "../auth/ensure-profile";
import type { Env } from "../env";
import { accepted } from "../push/member-pushes";
import type { Fetcher } from "../push/message";
import { membersWithPush, queuePushes, type MemberPush } from "../push/store";

const MEMBERS_PER_REQUEST = 1000;
const TAG = "pending-votes";

type PendingVotes = { user_id: string; pending: number; clubs: number; club_name: string | null; club_slug: string | null };

export type VoteReminders = { members: number; queued: number };

function reminder({ user_id, pending, clubs, club_name, club_slug }: PendingVotes, day: string): MemberPush {
  return {
    eventKey: `${TAG}:${day}`,
    userId: user_id,
    message: {
      title: pendingVotesReminder(pending),
      body: club_name ?? `Em ${clubs} clubes`,
      url: club_slug ? quickVotingHref(club_slug) : "/inicio",
      tag: TAG,
    },
    priority: "low",
  };
}

export async function remindPendingVotes(env: Env, fetch: Fetcher, now: number): Promise<VoteReminders | "skipped"> {
  const neon = await serviceDatabase(env, fetch, now);
  if (!neon) return "skipped";
  const members = await membersWithPush(env.OPS_DB);
  const day = new Date(now).toISOString().slice(0, 10);
  const result: VoteReminders = { members: 0, queued: 0 };
  for (let start = 0; start < members.length; start += MEMBERS_PER_REQUEST) {
    const target_users = members.slice(start, start + MEMBERS_PER_REQUEST);
    const pending = accepted(await neon.rpc("pending_vote_reminders", { target_users }), "pending_vote_reminders").body as PendingVotes[];
    result.members += pending.length;
    result.queued += await queuePushes(env.OPS_DB, pending.map((row) => reminder(row, day)), now);
  }
  return result;
}
