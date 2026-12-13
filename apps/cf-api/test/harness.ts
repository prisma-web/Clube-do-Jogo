import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { createApp } from "../src/app";
import type { Env } from "../src/env";

type Statement = { sql: string; params: SQLInputValue[] };

export function createD1(): { d1: D1Database; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(readFileSync(new URL("../migrations/ops/0001_init.sql", import.meta.url), "utf8"));
  const execute = ({ sql, params }: Statement) => ({ results: sqlite.prepare(sql).all(...params), success: true, meta: {} });
  const statement = (sql: string, params: SQLInputValue[] = []) => ({
    sql,
    params,
    bind: (...values: SQLInputValue[]) => statement(sql, values),
    first: async () => execute({ sql, params }).results[0] ?? null,
    all: async () => execute({ sql, params }),
    run: async () => execute({ sql, params }),
  });
  const d1 = {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: Statement[]) => {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map(execute);
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { d1: d1 as unknown as D1Database, sqlite };
}

export const WEB_ORIGIN = "https://web.test";
export const GOOGLE_CLIENT_ID = "google-client-id";
export const MOBILE_CALLBACK = "clubedojogo-next://auth/callback";

export type GoogleUser = { sub: string; email: string; email_verified?: boolean; name?: string; picture?: string; hd?: string };

const googleKey = await generateKeyPair("RS256");
const strangerKey = await generateKeyPair("RS256");
const googleJwk = { ...(await exportJWK(googleKey.publicKey)), kid: "google-1", alg: "RS256" };

async function signingJwk(kid: string) {
  const { privateKey } = await generateKeyPair("ES256", { extractable: true });
  return { ...(await exportJWK(privateKey)), kid, alg: "ES256" };
}

export const currentSigningKey = await signingJwk("current");
const previousSigningKey = await signingJwk("previous");
const previousPublicKey = { ...previousSigningKey, d: undefined };

export type IdTokenOptions = { audience?: string | string[]; signedBy?: "google" | "stranger"; expires?: boolean };

export function idToken(user: GoogleUser, options: IdTokenOptions = {}) {
  const key = options.signedBy === "stranger" ? strangerKey.privateKey : googleKey.privateKey;
  const token = new SignJWT({ email: user.email, email_verified: user.email_verified ?? true, name: user.name, picture: user.picture, hd: user.hd })
    .setProtectedHeader({ alg: "RS256", kid: "google-1" })
    .setSubject(user.sub)
    .setIssuer("https://accounts.google.com")
    .setAudience(options.audience ?? GOOGLE_CLIENT_ID)
    .setIssuedAt();
  return (options.expires === false ? token : token.setExpirationTime("5m")).sign(key);
}

export function createHarness(startAt = "2026-12-13T12:00:00Z") {
  const { d1, sqlite } = createD1();
  let clock = Date.parse(startAt);
  const limiterKeys: Record<"READ_LIMITER" | "ANON_LIMITER", string[]> = { READ_LIMITER: [], ANON_LIMITER: [] };
  const blocked = new Set<string>();
  const limiter = (name: "READ_LIMITER" | "ANON_LIMITER") => ({
    limit: async ({ key }: { key: string }) => {
      limiterKeys[name].push(key);
      return { success: !blocked.has(name) };
    },
  });
  const google = {
    nextIdToken: (): Promise<string> => Promise.reject(new Error("no Google user queued")),
    tokenRequests: [] as URLSearchParams[],
  };
  const env = {
    OPS_DB: d1,
    READ_LIMITER: limiter("READ_LIMITER"),
    ANON_LIMITER: limiter("ANON_LIMITER"),
    JWT_ISSUER: "https://api.test",
    JWT_AUDIENCE: "authenticated",
    WEB_ORIGIN,
    MOBILE_SCHEMES: "clubedojogo, clubedojogo-next",
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: "google-secret",
    JWT_SIGNING_KEY: JSON.stringify(currentSigningKey),
    JWT_PREVIOUS_PUBLIC_KEY: JSON.stringify(previousPublicKey),
  } as unknown as Env;
  const app = createApp({
    now: () => clock,
    google: {
      keys: createLocalJWKSet({ keys: [googleJwk] }),
      fetch: async (_input, init) => {
        google.tokenRequests.push(new URLSearchParams(String(init?.body)));
        return Response.json({ id_token: await google.nextIdToken(), access_token: "unused" });
      },
    },
  });

  const request = (path: string, init?: RequestInit) => app.request(`https://api.test${path}`, init, env);
  const post = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
    request(path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  async function start(query: Record<string, string>) {
    const response = await request(`/v1/auth/google/start?${new URLSearchParams(query)}`);
    const location = new URL(response.headers.get("location") ?? "https://invalid.test");
    const stateCookie = /__Host-oauth_state=[^;]+/.exec(response.headers.get("set-cookie") ?? "")?.[0] ?? "";
    return { response, location, state: location.searchParams.get("state") ?? "", stateCookie };
  }

  const callback = (start: { state: string; stateCookie: string }, query: string) =>
    request(`/v1/auth/google/callback?state=${start.state}&${query}`, { headers: { cookie: start.stateCookie } });

  async function signIn(user: GoogleUser, query: Record<string, string>) {
    const started = await start(query);
    google.nextIdToken = () => idToken(user);
    return callback(started, "code=google-code");
  }

  async function signInWeb(user: GoogleUser, next = "/inicio") {
    const response = await signIn(user, { platform: "web", next });
    const cookie = response.headers.get("set-cookie") ?? "";
    return { response, cookie, refreshToken: /__Host-refresh_token=([^;]+)/.exec(cookie)?.[1] ?? "" };
  }

  return {
    env,
    sqlite,
    google,
    limiterKeys,
    blocked,
    request,
    post,
    start,
    callback,
    signIn,
    signInWeb,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}
