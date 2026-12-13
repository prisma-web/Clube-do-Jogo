import { base64url, fromBase64url, randomToken } from "../crypto";
import type { Env } from "../env";
import { canonicalTarget, isRealtimeScope, isRealtimeTarget, REALTIME_UUID, type RealtimeScope } from "./protocol";

export const TICKET_TTL_SECONDS = 60;
export const TICKET_CLOCK_SKEW_SECONDS = 5;
export const TICKET_TTL_MS = TICKET_TTL_SECONDS * 1000;
export const TICKET_CLOCK_SKEW_MS = TICKET_CLOCK_SKEW_SECONDS * 1000;
export const AUTH_EXP_CAP_MS = 15 * 60_000;
export const TICKET_HKDF_INFO = "clube-do-jogo:realtime-ticket:v1";

const MAX_TICKET_LENGTH = 1024;
const JTI = /^[A-Za-z0-9_-]{22,64}$/;
const SID = /^[A-Za-z0-9_.:-]{1,128}$/;
const encoder = new TextEncoder();

export type TicketClaims = { sub: string; scope: RealtimeScope; target: string; exp: number; jti: string; sid: string; iat: number; authExp: number };

export type TicketGrant = { userId: string; sessionId: string; authExpiresAt: number; scope: RealtimeScope; target: string };

let cache: { source: string; key: Promise<CryptoKey> } | undefined;

async function deriveKey(env: Env): Promise<CryptoKey> {
  if (env.REALTIME_TICKET_SECRET) {
    return crypto.subtle.importKey("raw", encoder.encode(env.REALTIME_TICKET_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  }
  if (!env.JWT_SIGNING_KEY) throw new Error("REALTIME_TICKET_SECRET or JWT_SIGNING_KEY must be set");
  const material = await crypto.subtle.importKey("raw", encoder.encode(env.JWT_SIGNING_KEY), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: encoder.encode(TICKET_HKDF_INFO) },
    material,
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign", "verify"],
  );
}

export function ticketKey(env: Env): Promise<CryptoKey> {
  const source = env.REALTIME_TICKET_SECRET ? `secret:${env.REALTIME_TICKET_SECRET}` : `jwt:${env.JWT_SIGNING_KEY}`;
  if (cache?.source !== source) cache = { source, key: deriveKey(env) };
  return cache.key;
}

export async function mintTicket(
  env: Env,
  grant: TicketGrant,
  nowMs: number,
): Promise<{ ticket: string; claims: TicketClaims }> {
  const claims: TicketClaims = {
    sub: grant.userId.toLowerCase(),
    scope: grant.scope,
    target: canonicalTarget(grant.scope, grant.target),
    exp: Math.floor(nowMs / 1000) + TICKET_TTL_SECONDS,
    jti: randomToken(18),
    sid: grant.sessionId,
    iat: Math.floor(nowMs),
    authExp: Math.floor(Math.min(grant.authExpiresAt, nowMs + AUTH_EXP_CAP_MS)),
  };
  const payload = base64url(encoder.encode(JSON.stringify(claims)));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await ticketKey(env), encoder.encode(payload)));
  return { ticket: `${payload}.${base64url(signature)}`, claims };
}

function parseClaims(bytes: Uint8Array): TicketClaims | null {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { sub, scope, target, exp, jti, sid, iat, authExp } = value as Record<string, unknown>;
  if (typeof sub !== "string" || !REALTIME_UUID.test(sub)) return null;
  if (!isRealtimeScope(scope) || !isRealtimeTarget(scope, target)) return null;
  if (typeof exp !== "number" || !Number.isInteger(exp)) return null;
  if (typeof jti !== "string" || !JTI.test(jti)) return null;
  if (typeof sid !== "string" || !SID.test(sid)) return null;
  if (typeof iat !== "number" || !Number.isInteger(iat)) return null;
  if (typeof authExp !== "number" || !Number.isInteger(authExp) || authExp > iat + AUTH_EXP_CAP_MS) return null;
  if (scope === "user" && canonicalTarget(scope, target) !== sub.toLowerCase()) return null;
  return { sub, scope, target, exp, jti, sid, iat, authExp };
}

export async function verifyTicket(
  env: Env,
  ticket: string,
  nowMs: number,
  expected: { scope: RealtimeScope; target: string },
): Promise<TicketClaims | null> {
  if (!ticket || ticket.length > MAX_TICKET_LENGTH) return null;
  const parts = ticket.split(".");
  if (parts.length !== 2) return null;
  const [payload, signatureText] = parts;
  const signature = fromBase64url(signatureText);
  const body = fromBase64url(payload);
  if (!signature || !body || signature.byteLength !== 32) return null;
  if (!(await crypto.subtle.verify("HMAC", await ticketKey(env), signature, encoder.encode(payload)))) return null;
  const claims = parseClaims(body);
  if (!claims) return null;
  const nowSeconds = Math.floor(nowMs / 1000);
  if (claims.exp <= nowSeconds || claims.exp > nowSeconds + TICKET_TTL_SECONDS + TICKET_CLOCK_SKEW_SECONDS) return null;
  if (claims.iat > nowMs + TICKET_CLOCK_SKEW_MS) return null;
  if (claims.scope !== expected.scope || claims.target !== canonicalTarget(expected.scope, expected.target)) return null;
  return claims;
}
