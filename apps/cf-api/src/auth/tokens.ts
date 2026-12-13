import { createLocalJWKSet, importJWK, jwtVerify, SignJWT, type JWK } from "jose";
import type { Env } from "../env";
import type { SessionUser } from "./store";

export const ACCESS_TOKEN_TTL_SECONDS = 900;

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

async function loadKeys(signingKey: string, previousPublicKey: string | undefined): Promise<SigningKeys> {
  const privateJwk = JSON.parse(signingKey) as JWK;
  const current = publicJwk(privateJwk, "JWT_SIGNING_KEY");
  if (!privateJwk.d) throw new Error("JWT_SIGNING_KEY must be a private JWK");
  const keys = previousPublicKey ? [current, publicJwk(JSON.parse(previousPublicKey), "JWT_PREVIOUS_PUBLIC_KEY")] : [current];
  const privateKey = (await importJWK(privateJwk, "ES256")) as CryptoKey;
  return { kid: current.kid, privateKey, jwks: { keys }, verifyKey: createLocalJWKSet({ keys }) };
}

let cache: { source: string; keys: Promise<SigningKeys> } | undefined;

export function signingKeys(env: Env): Promise<SigningKeys> {
  const source = `${env.JWT_SIGNING_KEY}\n${env.JWT_PREVIOUS_PUBLIC_KEY ?? ""}`;
  if (cache?.source !== source) cache = { source, keys: loadKeys(env.JWT_SIGNING_KEY, env.JWT_PREVIOUS_PUBLIC_KEY) };
  return cache.keys;
}

export async function issueAccessToken(env: Env, claims: SessionUser, nowSeconds: number): Promise<string> {
  const { kid, privateKey } = await signingKeys(env);
  return new SignJWT({ role: "authenticated", email: claims.email, sid: claims.sessionId, session_id: claims.sessionId })
    .setProtectedHeader({ alg: "ES256", typ: "JWT", kid })
    .setSubject(claims.userId)
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + ACCESS_TOKEN_TTL_SECONDS)
    .sign(privateKey);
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
