import { Hono, type Context } from "hono";
import { runPushCron, syncWithNeon } from "../cron/neon-sync";
import { runPushTick } from "../cron/push-worker";
import { fromBase64url } from "../crypto";
import type { AppEnv } from "../env";
import { afterResponse, capBody, readBody, type Body } from "../middleware/body";
import { edgeLimit } from "../middleware/rate-limit";
import { requireSecret, requireUser } from "../middleware/require-user";
import { EXPO_PUSH_TOKEN } from "../push/expo-push";
import { parsePushMessage, type Fetcher } from "../push/message";
import {
  disableSubscription,
  enqueuePush,
  registerInstallation,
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
const MEMBER_BODY_BYTES = 16 * 1024;
const SERVICE_BODY_BYTES = 128 * 1024;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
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
    const projectId = c.env.EXPO_PROJECT_ID?.trim().toLowerCase();
    if (!projectId) return c.json({ error: "native_push_not_configured" }, 503);
    const body = await readBody(c);
    const fields = installationFields(body);
    const platform = body.platform;
    const appVersion = text(body.appVersion).slice(0, 50) || null;
    if (!fields || (platform !== "android" && platform !== "ios")) return invalid(c);
    if (text(body.projectId).toLowerCase() !== projectId) return c.json({ error: "invalid_project" }, 400);
    const result = await registerInstallation(c.env.OPS_DB, { userId: c.get("user").userId, ...fields, platform, appVersion }, now());
    if (result.kind === "token_owned_by_other") return c.json({ error: "push_token_owned_by_other" }, 409);
    return c.json({
      installation: { installationId: fields.installationId, projectId, platform, linkedAt: result.linkedAt },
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
    const result = await enqueuePush(c.env.OPS_DB, { eventKey, message, userIds: recipients, channels, state }, now());
    if (result.queued) afterResponse(c, () => runPushTick(c.env, { fetch }, now));
    return c.json(result);
  });

  push.post("/worker", requireSecret("PUSH_WORKER_SECRET"), capBody(SERVICE_BODY_BYTES), async (c) => c.json(await runPushCron(c.env, { fetch }, now)));

  push.post("/reconcile", requireSecret("PUSH_WORKER_SECRET"), capBody(SERVICE_BODY_BYTES), async (c) => {
    const synced = await syncWithNeon(c.env, fetch, now());
    return synced === "skipped" ? c.json({ error: "not_configured" }, 503) : c.json(synced);
  });

  return push;
}
