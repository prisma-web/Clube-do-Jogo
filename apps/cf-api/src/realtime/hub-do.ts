import { DurableObject } from "cloudflare:workers";
import type { Env } from "../env";
import {
  CLOSE_FORBIDDEN,
  CLOSE_SIGNED_OUT,
  isRealtimeTarget,
  SCOPE_HEADER,
  TARGET_HEADER,
  type RealtimeChangeEvent,
  type RealtimeScope,
  type SocketAttachment,
} from "./protocol";
import { TICKET_CLOCK_SKEW_SECONDS, verifyTicket, type TicketClaims } from "./ticket";

const MAX_CLIENT_MESSAGE_BYTES = 256;
const JTI_PREFIX = "jti:";
const RESERVED_CLOSE_CODES: ReadonlySet<number> = new Set([1005, 1006, 1015]);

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

export abstract class RealtimeHubDO extends DurableObject<Env> {
  protected abstract readonly scope: RealtimeScope;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return Response.json({ error: "upgrade_required" }, { status: 426 });
    const origin = request.headers.get("origin");
    if (origin !== null && origin !== this.env.WEB_ORIGIN) return Response.json({ error: "forbidden_origin" }, { status: 403 });
    const target = request.headers.get(TARGET_HEADER);
    if (request.headers.get(SCOPE_HEADER) !== this.scope || !isRealtimeTarget(this.scope, target)) {
      return Response.json({ error: "invalid_target" }, { status: 400 });
    }
    const ticket = new URL(request.url).searchParams.get("ticket") ?? "";
    const claims = await verifyTicket(this.env, ticket, Date.now(), { scope: this.scope, target });
    if (!claims || !this.consume(claims)) return Response.json({ error: "invalid_ticket" }, { status: 401 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [userTag(claims.sub)]);
    const attachment: SocketAttachment = { userId: claims.sub, scope: this.scope, target: claims.target, connectedAt: Date.now() };
    server.serializeAttachment(attachment);
    server.send(JSON.stringify({ type: "connected", scope: this.scope, target: claims.target }));
    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(event: RealtimeChangeEvent): number {
    const frame = JSON.stringify({ type: "change", event });
    let delivered = 0;
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(frame);
        delivered += 1;
      } catch {
        closeQuietly(socket, 1011, "send_failed");
      }
    }
    return delivered;
  }

  disconnectUser(userId: string, code = CLOSE_FORBIDDEN, reason = "membership_revoked"): number {
    let closed = 0;
    for (const socket of this.ctx.getWebSockets(userTag(userId.toLowerCase()))) {
      const attachment = socket.deserializeAttachment() as SocketAttachment | null;
      if (attachment?.userId !== userId.toLowerCase()) continue;
      closeQuietly(socket, code, reason);
      closed += 1;
    }
    return closed;
  }

  disconnectAll(code = CLOSE_SIGNED_OUT, reason = "signed_out"): number {
    const sockets = this.ctx.getWebSockets();
    for (const socket of sockets) closeQuietly(socket, code, reason);
    return sockets.length;
  }

  webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    const size = typeof message === "string" ? message.length : message.byteLength;
    if (size > MAX_CLIENT_MESSAGE_BYTES) closeQuietly(socket, 1009, "message_too_big");
  }

  webSocketClose(socket: WebSocket, code: number, reason: string): void {
    closeQuietly(socket, RESERVED_CLOSE_CODES.has(code) ? 1000 : code, reason);
  }

  webSocketError(socket: WebSocket): void {
    closeQuietly(socket, 1011, "socket_error");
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
