# cf-api

Cloudflare Worker (`clube-do-jogo-api`) that signs members in with Google and issues the ES256 access tokens the
Neon Data API verifies through `/.well-known/jwks.json`. Nothing calls it yet: the web and the app still sign in
through Supabase.

## Endpoints

| Route | What it does |
| --- | --- |
| `GET /health` | `{ "ok": true }` |
| `GET /.well-known/jwks.json` | Current and previous public signing keys, cached for an hour |
| `GET /v1/auth/google/start` | `platform=web&next=/path`, or `platform=mobile&redirect_uri=<scheme>://auth/callback&code_challenge=<S256>&next=/path` |
| `GET /v1/auth/google/callback` | Web: sets the `__Host-refresh_token` cookie and returns to `WEB_ORIGIN + next`. App: returns to `<scheme>://auth/callback?code=…&next=…` |
| `POST /v1/auth/exchange` | App only. `{ code, code_verifier }` once, within a minute, opens the session and returns `{ access_token, refresh_token, expires_in, user }` |
| `POST /v1/auth/refresh` | Refresh token from the body (app) or the cookie (web). Rotates it; an old token reused after 10 s revokes the session |
| `POST /v1/auth/logout` | `{ scope: "current" \| "others" \| "all" }` with a live refresh token from the body or the cookie, or one rotated in the last 10 s |
| `GET /v1/auth/me` | `Authorization: Bearer <access_token>` → `{ user_id, email, session_id }` |

Access tokens last 15 minutes and carry `sub`, `email`, `sid`, `role: "authenticated"`, `aud` and `iss`. Sessions
last 30 days from their last refresh. Refresh and logout with the cookie answer `403` unless `Origin` is `WEB_ORIGIN`.
D1 keeps only hashes of refresh tokens and exchange codes.

A Google sign-in links to an existing account without a `google_sub` only when that row has
`legacy_link_allowed = 1` and Google vouches for the email: a verified Gmail address, or a Workspace account whose
`hd` claim is the email's domain. Linking clears the flag. Set it only on the accounts migrated from Supabase.

## Local

```sh
npm test --workspace @clube-do-jogo/cf-api
npx wrangler d1 migrations apply OPS_DB --local
npm run dev --workspace @clube-do-jogo/cf-api
```

`wrangler dev` reads `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `JWT_SIGNING_KEY` from `apps/cf-api/.dev.vars`
(git-ignored). `npm run signing-key --workspace @clube-do-jogo/cf-api` prints a fresh private JWK.

## Production

1. In Google Cloud, add `https://clubedojogo-api.prismasoft.net/v1/auth/google/callback` to the OAuth client's
   redirect URIs. The host sits one level below `prismasoft.net` so the free Cloudflare certificate covers it.
2. Set the secrets with `npx wrangler secret put <NAME>`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `JWT_SIGNING_KEY` (the output of `npm run signing-key`).
3. `npx wrangler d1 migrations apply OPS_DB --remote`, then `npm run deploy --workspace @clube-do-jogo/cf-api`.
4. Point the Neon Data API at `https://clubedojogo-api.prismasoft.net/.well-known/jwks.json` with audience
   `authenticated`.

To rotate the signing key, put the old key's public half (its JWK without `d`) in `JWT_PREVIOUS_PUBLIC_KEY`, set a
new `JWT_SIGNING_KEY`, and remove `JWT_PREVIOUS_PUBLIC_KEY` once the last old access token has expired (15 minutes
plus the JWKS cache hour).
