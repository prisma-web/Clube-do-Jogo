import { Hono, type Handler } from "hono";
import { hasActiveSession } from "../auth/store";
import type { AppEnv, Env } from "../env";
import { capBody, readBody } from "../middleware/body";
import { edgeLimit } from "../middleware/rate-limit";
import { bearer, requireSecret, requireUser } from "../middleware/require-user";
import type { Fetcher } from "../push/message";
import { deliver, hubStub, userHub } from "../realtime/deliver";
import { eq, Postgrest } from "../realtime/postgrest";
import {
  canonicalTarget,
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

export type MembershipCheck = (token: string, userId: string, clubId: string, env: Env) => Promise<boolean | null>;

export type RealtimeDeps = { fetch: Fetcher; now: () => number; verifyClubMembership?: MembershipCheck };

const TICKET_BODY_BYTES = 1024;
const BROADCAST_BODY_BYTES = 64 * 1024;

export function postgrestMembership(fetcher: Fetcher): MembershipCheck {
  return async (token, userId, clubId, env) => {
    const database = Postgrest.for(fetcher, env, token);
    if (!database) return null;
    const query = new URLSearchParams({ club_id: eq(clubId), user_id: eq(userId), status: "eq.active", select: "club_id" });
    const result = await database.call("GET", "club_memberships", { query }).catch(() => null);
    if (!result?.ok) return null;
    return Array.isArray(result.body) && result.body.length > 0;
  };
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
    const origin = c.req.header("origin");
    if (origin !== undefined && origin !== c.env.WEB_ORIGIN) return c.json({ error: "forbidden_origin" }, 403);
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
  const membership = deps.verifyClubMembership ?? postgrestMembership(deps.fetch);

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
          const active = await membership(bearer(c.req.header("authorization")) ?? "", userId, grant.target, c.env);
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
