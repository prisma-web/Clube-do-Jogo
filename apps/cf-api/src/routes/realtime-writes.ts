import { isGotyEdition } from "@clube-do-jogo/domain/realtime";
import { Hono } from "hono";
import { serviceDatabase } from "../auth/ensure-profile";
import { runPushTick } from "../cron/push-worker";
import type { AppEnv, Env } from "../env";
import { afterResponse, capBody, readBody, type Body } from "../middleware/body";
import { edgeLimit } from "../middleware/rate-limit";
import { bearer, requireUser } from "../middleware/require-user";
import { queueMemberPushes } from "../push/member-pushes";
import type { Fetcher } from "../push/message";
import { armReminderWakes, armWake, clearWakes } from "../push/neon-wakes";
import { messageContent } from "../realtime/audience";
import { deliver, type Delivery } from "../realtime/deliver";
import { createdNotifications, lowerUuid, MAX_NOTIFICATIONS, routed, since } from "../realtime/notifications";
import { eq, Postgrest, rowsOf, type PostgrestResult, type PostgrestRow } from "../realtime/postgrest";
import { REALTIME_UUID, type RealtimeEventType } from "../realtime/protocol";

export type RealtimeWriteDeps = { fetch: Fetcher; now: () => number };

type Check = (value: unknown) => boolean;
type Field = { check: Check; required: boolean };
type Schema = Record<string, Field>;
type Args = Record<string, unknown>;
type Context = { db: Postgrest; service: Postgrest; ops: D1Database; userId: string; startedAt: number };
type Outcome = { result: PostgrestResult; followUp?: () => Promise<Delivery[]> };
type Action = { fields: Schema; queuesPush?: boolean; run: (ctx: Context, args: Args) => Promise<Outcome> };

const WRITE_BODY_BYTES = 16 * 1024;
const MAX_MENTIONS = 50;
const MAX_NOTIFICATION_IDS = 200;
const MAX_JSON_ARG_BYTES = 8 * 1024;
const SLUG = /^[a-z0-9:._-]+$/i;
const MEMBER_ACTIONS = ["admin", "member", "transfer", "removed", "banned", "unban", "leave"] as const;
const LEAVING_STATUS: Readonly<Record<string, string>> = { leave: "left", removed: "removed", banned: "banned" };
const SETTINGS_COLUMNS: ReadonlySet<string> = new Set([
  "vote_limit",
  "vote_limit_custom",
  "cycle_days",
  "timezone",
  "member_invites",
  "secret_voting",
  "art",
  "default_thread_level",
  "active_theme",
]);
const MEETING_NOTIFY_COLUMNS: ReadonlySet<string> = new Set(["starts_at", "location_name", "location_url", "mode"]);

const uuid: Check = (value) => typeof value === "string" && REALTIME_UUID.test(value);
const bool: Check = (value) => typeof value === "boolean";
const text =
  (max: number, min = 0): Check =>
  (value) =>
    typeof value === "string" && [...value].length >= min && [...value].length <= max;
const nullable =
  (check: Check): Check =>
  (value) =>
    value === null || check(value);
const uuids =
  (max: number, min = 0): Check =>
  (value) =>
    Array.isArray(value) && value.length >= min && value.length <= max && value.every(uuid);
const oneOf =
  (...values: readonly string[]): Check =>
  (value) =>
    typeof value === "string" && values.includes(value);
const year: Check = (value) => typeof value === "number" && isGotyEdition(value);
const slug =
  (max: number): Check =>
  (value) =>
    typeof value === "string" && value.length >= 1 && value.length <= max && SLUG.test(value);
const plainObject: Check = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value) && JSON.stringify(value).length <= MAX_JSON_ARG_BYTES;
const scalarOrObject: Check = (value) =>
  value === null || ["string", "number", "boolean"].includes(typeof value) || plainObject(value);
const settingsChanges: Check = (value) =>
  plainObject(value) &&
  Object.keys(value as Body).length > 0 &&
  Object.entries(value as Body).every(([column, cell]) => SETTINGS_COLUMNS.has(column) && scalarOrObject(cell));

const required = (check: Check): Field => ({ check, required: true });
const optional = (check: Check): Field => ({ check, required: false });

function parseArgs(schema: Schema, value: unknown): Args | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const input = value as Body;
  for (const key of Object.keys(input)) if (!Object.hasOwn(schema, key)) return null;
  for (const [key, field] of Object.entries(schema)) {
    if (!Object.hasOwn(input, key) || input[key] === undefined) {
      if (field.required) return null;
      continue;
    }
    if (!field.check(input[key])) return null;
  }
  return input;
}

function pick(args: Args, keys: readonly string[]): Args {
  return Object.fromEntries(keys.filter((key) => args[key] !== undefined).map((key) => [key, args[key]]));
}

function idOf(body: unknown): string | null {
  const id = rowsOf(body)[0]?.id;
  return typeof id === "string" && REALTIME_UUID.test(id) ? id : null;
}

async function first(db: Postgrest, table: string, filters: Record<string, string>, extra?: Record<string, string>) {
  return (await db.rows(table, filters, extra))[0];
}

async function lookup(
  db: Postgrest,
  table: string,
  filters: Record<string, string>,
  select: string,
  extra: Record<string, string> = {},
): Promise<PostgrestRow[] | null> {
  const query = new URLSearchParams({ select, ...extra });
  for (const [column, value] of Object.entries(filters)) query.append(column, value);
  const result = await db.call("GET", table, { query });
  return result.ok ? rowsOf(result.body) : null;
}

function refused(status: number, error: string): Outcome {
  return { result: { ok: false, status, body: { error } } };
}

async function existingNotificationIds(ctx: Context, filters: Record<string, string>): Promise<Set<string> | null> {
  const rows = await lookup(ctx.service, "user_notifications", filters, "id", {
    order: "created_at.desc,id.desc",
    limit: String(MAX_NOTIFICATIONS),
  }).catch(() => null);
  if (rows === null) return null;
  return new Set(
    rows.flatMap((row) => {
      const id = lowerUuid(row.id);
      return id ? [id] : [];
    }),
  );
}

type MeetingNotificationMode = "create" | "approve" | "decide" | "update" | "cancel";

function messageNotifications(ctx: Context, messageId: string): Promise<Delivery[]> {
  return createdNotifications(ctx.service, { dedupe_key: eq(`message:${messageId}`) });
}

function cycleNotifications(ctx: Context, cycleId: unknown): Promise<Delivery[]> {
  const cycle = lowerUuid(cycleId);
  if (!cycle) return Promise.resolve([]);
  return createdNotifications(ctx.service, { dedupe_key: eq(`cycle-started:${cycle}`), created_at: since(ctx.startedAt) });
}

function meetingUpdateNotifies(changes: unknown): boolean {
  return typeof changes === "object" && changes !== null && Object.keys(changes).some((key) => MEETING_NOTIFY_COLUMNS.has(key));
}

function meetingChangedFilters(ctx: Context, meetingId: string, clubId?: string): Record<string, string> {
  return {
    kind: eq("meeting_changed"),
    "payload->>meeting_id": eq(meetingId),
    ...(clubId ? { club_id: eq(clubId) } : {}),
    created_at: since(ctx.startedAt),
  };
}

function meetingNotifications(
  ctx: Context,
  meetingId: unknown,
  clubId: unknown,
  mode: MeetingNotificationMode,
  seenBefore?: ReadonlySet<string> | null,
): Promise<Delivery[]> {
  const id = lowerUuid(meetingId);
  const club = lowerUuid(clubId);
  if (!id || !club) return Promise.resolve([]);
  const created_at = since(ctx.startedAt);
  if (mode === "create") {
    return createdNotifications(ctx.service, { dedupe_key: `in.(meeting-proposed:${id},meeting-scheduled:${id},meeting-created:${id})`, created_at });
  }
  if (mode === "approve") return createdNotifications(ctx.service, { dedupe_key: eq(`meeting-created:${id}`), created_at });
  if (mode === "decide") return createdNotifications(ctx.service, { dedupe_key: eq(`meeting-scheduled:${id}`), created_at });
  if (mode === "cancel") return createdNotifications(ctx.service, { dedupe_key: eq(`meeting-cancelled:${id}`), created_at });
  if (seenBefore === null) return Promise.resolve([]);
  return createdNotifications(ctx.service, meetingChangedFilters(ctx, id, club), seenBefore);
}

function inviteNotifications(ctx: Context, clubId: unknown): Promise<Delivery[]> {
  const club = lowerUuid(clubId);
  if (!club) return Promise.resolve([]);
  return createdNotifications(ctx.service, { kind: eq("invite_accepted"), actor_id: eq(ctx.userId), club_id: eq(club), created_at: since(ctx.startedAt) });
}

function rpcAction(
  rpc: string,
  fields: Schema,
  sent: readonly string[],
  followUp: (ctx: Context, args: Args, body: unknown, before: PostgrestRow | undefined) => Promise<Delivery[]>,
  options: { fixed?: Args; before?: (ctx: Context, args: Args) => Promise<PostgrestRow | undefined>; queuesPush?: boolean } = {},
): Action {
  return {
    fields,
    queuesPush: options.queuesPush,
    run: async (ctx, args) => {
      const before = options.before ? await options.before(ctx, args) : undefined;
      const result = await ctx.db.rpc(rpc, { ...options.fixed, ...pick(args, sent) });
      return { result, followUp: () => followUp(ctx, args, result.body, before) };
    },
  };
}

const THREADS = {
  cycle: { messages: "club_comments", reactions: "comment_reactions", messageKey: "comment_id", threadColumn: "cycle_id" },
  meeting: { messages: "club_messages", reactions: "club_message_reactions", messageKey: "message_id", threadColumn: "thread_id" },
} as const;

function threadMessages(kind: keyof typeof THREADS): Record<string, Action> {
  const { messages, threadColumn } = THREADS[kind];
  const fixed = { thread_kind: kind };
  const spoiler = { message_spoiler: optional(bool), message_spoiler_hint: optional(nullable(text(200))) };
  const reread = (id: string, ctx: Context) => first(ctx.db, messages, { id: eq(id) });
  const rowOf = (item: PostgrestRow): PostgrestRow => ({ id: item.id, club_id: item.club_id, [threadColumn]: item.thread_id });
  return {
    create: rpcAction(
      "post_thread_message",
      { thread_id: required(uuid), message_body: required(text(4000, 1)), reply_to: optional(nullable(uuid)), mentions: optional(uuids(MAX_MENTIONS)), ...spoiler },
      ["thread_id", "message_body", "reply_to", "mentions", "message_spoiler", "message_spoiler_hint"],
      async (ctx, _args, body) => {
        const message = rowsOf(body)[0];
        const id = idOf(body);
        if (!id) return [];
        const [content, notifications] = await Promise.all([messageContent(ctx, messages, message), messageNotifications(ctx, id)]);
        const posted = routed(messages, "INSERT", rowOf(message));
        return [...posted.map((delivery) => ({ ...delivery, content })), ...notifications];
      },
      { fixed, queuesPush: true },
    ),
    edit: rpcAction(
      "edit_thread_message",
      { message_id: required(uuid), message_body: required(text(4000, 1)), mentions: optional(uuids(MAX_MENTIONS)), ...spoiler },
      ["message_id", "message_body", "mentions", "message_spoiler", "message_spoiler_hint"],
      async (ctx, args, body) => {
        const message = rowsOf(body)[0];
        const answered = message?.id && message.club_id && message.thread_id;
        return routed(messages, "UPDATE", answered ? rowOf(message) : await reread(String(args.message_id), ctx));
      },
      { fixed },
    ),
    delete: rpcAction(
      "delete_thread_message",
      { message_id: required(uuid) },
      ["message_id"],
      async (ctx, args, _body, before) =>
        kind === "cycle" ? routed(messages, "DELETE", before) : routed(messages, "UPDATE", before ?? (await reread(String(args.message_id), ctx))),
      { fixed, before: (ctx, args) => reread(String(args.message_id), ctx) },
    ),
  };
}

function threadReactions(kind: keyof typeof THREADS): Record<string, Action> {
  const { reactions, messageKey, threadColumn } = THREADS[kind];
  const toggle = (enabled: boolean): Action => ({
    fields: { message_id: required(uuid), reaction: required(text(32, 1)) },
    run: async (ctx, args) => {
      const messageId = String(args.message_id).toLowerCase();
      const raw = await ctx.db.rpc("set_thread_reaction_outcome", { thread_kind: kind, enabled, message_id: messageId, reaction: args.reaction });
      const body = raw.ok ? rowsOf(raw.body)[0] : undefined;
      const result = raw.ok ? { ...raw, body: typeof body?.enabled === "boolean" ? body.enabled : enabled } : raw;
      const followUp = async () => {
        if (body?.changed !== true) return [];
        const clubId = lowerUuid(body.club_id);
        const threadId = lowerUuid(body.thread_id);
        if (!clubId || !threadId) return [];
        const row = { id: lowerUuid(body.id) ?? undefined, [messageKey]: messageId, club_id: clubId, [threadColumn]: threadId };
        return routed(reactions, enabled ? "INSERT" : "DELETE", row);
      };
      return { result, followUp };
    },
  });
  return { add: toggle(true), remove: toggle(false) };
}

async function latestCycle(ctx: Context, clubId: string, notifies: boolean): Promise<Delivery[]> {
  const rows = await lookup(ctx.db, "club_cycles", { club_id: eq(clubId) }, "*", { order: "month.desc", limit: "1" }).catch(() => null);
  if (rows === null) return [];
  const row = rows[0];
  if (!row) return routed("club_cycles", "DELETE", { club_id: clubId });
  return [...routed("club_cycles", "UPDATE", row), ...(notifies ? await cycleNotifications(ctx, row.id) : [])];
}

function cycleHistory(rpc: string, fields: Schema, sent: readonly string[], notifies: boolean): Action {
  return {
    fields,
    queuesPush: true,
    run: async (ctx, args) => {
      const rows = await lookup(ctx.db, "club_cycle_changes", { id: eq(String(args.change_event_id)) }, "club_id");
      if (!rows) return refused(502, "upstream_unavailable");
      const clubId = lowerUuid(rows[0]?.club_id);
      if (!clubId) return refused(403, "forbidden");
      if (args.club_id !== undefined && String(args.club_id).toLowerCase() !== clubId) return refused(400, "invalid_request");
      const result = await ctx.db.rpc(rpc, pick(args, sent));
      return { result, followUp: async () => latestCycle(ctx, clubId, notifies) };
    },
  };
}

const clubCycles: Record<string, Action> = {
  "set-game": rpcAction(
    "set_scoped_club_game",
    { target_club: required(uuid), selected_game_id: required(text(128, 1)), mode: required(text(32, 1)) },
    ["target_club", "selected_game_id", "mode"],
    async (ctx, args) => latestCycle(ctx, String(args.target_club).toLowerCase(), true),
    { queuesPush: true },
  ),
  undo: cycleHistory(
    "scoped_cycle_undo",
    { club_id: optional(uuid), change_event_id: required(uuid), force_delete: optional(bool) },
    ["change_event_id", "force_delete"],
    false,
  ),
  redo: cycleHistory("scoped_cycle_redo", { club_id: optional(uuid), change_event_id: required(uuid) }, ["change_event_id"], true),
};

const clubSettings: Record<string, Action> = {
  update: {
    fields: { club_id: required(uuid), changes: required(settingsChanges) },
    run: async (ctx, args) => {
      const query = new URLSearchParams({ club_id: eq(String(args.club_id)), select: "*" });
      const result = await ctx.db.call("PATCH", "club_settings", { query, body: args.changes });
      return { result, followUp: async () => routed("club_settings", "UPDATE", rowsOf(result.body)[0]) };
    },
  },
  reveal: rpcAction(
    "set_club_votes_revealed",
    { target_club: required(uuid), revealed: required(bool) },
    ["target_club", "revealed"],
    async (ctx, args) => {
      const club = eq(String(args.target_club).toLowerCase());
      return [
        ...routed("club_settings", "UPDATE", await first(ctx.db, "club_settings", { club_id: club })),
        ...(args.revealed ? await createdNotifications(ctx.service, { kind: eq("votes_revealed"), club_id: club, created_at: since(ctx.startedAt) }) : []),
      ];
    },
    { queuesPush: true },
  ),
};

function meetingAction(
  rpc: string,
  fields: Schema,
  options: { eventType?: RealtimeEventType; sent?: readonly string[]; notifyMode?: MeetingNotificationMode } = {},
): Action {
  const eventType = options.eventType ?? "UPDATE";
  const sent = options.sent ?? Object.keys(fields);
  return {
    fields,
    queuesPush: options.notifyMode !== undefined,
    run: async (ctx, args) => {
      const targetId = eventType === "INSERT" ? null : lowerUuid(args.target_meeting);
      const notifiesUpdate = options.notifyMode === "update" && meetingUpdateNotifies(args.changes);
      const seenBefore = notifiesUpdate && targetId ? await existingNotificationIds(ctx, meetingChangedFilters(ctx, targetId)) : undefined;
      const result = await ctx.db.rpc(rpc, pick(args, sent));
      const followUp = async () => {
        const id = eventType === "INSERT" ? idOf(result.body) : String(args.target_meeting);
        const row = id ? await first(ctx.db, "club_meetings", { id: eq(id) }) : undefined;
        if (row) await armReminderWakes(ctx.ops, [row], ctx.startedAt);
        else if (options.notifyMode) throw new Error(`${rpc}: the meeting could not be read back`);
        const notify = options.notifyMode && (options.notifyMode !== "update" || notifiesUpdate);
        return [
          ...routed("club_meetings", eventType, row),
          ...(notify && row ? await meetingNotifications(ctx, row.id, row.club_id, options.notifyMode!, seenBefore) : []),
        ];
      };
      return { result, followUp };
    },
  };
}

function meetingOptionAction(rpc: string, fields: Schema, sent: readonly string[]): Action {
  return {
    fields: { target_meeting: optional(uuid), target_option: required(uuid), ...fields },
    run: async (ctx, args) => {
      const rows = await lookup(ctx.db, "club_meeting_options", { id: eq(String(args.target_option)) }, "meeting_id,club_id");
      if (!rows) return refused(502, "upstream_unavailable");
      const meetingId = lowerUuid(rows[0]?.meeting_id);
      const clubId = lowerUuid(rows[0]?.club_id);
      if (!meetingId || !clubId) return refused(403, "forbidden");
      if (args.target_meeting !== undefined && String(args.target_meeting).toLowerCase() !== meetingId) return refused(400, "invalid_request");
      const result = await ctx.db.rpc(rpc, pick(args, sent));
      return { result, followUp: async () => routed("club_meetings", "UPDATE", { id: meetingId, club_id: clubId }) };
    },
  };
}

const meetingText = optional(nullable(text(2000)));
const instant = optional(nullable(text(40)));

const clubMeetings: Record<string, Action> = {
  create: meetingAction(
    "create_club_meeting",
    {
      target_club: required(uuid),
      meeting_title: meetingText,
      meeting_mode: required(text(32, 1)),
      meeting_notes: meetingText,
      meeting_starts_at: instant,
      place_name: meetingText,
      place_url: meetingText,
      meeting_game: optional(oneOf("current", "next", "none")),
    },
    { eventType: "INSERT", notifyMode: "create" },
  ),
  approve: meetingAction("approve_club_meeting", { target_meeting: required(uuid) }, { notifyMode: "approve" }),
  "add-option": meetingAction("add_meeting_option", {
    target_meeting: required(uuid),
    option_kind: required(oneOf("time", "place")),
    option_starts_at: instant,
    place_name: meetingText,
    place_url: meetingText,
  }),
  "remove-option": meetingOptionAction("remove_meeting_option", {}, ["target_option"]),
  "option-vote": meetingOptionAction("set_meeting_option_vote", { available: required(bool) }, ["target_option", "available"]),
  decide: meetingAction(
    "decide_club_meeting",
    {
      target_meeting: required(uuid),
      time_option: optional(nullable(uuid)),
      place_option: optional(nullable(uuid)),
      meeting_starts_at: instant,
      place_name: meetingText,
      place_url: meetingText,
    },
    { notifyMode: "decide" },
  ),
  update: meetingAction("update_club_meeting", { target_meeting: required(uuid), changes: required(plainObject) }, { notifyMode: "update" }),
  cancel: meetingAction("cancel_club_meeting", { target_meeting: required(uuid), reason: meetingText }, { notifyMode: "cancel" }),
  complete: meetingAction("complete_club_meeting", { target_meeting: required(uuid) }),
  rsvp: meetingAction("set_meeting_rsvp", { target_meeting: required(uuid), rsvp_status: optional(nullable(text(32))), rsvp_reason: meetingText }),
};

function membershipChange(clubId: string, userId: string, action: string): PostgrestRow {
  if (action === "admin" || action === "member") return { club_id: clubId, user_id: userId, role: action, status: "active" };
  if (action === "transfer") return { club_id: clubId, user_id: userId, role: "owner", status: "active" };
  return { club_id: clubId, user_id: userId, status: LEAVING_STATUS[action] ?? "removed" };
}

async function joined(ctx: Context, clubId: string | null, changed: boolean): Promise<Delivery[]> {
  if (!changed || !clubId) return [];
  return [...routed("club_memberships", "INSERT", { club_id: clubId, user_id: ctx.userId }), ...(await inviteNotifications(ctx, clubId))];
}

const clubMemberships: Record<string, Action> = {
  manage: rpcAction(
    "manage_club_member",
    { target_club: required(uuid), target_user: required(uuid), action: required(oneOf(...MEMBER_ACTIONS)) },
    ["target_club", "target_user", "action"],
    async (ctx, args) => {
      const clubId = String(args.target_club).toLowerCase();
      const userId = String(args.target_user).toLowerCase();
      const action = String(args.action);
      const deliveries = routed("club_memberships", "UPDATE", membershipChange(clubId, userId, action));
      if (action === "transfer") deliveries.push(...routed("club_memberships", "UPDATE", { club_id: clubId, user_id: ctx.userId, role: "admin", status: "active" }));
      if (LEAVING_STATUS[action]) deliveries.push({ scope: "club", target: clubId, disconnectUserId: userId });
      return deliveries;
    },
  ),
  join: {
    fields: { invite_hash: required(text(256, 1)) },
    queuesPush: true,
    run: async (ctx, args) => {
      const raw = await ctx.db.rpc("accept_club_invite_outcome", { invite_hash: args.invite_hash });
      const body = raw.ok ? rowsOf(raw.body)[0] : undefined;
      const clubId = lowerUuid(body?.club_id);
      const result = raw.ok && clubId ? { ...raw, body: clubId } : raw;
      return { result, followUp: () => joined(ctx, clubId, body?.changed === true) };
    },
  },
  redeem: rpcAction(
    "redeem_club_invite",
    { token_or_code: required(text(256, 1)) },
    ["token_or_code"],
    async (ctx, _args, body) => {
      const invite = rowsOf(body)[0];
      return joined(ctx, lowerUuid(invite?.club_id), invite?.joined === true);
    },
    { queuesPush: true },
  ),
};

const notifications: Record<string, Action> = {
  read: rpcAction("mark_notifications_read", { ids: optional(uuids(MAX_NOTIFICATION_IDS, 1)) }, ["ids"], async (ctx, _args, body) =>
    typeof body === "number" && body > 0 ? routed("user_notifications", "UPDATE", { user_id: ctx.userId }) : [],
  ),
  unread: {
    fields: { ids: required(uuids(MAX_NOTIFICATION_IDS, 1)) },
    run: async (ctx, args) => {
      const ids = (args.ids as string[]).join(",");
      const query = new URLSearchParams({ id: `in.(${ids})`, user_id: eq(ctx.userId), select: "*" });
      const result = await ctx.db.call("PATCH", "user_notifications", { query, body: { read_at: null } });
      return { result, followUp: async () => routed("user_notifications", "UPDATE", rowsOf(result.body)[0]) };
    },
  },
};

const rewardGrants: Record<string, Action> = {
  acknowledge: rpcAction("acknowledge_reward_grant", { target_grant_id: required(uuid) }, ["target_grant_id"], async (ctx, args) =>
    routed("user_reward_grants", "UPDATE", await first(ctx.db, "user_reward_grants", { id: eq(String(args.target_grant_id)) })),
  ),
};

const gotyEvents: Record<string, Action> = {
  settings: rpcAction(
    "set_goty_event_settings",
    {
      target_edition_year: required(year),
      next_status: optional(nullable(text(32))),
      next_voting_closes_at: instant,
      clear_voting_closes_at: optional(bool),
      next_personal_voting_open: optional(nullable(bool)),
    },
    ["target_edition_year", "next_status", "next_voting_closes_at", "clear_voting_closes_at", "next_personal_voting_open"],
    async (ctx, args, body) =>
      routed(
        "goty_events",
        "UPDATE",
        rowsOf(body).find((row) => row.edition_year === args.target_edition_year) ??
          (await first(ctx.db, "goty_events", { edition_year: eq(Number(args.target_edition_year)) })),
      ),
  ),
};

const gotyCategories: Record<string, Action> = {
  winner: rpcAction(
    "set_goty_category_winner",
    { target_category_id: required(slug(128)), target_winner_nominee_id: optional(nullable(slug(160))) },
    ["target_category_id", "target_winner_nominee_id"],
    async (ctx, args) => routed("goty_categories", "UPDATE", await first(ctx.db, "goty_categories", { id: eq(String(args.target_category_id)) })),
  ),
};

export const REALTIME_WRITES: Readonly<Record<string, Record<string, Action>>> = {
  "cycle-comments": threadMessages("cycle"),
  "comment-reactions": threadReactions("cycle"),
  "club-messages": threadMessages("meeting"),
  "club-message-reactions": threadReactions("meeting"),
  "club-cycles": clubCycles,
  "club-settings": clubSettings,
  "club-meetings": clubMeetings,
  "club-memberships": clubMemberships,
  notifications,
  "reward-grants": rewardGrants,
  "goty-events": gotyEvents,
  "goty-categories": gotyCategories,
};

function upstreamResponse(result: PostgrestResult): Response {
  if (result.status === 204 || result.status === 205 || result.status === 304) return new Response(null, { status: result.status });
  return Response.json(result.body ?? null, { status: result.status });
}

type Settlement = { followUp?: Outcome["followUp"]; queuesPush?: boolean; wake: string | null };

async function settleWrite(env: Env, ctx: Context, { fetch, now }: RealtimeWriteDeps, { followUp, queuesPush, wake }: Settlement): Promise<void> {
  const [broadcast, pushes] = await Promise.allSettled([
    followUp?.().then((deliveries) => deliver(env, deliveries)),
    queuesPush ? queueMemberPushes(ctx.ops, ctx.service, ctx.startedAt) : null,
  ]);
  for (const step of [broadcast, pushes]) if (step.status === "rejected") console.error("settling a write failed", step.reason);
  if (wake && broadcast.status === "fulfilled" && pushes.status === "fulfilled" && !pushes.value?.waiting) await clearWakes(ctx.ops, [wake]);
  if (pushes.status === "fulfilled" && pushes.value?.queued) await runPushTick(env, { fetch }, now);
}

export function realtimeWriteRoutes({ fetch, now }: RealtimeWriteDeps) {
  const writes = new Hono<AppEnv>();
  const member = [requireUser(now), edgeLimit("READ_LIMITER", (c) => c.get("user").userId), capBody(WRITE_BODY_BYTES)] as const;

  for (const [path, actions] of Object.entries(REALTIME_WRITES)) {
    writes.post(`/${path}`, ...member, async (c) => {
      const body = await readBody(c);
      const action = typeof body.action === "string" && Object.hasOwn(actions, body.action) ? actions[body.action] : null;
      const args = action ? parseArgs(action.fields, body.args ?? {}) : null;
      if (!action || !args) return c.json({ error: "invalid_request" }, 400);
      const userId = c.get("user").userId.toLowerCase();
      const db = Postgrest.for(fetch, c.env, bearer(c.req.header("authorization")) ?? "");
      const service = await serviceDatabase(c.env, fetch, now());
      if (!db || !service) return c.json({ error: "not_configured" }, 503);
      const ctx: Context = { db, service, ops: c.env.OPS_DB, userId, startedAt: now() };
      const [outcome, wake] = await Promise.all([
        action.run(ctx, args).catch((error: unknown) => {
          console.error("realtime write failed", error);
          return null;
        }),
        action.queuesPush ? armWake(ctx.ops, "write", ctx.startedAt) : null,
      ]);
      if (!outcome) return c.json({ error: "upstream_unavailable" }, 502);
      const { result, followUp } = outcome;
      if (result.ok) afterResponse(c, () => settleWrite(c.env, ctx, { fetch, now }, { followUp, queuesPush: action.queuesPush, wake }));
      else if (wake && result.status < 500) afterResponse(c, () => clearWakes(ctx.ops, [wake]));
      return upstreamResponse(result);
    });
  }

  return writes;
}
