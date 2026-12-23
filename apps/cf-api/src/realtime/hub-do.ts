import { DurableObject } from "cloudflare:workers";
import type { Env } from "../env";
import type { EventContent } from "./audience";
import {
  CLOSE_FORBIDDEN,
  CLOSE_SESSION_EXPIRED_REASON,
  CLOSE_SIGNED_OUT,
  isAllowedSocketOrigin,
  isRealtimeTarget,
  sanitizeRealtimeEvent,
  SCOPE_HEADER,
  TARGET_HEADER,
  type RealtimeChangeEvent,
  type RealtimeScope,
  type SocketAttachment,
} from "./protocol";
import { TICKET_CLOCK_SKEW_MS, TICKET_CLOCK_SKEW_SECONDS, TICKET_TTL_MS, verifyTicket, type TicketClaims } from "./ticket";

const MAX_CLIENT_MESSAGE_BYTES = 256;
const JTI_PREFIX = "jti:";
const REVOKED_ALL = "revokedAll";
const REVOKED_USER_PREFIX = "revokedUser:";
const REVOKED_SID_PREFIX = "revokedSid:";
const REVOKED_OTHERS_PREFIX = "revokedOthers:";
const REVOCATION_TTL_MS = TICKET_TTL_MS + TICKET_CLOCK_SKEW_MS;
const MAX_DELETED_IDS = 200;
const RESERVED_CLOSE_CODES: ReadonlySet<number> = new Set([1005, 1006, 1015]);
const encoder = new TextEncoder();

type OthersRevocation = { keepSid: string; at: number };

function closeQuietly(socket: WebSocket, code: number, reason: string): void {
  try {
    socket.close(code, reason);
  } catch {
    return;
  }
}

function userTag(userId: string): string {
  return `user:${userId}`;
}

function attachmentOf(socket: WebSocket): Partial<SocketAttachment> | null {
  try {
    return socket.deserializeAttachment() as Partial<SocketAttachment> | null;
  } catch {
    return null;
  }
}

function expired(attachment: Partial<SocketAttachment> | null, now: number): boolean {
  return typeof attachment?.authExp !== "number" || attachment.authExp <= now;
}

export abstract class RealtimeHubDO extends DurableObject<Env> {
  protected abstract readonly scope: RealtimeScope;
  private readonly deletedIds = new Set<unknown>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return Response.json({ error: "upgrade_required" }, { status: 426 });
    if (!isAllowedSocketOrigin(request.headers.get("origin"), this.env.WEB_ORIGIN, request.url)) return Response.json({ error: "forbidden_origin" }, { status: 403 });
    const target = request.headers.get(TARGET_HEADER);
    if (request.headers.get(SCOPE_HEADER) !== this.scope || !isRealtimeTarget(this.scope, target)) {
      return Response.json({ error: "invalid_target" }, { status: 400 });
    }
    const ticket = new URL(request.url).searchParams.get("ticket") ?? "";
    const now = Date.now();
    const claims = await verifyTicket(this.env, ticket, now, { scope: this.scope, target });
    if (!claims || !this.consume(claims)) return Response.json({ error: "invalid_ticket" }, { status: 401 });
    if (claims.authExp <= now || this.revoked(claims)) return Response.json({ error: "revoked_ticket" }, { status: 403 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [userTag(claims.sub)]);
    const attachment: SocketAttachment = {
      userId: claims.sub,
      sid: claims.sid,
      scope: this.scope,
      target: claims.target,
      connectedAt: now,
      authExp: claims.authExp,
    };
    server.serializeAttachment(attachment);
    server.send(JSON.stringify({ type: "connected", scope: this.scope, target: claims.target }));
    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(event: RealtimeChangeEvent, content?: EventContent): number {
    const clean = sanitizeRealtimeEvent(event);
    if (!clean) return 0;
    if (clean.eventType === "DELETE") this.rememberDeleted(clean.old.id);
    const change = { type: "change", id: crypto.randomUUID(), event: clean };
    const frame = JSON.stringify(change);
    const fullFrame = content && !this.deletedIds.has(content.message.id) && JSON.stringify({ ...change, message: content.message });
    const readers = new Set(content?.readers);
    const now = Date.now();
    let delivered = 0;
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = attachmentOf(socket);
      if (expired(attachment, now)) {
        closeQuietly(socket, CLOSE_SIGNED_OUT, CLOSE_SESSION_EXPIRED_REASON);
        continue;
      }
      try {
        socket.send(fullFrame && attachment?.userId && readers.has(attachment.userId) ? fullFrame : frame);
        delivered += 1;
      } catch {
        closeQuietly(socket, 1011, "send_failed");
      }
    }
    return delivered;
  }

  disconnectUser(userId: string, code = CLOSE_FORBIDDEN, reason = "membership_revoked"): number {
    const user = userId.toLowerCase();
    this.stamp(`${REVOKED_USER_PREFIX}${user}`, Date.now());
    return this.closeWhere((attachment) => attachment?.userId === user, code, reason, this.ctx.getWebSockets(userTag(user)));
  }

  disconnectSession(sid: string, code = CLOSE_SIGNED_OUT, reason = "signed_out"): number {
    this.stamp(`${REVOKED_SID_PREFIX}${sid}`, Date.now());
    return this.closeWhere((attachment) => attachment?.sid === sid, code, reason);
  }

  disconnectOtherSessions(userId: string, keepSid: string, code = CLOSE_SIGNED_OUT, reason = "signed_out"): number {
    const user = userId.toLowerCase();
    this.prune(Date.now());
    this.ctx.storage.kv.put<OthersRevocation>(`${REVOKED_OTHERS_PREFIX}${user}`, { keepSid, at: Date.now() });
    return this.closeWhere((attachment) => attachment?.userId === user && attachment.sid !== keepSid, code, reason, this.ctx.getWebSockets(userTag(user)));
  }

  disconnectAll(code = CLOSE_SIGNED_OUT, reason = "signed_out"): number {
    this.stamp(REVOKED_ALL, Date.now());
    const sockets = this.ctx.getWebSockets();
    for (const socket of sockets) closeQuietly(socket, code, reason);
    return sockets.length;
  }

  webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    const size = typeof message === "string" ? encoder.encode(message).byteLength : message.byteLength;
    if (size > MAX_CLIENT_MESSAGE_BYTES) {
      closeQuietly(socket, 1009, "message_too_big");
      return;
    }
    if (expired(attachmentOf(socket), Date.now())) closeQuietly(socket, CLOSE_SIGNED_OUT, CLOSE_SESSION_EXPIRED_REASON);
  }

  webSocketClose(socket: WebSocket, code: number, reason: string): void {
    closeQuietly(socket, RESERVED_CLOSE_CODES.has(code) ? 1000 : code, reason);
  }

  webSocketError(socket: WebSocket): void {
    closeQuietly(socket, 1011, "socket_error");
  }

  private rememberDeleted(id: unknown): void {
    this.deletedIds.add(id);
    const [oldest] = this.deletedIds;
    if (this.deletedIds.size > MAX_DELETED_IDS) this.deletedIds.delete(oldest);
  }

  protected userRevokedAt(user: string): number | undefined {
    return this.ctx.storage.kv.get<number>(`${REVOKED_USER_PREFIX}${user}`);
  }

  private closeWhere(
    matches: (attachment: Partial<SocketAttachment> | null) => boolean,
    code: number,
    reason: string,
    sockets: WebSocket[] = this.ctx.getWebSockets(),
  ): number {
    let closed = 0;
    for (const socket of sockets) {
      if (!matches(attachmentOf(socket))) continue;
      closeQuietly(socket, code, reason);
      closed += 1;
    }
    return closed;
  }

  private stamp(key: string, at: number): void {
    this.prune(at);
    this.ctx.storage.kv.put(key, at);
  }

  private prune(now: number): void {
    const kv = this.ctx.storage.kv;
    const stale = now - REVOCATION_TTL_MS;
    const at = kv.get<number>(REVOKED_ALL);
    if (at !== undefined && at < stale) kv.delete(REVOKED_ALL);
    for (const prefix of [REVOKED_USER_PREFIX, REVOKED_SID_PREFIX]) {
      for (const [key, value] of kv.list<number>({ prefix })) if (value < stale) kv.delete(key);
    }
    for (const [key, value] of kv.list<OthersRevocation>({ prefix: REVOKED_OTHERS_PREFIX })) if (value.at < stale) kv.delete(key);
  }

  private revoked(claims: TicketClaims): boolean {
    const kv = this.ctx.storage.kv;
    this.prune(Date.now());
    const before = (at: number | undefined) => at !== undefined && claims.iat <= at;
    if (before(kv.get<number>(REVOKED_ALL))) return true;
    if (before(this.userRevokedAt(claims.sub))) return true;
    if (before(kv.get<number>(`${REVOKED_SID_PREFIX}${claims.sid}`))) return true;
    const others = kv.get<OthersRevocation>(`${REVOKED_OTHERS_PREFIX}${claims.sub}`);
    return Boolean(others && claims.sid !== others.keepSid && claims.iat <= others.at);
  }

  private consume(claims: TicketClaims): boolean {
    const kv = this.ctx.storage.kv;
    const nowSeconds = Math.floor(Date.now() / 1000);
    for (const [key, expiresAt] of kv.list<number>({ prefix: JTI_PREFIX })) {
      if (expiresAt + TICKET_CLOCK_SKEW_SECONDS < nowSeconds) kv.delete(key);
    }
    const key = `${JTI_PREFIX}${claims.jti}`;
    if (kv.get(key) !== undefined) return false;
    kv.put(key, claims.exp);
    return true;
  }
}
