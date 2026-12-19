import { Hono, type Handler } from "hono";
import { hasActiveSession } from "../auth/store";
import type { AppEnv, Env } from "../env";
import { capBody, readBody } from "../middleware/body";
import { edgeLimit } from "../middleware/rate-limit";
import { bearer, requireSecret, requireUser } from "../middleware/require-user";
import type { Fetcher } from "../push/message";
import { clubHub, deliver, hubStub, userHub } from "../realtime/deliver";
import { eq, Postgrest, rowsOf } from "../realtime/postgrest";
import {
  canonicalTarget,
  isAllowedSocketOrigin,
  isRealtimeScope,
  isRealtimeTarget,
  REALTIME_UUID,
  routedEvent,
  SCOPE_HEADER,
  TARGET_HEADER,
  websocketUrl,
  type RealtimeScope,
} from "../realtime/protocol";
import { AUTH_EXP_CAP_MS, mintTicket, TICKET_TTL_MS, verifyTicket } from "../realtime/ticket";

export type RealtimeDeps = { fetch: Fetcher; now: () => number };

const TICKET_BODY_BYTES = 1024;
const BROADCAST_BODY_BYTES = 64 * 1024;

async function activeMembers(fetcher: Fetcher, env: Env, token: string, clubId: string): Promise<string[] | null> {
  const database = Postgrest.for(fetcher, env, token);
  if (!database) return null;
  const query = new URLSearchParams({ club_id: eq(clubId), status: "eq.active", select: "user_id" });
  const result = await database.call("GET", "club_memberships", { query }).catch(() => null);
  if (!result?.ok) return null;
  return rowsOf(result.body).flatMap(({ user_id }) => (typeof user_id === "string" ? [user_id.toLowerCase()] : []));
}

async function isActiveMember(fetcher: Fetcher, env: Env, token: string, userId: string, clubId: string): Promise<boolean | null> {
  const club = clubHub(env, clubId);
  if (!club) return null;
  const { known, now: askedAt } = await club.knownMember(userId);
  if (known) return true;
  const members = await activeMembers(fetcher, env, token, clubId);
  if (!members) return null;
  if (!members.includes(userId)) return false;
  await club.rememberMembers(members, askedAt);
  return true;
}

function ticketTarget(body: Record<string, unknown>, userId: string): { scope: RealtimeScope; target: string } | null {
  if (body.scope === "user") return { scope: "user", target: userId };
  if (body.scope === "club") return isRealtimeTarget("club", body.clubId) ? { scope: "club", target: canonicalTarget("club", body.clubId) } : null;
  if (body.scope === "goty" && typeof body.editionYear === "number" && isRealtimeTarget("goty", String(body.editionYear))) {
    return { scope: "goty", target: String(body.editionYear) };
  }
  return null;
}

export function realtimeSocket({ now }: Pick<RealtimeDeps, "now">): Handler<AppEnv> {
  return async (c) => {
    if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return c.json({ error: "upgrade_required" }, 426);
    if (!isAllowedSocketOrigin(c.req.header("origin"), c.env.WEB_ORIGIN, c.req.url)) return c.json({ error: "forbidden_origin" }, 403);
    const scope = c.req.param("scope");
    const target = c.req.param("target");
    if (!isRealtimeScope(scope) || !isRealtimeTarget(scope, target)) return c.json({ error: "invalid_target" }, 400);
    const upgradeNow = now();
    const claims = await verifyTicket(c.env, c.req.query("ticket") ?? "", upgradeNow, { scope, target });
    if (!claims) return c.json({ error: "invalid_ticket" }, 401);
    if (claims.authExp <= upgradeNow || !(await hasActiveSession(c.env.OPS_DB, claims.sub, claims.sid, upgradeNow))) {
      return c.json({ error: "revoked_ticket" }, 403);
    }
    const stub = hubStub(c.env, scope, target);
    if (!stub) return c.json({ error: "not_configured" }, 503);
    const headers = new Headers(c.req.raw.headers);
    headers.set(SCOPE_HEADER, scope);
    headers.set(TARGET_HEADER, canonicalTarget(scope, target));
    return stub.fetch(new Request(c.req.url, { method: "GET", headers }));
  };
}

export function realtimeRoutes(deps: RealtimeDeps) {
  const realtime = new Hono<AppEnv>();

  realtime.post(
    "/ticket",
    requireUser(deps.now),
    edgeLimit("READ_LIMITER", (c) => c.get("user").userId),
    capBody(TICKET_BODY_BYTES),
    async (c) => {
      const user = c.get("user");
      const userId = user.userId.toLowerCase();
      if (!REALTIME_UUID.test(userId)) return c.json({ error: "forbidden" }, 403);
      const grant = ticketTarget(await readBody(c), userId);
      if (!grant) return c.json({ error: "invalid_request" }, 400);
      if (!hubStub(c.env, grant.scope, grant.target)) return c.json({ error: "not_configured" }, 503);
      const now = deps.now();
      const authExpiresAt = user.expiresAt ?? now;
      if (authExpiresAt <= now) return c.json({ error: "unauthorized" }, 401);
      if (!(await hasActiveSession(c.env.OPS_DB, userId, user.sessionId, now))) return c.json({ error: "unauthorized" }, 401);
      if (grant.scope !== "user") {
        const tracker = userHub(c.env, userId);
        if (!tracker) return c.json({ error: "not_configured" }, 503);
        if (grant.scope === "club") {
          const active = await isActiveMember(deps.fetch, c.env, bearer(c.req.header("authorization")) ?? "", userId, grant.target);
          if (active === null) return c.json({ error: "membership_unavailable" }, 503);
          if (!active) return c.json({ error: "forbidden" }, 403);
        }
        await tracker.trackTarget(grant.scope, grant.target, Math.min(authExpiresAt, now + AUTH_EXP_CAP_MS));
        const checkNow = deps.now();
        if (authExpiresAt <= checkNow || checkNow >= now + TICKET_TTL_MS || !(await hasActiveSession(c.env.OPS_DB, userId, user.sessionId, checkNow))) {
          return c.json({ error: "unauthorized" }, 401);
        }
      }
      const { ticket, claims } = await mintTicket(c.env, { userId, sessionId: user.sessionId, authExpiresAt, ...grant }, now);
      c.header("cache-control", "no-store");
      return c.json({
        ticket,
        expiresAt: new Date(claims.exp * 1000).toISOString(),
        authExpiresAt: new Date(claims.authExp).toISOString(),
        url: websocketUrl(c.req.url, grant.scope, grant.target, ticket),
      });
    },
  );

  realtime.post("/internal/broadcast", requireSecret("REALTIME_BROADCAST_SECRET"), capBody(BROADCAST_BODY_BYTES), async (c) => {
    const body = await readBody(c);
    const { scope, target, disconnectUserId } = body;
    if (!isRealtimeScope(scope) || !isRealtimeTarget(scope, target)) return c.json({ error: "invalid_target" }, 400);
    const event = body.event === undefined ? undefined : routedEvent(scope, target, body.event);
    if (event === null) return c.json({ error: "invalid_event" }, 400);
    if (disconnectUserId !== undefined && (scope !== "club" || typeof disconnectUserId !== "string" || !REALTIME_UUID.test(disconnectUserId))) {
      return c.json({ error: "invalid_disconnect" }, 400);
    }
    if (!event && disconnectUserId === undefined) return c.json({ error: "invalid_request" }, 400);
    if (!hubStub(c.env, scope, target)) return c.json({ error: "not_configured" }, 503);
    return c.json(await deliver(c.env, [{ scope, target, event, disconnectUserId: disconnectUserId?.toLowerCase() }]));
  });

  return realtime;
}
