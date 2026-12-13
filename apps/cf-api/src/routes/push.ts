import { MEETING_REMINDER_RULES } from "@clube-do-jogo/domain/meetings";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { runPushTick } from "../cron/push-worker";
import { fromBase64url } from "../crypto";
import type { AppEnv } from "../env";
import { edgeLimit } from "../middleware/rate-limit";
import { requireSecret, requireUser } from "../middleware/require-user";
import { EXPO_PUSH_TOKEN } from "../push/expo-push";
import { parsePushMessage, type Fetcher } from "../push/message";
import {
  cancelReminders,
  DEFAULT_REMINDER_KIND,
  disableSubscription,
  enqueuePush,
  registerInstallation,
  scheduleReminders,
  subscriptionStatus,
  unlinkInstallation,
  upsertSubscription,
  type Channel,
  type EnqueueInput,
} from "../push/store";
import { isAllowedPushEndpoint, vapidKeys } from "../push/web-push";

export type PushDeps = { fetch: Fetcher; now: () => number };

const ID = /^[A-Za-z0-9-]{1,64}$/;
const EVENT_KEY = /^[A-Za-z0-9:._-]{1,200}$/;
const MAX_RECIPIENTS = 1000;
const REMINDER_PAST_TOLERANCE_MS = 60_000;
const MEMBER_BODY_BYTES = 16 * 1024;
const SERVICE_BODY_BYTES = 128 * 1024;
const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

const REMINDER_KINDS: ReadonlySet<string> = new Set([DEFAULT_REMINDER_KIND, ...MEETING_REMINDER_RULES.map((rule) => rule.kind)]);

type Body = Record<string, unknown>;

async function readBody(c: Context<AppEnv>): Promise<Body> {
  const body: unknown = await c.req.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Body) : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function capBody(maxSize: number) {
  return bodyLimit({ maxSize, onError: (c) => c.json({ error: "payload_too_large" }, 413) });
}

function instant(value: string): number | null {
  const match = ISO_INSTANT.exec(value);
  if (!match) return null;
  const [year, month, day] = match.slice(1, 4).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return Date.parse(value);
}

function invalid(c: Context<AppEnv>) {
  return c.json({ error: "invalid_request" }, 400);
}

async function isP256Point(value: string): Promise<boolean> {
  const point = fromBase64url(value);
  if (point?.length !== 65 || point[0] !== 4) return false;
  return crypto.subtle.importKey("raw", point, { name: "ECDH", namedCurve: "P-256" }, false, []).then(
    () => true,
    () => false,
  );
}

function userIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_RECIPIENTS) return null;
  if (!value.every((id): id is string => typeof id === "string" && ID.test(id))) return null;
  return [...new Set(value)];
}

function installationFields(body: Body) {
  const installationId = text(body.installationId);
  const expoPushToken = text(body.expoPushToken);
  if (installationId.length < 8 || installationId.length > 200 || !EXPO_PUSH_TOKEN.test(expoPushToken)) return null;
  return { installationId, expoPushToken };
}

function reminderKind(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  return typeof value === "string" && REMINDER_KINDS.has(value) ? value : null;
}

function pushState(value: unknown): EnqueueInput["state"] | null | undefined {
  if (value === undefined) return undefined;
  const record = value as Body | null;
  const key = text(record?.key);
  const stateValue = record?.value;
  if (!key || key.length > 200) return null;
  if (stateValue !== null && (typeof stateValue !== "string" || stateValue.length > 200)) return null;
  return { key, value: stateValue };
}

export function pushRoutes({ fetch, now }: PushDeps) {
  const push = new Hono<AppEnv>();
  const member = [requireUser(now), edgeLimit("READ_LIMITER", (c) => c.get("user").userId), capBody(MEMBER_BODY_BYTES)] as const;
  const service = [requireSecret("PUSH_ENQUEUE_SECRET"), capBody(SERVICE_BODY_BYTES)] as const;

  push.post("/subscribe", ...member, async (c) => {
    const body = await readBody(c);
    const keys = (body.keys ?? {}) as Body;
    const endpoint = text(body.endpoint);
    const p256dh = text(keys.p256dh);
    const auth = text(keys.auth);
    if (!endpoint || !(await isP256Point(p256dh)) || fromBase64url(auth)?.length !== 16) return invalid(c);
    if (!isAllowedPushEndpoint(endpoint)) return c.json({ error: "endpoint_not_allowed" }, 400);
    const outcome = await upsertSubscription(
      c.env.OPS_DB,
      { userId: c.get("user").userId, endpoint, p256dh, auth, userAgent: c.req.header("user-agent")?.slice(0, 300) ?? null },
      now(),
    );
    return outcome === "saved" ? c.json({ ok: true }) : c.json({ error: "subscription_owned_by_other" }, 409);
  });

  push.delete("/subscribe", ...member, async (c) => {
    const endpoint = text((await readBody(c)).endpoint);
    if (!endpoint || endpoint.length > 2048) return invalid(c);
    await disableSubscription(c.env.OPS_DB, c.get("user").userId, endpoint, now());
    return c.json({ ok: true });
  });

  push.get("/subscribe/status", ...member, async (c) => {
    const endpoint = c.req.query("endpoint") ?? null;
    if (endpoint && endpoint.length > 2048) return invalid(c);
    c.header("cache-control", "no-store");
    return c.json(await subscriptionStatus(c.env.OPS_DB, c.get("user").userId, endpoint));
  });

  push.post("/native-installations", ...member, async (c) => {
    if (!c.env.EXPO_PROJECT_ID) return c.json({ error: "native_push_not_configured" }, 503);
    const body = await readBody(c);
    const fields = installationFields(body);
    const platform = body.platform;
    const appVersion = text(body.appVersion).slice(0, 50) || null;
    if (!fields || (platform !== "android" && platform !== "ios")) return invalid(c);
    if (text(body.projectId) !== c.env.EXPO_PROJECT_ID) return c.json({ error: "invalid_project" }, 400);
    const result = await registerInstallation(c.env.OPS_DB, { userId: c.get("user").userId, ...fields, platform, appVersion }, now());
    if (result.kind === "token_owned_by_other") return c.json({ error: "push_token_owned_by_other" }, 409);
    return c.json({
      installation: { installationId: fields.installationId, projectId: c.env.EXPO_PROJECT_ID, platform, linkedAt: result.linkedAt },
      rotated: result.rotated,
      transferred: result.transferred,
    });
  });

  push.delete("/native-installations", ...member, async (c) => {
    const fields = installationFields(await readBody(c));
    if (!fields) return invalid(c);
    const unlinked = await unlinkInstallation(c.env.OPS_DB, c.get("user").userId, fields.installationId, fields.expoPushToken, now());
    return c.json({ unlinked });
  });

  push.post("/enqueue", ...service, async (c) => {
    const body = await readBody(c);
    const eventKey = text(body.eventKey);
    const message = parsePushMessage(body.message);
    const recipients = userIds(body.userIds);
    const state = pushState(body.state);
    if (!EVENT_KEY.test(eventKey) || !message || !recipients || state === null) return invalid(c);
    const channels: Channel[] = vapidKeys(c.env) ? ["web", "expo"] : ["expo"];
    return c.json(await enqueuePush(c.env.OPS_DB, { eventKey, message, userIds: recipients, channels, state }, now()));
  });

  push.post("/reminders", ...service, async (c) => {
    const body = await readBody(c);
    const meetingId = text(body.meetingId);
    const clubId = text(body.clubId);
    const recipients = userIds(body.userIds);
    const remindAt = instant(text(body.remindAt));
    const message = parsePushMessage({ title: body.title, body: body.body, url: body.url });
    const kind = body.kind === undefined ? DEFAULT_REMINDER_KIND : reminderKind(body.kind);
    if (!ID.test(meetingId) || !ID.test(clubId) || !recipients || !message || remindAt === null || !kind) return invalid(c);
    if (remindAt < now() - REMINDER_PAST_TOLERANCE_MS) return c.json({ error: "remind_at_in_past" }, 400);
    const scheduled = await scheduleReminders(c.env.OPS_DB, { meetingId, clubId, kind, userIds: recipients, remindAt, message }, now());
    return c.json({ scheduled });
  });

  push.delete("/reminders/:meetingId", ...service, async (c) => {
    const meetingId = c.req.param("meetingId");
    const clubId = c.req.query("clubId");
    const userId = c.req.query("userId");
    const kind = reminderKind(c.req.query("kind"));
    if (!ID.test(meetingId) || kind === null || [clubId, userId].some((id) => id !== undefined && !ID.test(id))) return invalid(c);
    return c.json(await cancelReminders(c.env.OPS_DB, { meetingId, clubId, userId, kind }, now()));
  });

  push.post("/worker", requireSecret("PUSH_WORKER_SECRET"), capBody(SERVICE_BODY_BYTES), async (c) => c.json(await runPushTick(c.env, { fetch }, now)));

  return push;
}
