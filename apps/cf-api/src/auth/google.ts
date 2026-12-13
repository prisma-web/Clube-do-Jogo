import { jwtVerify, type JWTVerifyGetKey } from "jose";

export const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export type GoogleDeps = { keys: JWTVerifyGetKey; fetch: typeof fetch };

export type GoogleProfile = { sub: string; email: string; hostedDomain: string | null; name: string | null; picture: string | null };

export function authorizationUrl(params: { clientId: string; redirectUri: string; state: string; codeChallenge: string }): string {
  const url = new URL(GOOGLE_AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    prompt: "select_account",
    state: params.state,
    code_challenge: params.codeChallenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

export async function exchangeCode(
  google: GoogleDeps,
  params: { clientId: string; clientSecret: string; redirectUri: string; code: string; codeVerifier: string },
): Promise<GoogleProfile> {
  const response = await google.fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: params.code,
      code_verifier: params.codeVerifier,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      redirect_uri: params.redirectUri,
    }),
  });
  if (!response.ok) throw new Error(`Google token exchange failed with ${response.status}`);
  const body = (await response.json()) as { id_token?: unknown };
  if (typeof body.id_token !== "string") throw new Error("Google token response has no id_token");
  const { payload } = await jwtVerify(body.id_token, google.keys, {
    issuer: GOOGLE_ISSUERS,
    audience: params.clientId,
    algorithms: ["RS256"],
  });
  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim() : "";
  if (typeof payload.exp !== "number" || payload.aud !== params.clientId || !sub || !email || payload.email_verified !== true) {
    throw new Error("Google id_token lacks a single audience, an expiry, a subject or a verified email");
  }
  return {
    sub,
    email,
    hostedDomain: typeof payload.hd === "string" ? payload.hd.toLowerCase() : null,
    name: typeof payload.name === "string" ? payload.name : null,
    picture: typeof payload.picture === "string" ? payload.picture : null,
  };
}
