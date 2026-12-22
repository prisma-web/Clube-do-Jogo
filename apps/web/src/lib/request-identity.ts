import type { DataSupabaseClient } from "@clube-do-jogo/data";
import { isWebServiceKeyId } from "@clube-do-jogo/domain/auth";
import { createRemoteJWKSet, customFetch, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import { cfBackend } from "./cf-backend";
import { bearerToken } from "./supabase/bearer";

export interface RequestIdentity {
  userId: string;
  email?: string;
  sessionId: string | null;
  token: string | null;
}

const AUDIENCE = "authenticated";
const MEMBER_ROLE = "authenticated";

const KEYS_MAX_AGE_MS = 60 * 60 * 1000;
const KEYS_RETRY_AFTER_MS = 5_000;
const KEYS_LOG_EVERY_MS = 60_000;

export class WorkerKeysUnavailableError extends Error {
  constructor(cause: unknown) {
    super("The cf-api JWKS cannot be read", { cause });
    this.name = "WorkerKeysUnavailableError";
  }
}

const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);

function workerKeys(apiUrl: string): JWTVerifyGetKey {
  let failure: { error: unknown; at: number } | null = null;
  let loggedAt = -Infinity;
  const published = createRemoteJWKSet(new URL(`${apiUrl}/.well-known/jwks.json`), {
    cacheMaxAge: KEYS_MAX_AGE_MS,
    [customFetch]: async (url, options) => {
      if (failure && Date.now() - failure.at < KEYS_RETRY_AFTER_MS) throw failure.error;
      return fetch(url, options);
    },
  });
  return async (header, token) => {
    if (isWebServiceKeyId(header.kid)) throw new errors.JWKSNoMatchingKey();
    try {
      return await published(header, token);
    } catch (error) {
      if (error instanceof errors.JWKSNoMatchingKey || error instanceof errors.JWKSMultipleMatchingKeys) throw error;
      const now = Date.now();
      if (error !== failure?.error) failure = { error, at: now };
      if (now - loggedAt >= KEYS_LOG_EVERY_MS) {
        loggedAt = now;
        console.error("Could not read the cf-api JWKS, so members get 503:", error);
      }
      throw new WorkerKeysUnavailableError(error);
    }
  };
}

const worker = cfBackend && { issuer: cfBackend.apiUrl, keys: workerKeys(cfBackend.apiUrl) };

async function workerIdentity({ issuer, keys }: NonNullable<typeof worker>, token: string): Promise<RequestIdentity | null> {
  let claims: JWTPayload;
  try {
    ({ payload: claims } = await jwtVerify(token, keys, {
      issuer,
      audience: AUDIENCE,
      algorithms: ["ES256"],
      requiredClaims: ["exp"],
    }));
  } catch (error) {
    if (error instanceof WorkerKeysUnavailableError) throw error;
    return null;
  }
  const userId = text(claims.sub);
  const sessionId = text(claims.sid ?? claims.session_id);
  if (!userId || !sessionId || claims.role !== MEMBER_ROLE) return null;
  if (claims.session_id !== undefined && claims.session_id !== sessionId) return null;
  return { userId, email: text(claims.email), sessionId, token };
}

async function supabaseIdentity(supabase: DataSupabaseClient, token: string | null): Promise<RequestIdentity | null> {
  const { data, error } = await supabase.auth.getClaims(token ?? undefined);
  const userId = text(data?.claims?.sub);
  if (error || !data || !userId) return null;
  return { userId, email: data.claims.email, sessionId: text(data.claims.session_id) ?? null, token };
}

export async function requestIdentity(headers: Headers, supabase: DataSupabaseClient | null): Promise<RequestIdentity | null> {
  const token = bearerToken(headers.get("authorization"));
  if (worker) return token ? workerIdentity(worker, token) : null;
  return supabase ? supabaseIdentity(supabase, token) : null;
}
