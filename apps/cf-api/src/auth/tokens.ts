import { isWebServiceKeyId, WEB_SERVICE_KEY_ID_PREFIX } from "@clube-do-jogo/domain/auth";
import { createLocalJWKSet, importJWK, jwtVerify, SignJWT, type JWK, type JWTPayload } from "jose";
import type { Env } from "../env";
import type { SessionUser } from "./store";

export const ACCESS_TOKEN_TTL_SECONDS = 900;
const SERVICE_TOKEN_TTL_SECONDS = 300;
const SERVICE_TOKEN_RENEWAL_SECONDS = 60;

type PublicJwk = { kty: "EC"; crv: "P-256"; x: string; y: string; kid: string; alg: "ES256"; use: "sig" };

type SigningKeys = {
  kid: string;
  privateKey: CryptoKey;
  jwks: { keys: PublicJwk[] };
  verifyKey: ReturnType<typeof createLocalJWKSet>;
};

function publicJwk(raw: unknown, name: string): PublicJwk {
  const jwk = raw as Partial<JWK>;
  if (jwk?.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y || !jwk.kid) {
    throw new Error(`${name} must be a P-256 EC JWK with a kid`);
  }
  return { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, kid: jwk.kid, alg: "ES256", use: "sig" };
}

async function webServiceKey(raw: string | undefined): Promise<PublicJwk | undefined> {
  if (!raw) return undefined;
  try {
    const key = publicJwk(JSON.parse(raw), "JWT_WEB_SERVICE_PUBLIC_KEY");
    await importJWK(key, "ES256");
    if (isWebServiceKeyId(key.kid)) return key;
  } catch {}
  console.error(`JWT_WEB_SERVICE_PUBLIC_KEY is left out of the JWKS: it must be a public P-256 JWK with a kid starting with ${WEB_SERVICE_KEY_ID_PREFIX}`);
  return undefined;
}

type KeySource = Pick<Env, "JWT_SIGNING_KEY" | "JWT_PREVIOUS_PUBLIC_KEY" | "JWT_WEB_SERVICE_PUBLIC_KEY">;

async function loadKeys({ JWT_SIGNING_KEY, JWT_PREVIOUS_PUBLIC_KEY, JWT_WEB_SERVICE_PUBLIC_KEY }: KeySource): Promise<SigningKeys> {
  const privateJwk = JSON.parse(JWT_SIGNING_KEY) as JWK;
  const current = publicJwk(privateJwk, "JWT_SIGNING_KEY");
  if (!privateJwk.d) throw new Error("JWT_SIGNING_KEY must be a private JWK");
  const memberKeys = JWT_PREVIOUS_PUBLIC_KEY ? [current, publicJwk(JSON.parse(JWT_PREVIOUS_PUBLIC_KEY), "JWT_PREVIOUS_PUBLIC_KEY")] : [current];
  if (memberKeys.some((key) => isWebServiceKeyId(key.kid))) throw new Error(`Member signing keys must not have a kid starting with ${WEB_SERVICE_KEY_ID_PREFIX}`);
  const webKey = await webServiceKey(JWT_WEB_SERVICE_PUBLIC_KEY);
  const privateKey = (await importJWK(privateJwk, "ES256")) as CryptoKey;
  return {
    kid: current.kid,
    privateKey,
    jwks: { keys: webKey ? [...memberKeys, webKey] : memberKeys },
    verifyKey: createLocalJWKSet({ keys: memberKeys }),
  };
}

let cache: { source: string; keys: Promise<SigningKeys> } | undefined;

export function signingKeys(env: KeySource): Promise<SigningKeys> {
  const source = JSON.stringify([env.JWT_SIGNING_KEY, env.JWT_PREVIOUS_PUBLIC_KEY, env.JWT_WEB_SERVICE_PUBLIC_KEY]);
  if (cache?.source !== source) cache = { source, keys: loadKeys(env) };
  return cache.keys;
}

type Audience = Pick<Env, "JWT_ISSUER" | "JWT_AUDIENCE">;

function signWith(kid: string, privateKey: CryptoKey, { JWT_ISSUER, JWT_AUDIENCE }: Audience, claims: JWTPayload, issuedAt: number, expiresAt: number) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "ES256", typ: "JWT", kid })
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(privateKey);
}

async function sign(env: Env, claims: JWTPayload, issuedAt: number, expiresAt: number): Promise<string> {
  const { kid, privateKey } = await signingKeys(env);
  return signWith(kid, privateKey, env, claims, issuedAt, expiresAt);
}

export async function issueWebServiceToken(webServiceKey: string, audience: Audience, nowSeconds: number, expiresAtSeconds: number): Promise<string> {
  const privateJwk = JSON.parse(webServiceKey) as JWK;
  const { kid } = publicJwk(privateJwk, "the web service key");
  if (!privateJwk.d || !isWebServiceKeyId(kid)) throw new Error(`The web service key must be a private JWK with a kid starting with ${WEB_SERVICE_KEY_ID_PREFIX}`);
  const privateKey = (await importJWK(privateJwk, "ES256")) as CryptoKey;
  return signWith(kid, privateKey, audience, { role: "service_role" }, nowSeconds, expiresAtSeconds);
}

export function issueAccessToken(env: Env, claims: SessionUser, nowSeconds: number): Promise<string> {
  return sign(
    env,
    { role: "authenticated", sub: claims.userId, email: claims.email, sid: claims.sessionId, session_id: claims.sessionId },
    nowSeconds,
    nowSeconds + ACCESS_TOKEN_TTL_SECONDS,
  );
}

export function issueServiceToken(env: Env, nowSeconds: number, expiresAtSeconds: number): Promise<string> {
  return sign(env, { role: "service_role" }, nowSeconds, expiresAtSeconds);
}

let serviceToken: { keys: SigningKeys; token: string; renewAt: number } | undefined;

export async function currentServiceToken(env: Env, nowSeconds: number): Promise<string> {
  const keys = await signingKeys(env);
  if (serviceToken?.keys === keys && nowSeconds < serviceToken.renewAt) return serviceToken.token;
  const expiresAt = nowSeconds + SERVICE_TOKEN_TTL_SECONDS;
  const token = await issueServiceToken(env, nowSeconds, expiresAt);
  serviceToken = { keys, token, renewAt: expiresAt - SERVICE_TOKEN_RENEWAL_SECONDS };
  return token;
}

export async function verifyAccessToken(env: Env, token: string, now: number): Promise<SessionUser | null> {
  const { verifyKey } = await signingKeys(env);
  try {
    const { payload } = await jwtVerify(token, verifyKey, {
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      algorithms: ["ES256"],
      currentDate: new Date(now),
    });
    const sessionId = payload.sid ?? payload.session_id;
    if (typeof payload.sub !== "string" || typeof payload.email !== "string" || typeof sessionId !== "string") return null;
    if (payload.sid !== undefined && payload.session_id !== undefined && payload.sid !== payload.session_id) return null;
    return { userId: payload.sub, email: payload.email, sessionId, expiresAt: typeof payload.exp === "number" ? payload.exp * 1000 : undefined };
  } catch {
    return null;
  }
}
