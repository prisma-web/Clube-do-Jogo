# cf-api

Cloudflare Worker (`clube-do-jogo-api`) that signs members in with Google, issues the ES256 access tokens the
Neon Data API verifies through `/.well-known/jwks.json`, and runs the push queue, meeting reminders and scheduled
jobs on D1 `ops`. Nothing calls it yet: the web and the app still sign in and send pushes through Supabase.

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

## Push

Every push route answers JSON. Member routes take `Authorization: Bearer <access_token>` and share `READ_LIMITER`
per member; service routes take `Authorization: Bearer <secret>`, compared in constant time, and answer `503` while
the secret is unset.

| Route | Caller | What it does |
| --- | --- | --- |
| `POST /v1/push/subscribe` | member | `{ endpoint, keys: { p256dh, auth } }`. Accepts only FCM, Mozilla, Windows and Apple push hosts over plain `https` (no IP, port or credentials), a P-256 `p256dh` and a 16-byte `auth`. Another member's endpoint answers `409` unless the browser presents the same keys |
| `DELETE /v1/push/subscribe` | member | `{ endpoint }` disables the caller's subscription |
| `GET /v1/push/subscribe/status?endpoint=` | member | `{ subscribed, count, owned }` |
| `POST /v1/push/native-installations` | member | `{ installationId, expoPushToken, projectId, platform, appVersion? }` → `{ installation, rotated, transferred }`. An Expo token has one active installation: registering it under a new `installationId` disables the member's older one and moves its queued, in-flight and sent deliveries to the new one, so each event still reaches that token once. It moves from another account only when both `installationId` and `expoPushToken` match (the same phone, signed into a new account); the token alone answers `409` |
| `DELETE /v1/push/native-installations` | member | `{ installationId, expoPushToken }` → `{ unlinked }` |
| `POST /v1/push/enqueue` | `PUSH_ENQUEUE_SECRET` | `{ eventKey, userIds, message: { title, body, url, tag }, state?: { key, value } }` → `{ queued, changed }`. One outbox row per active subscription and installation, unique per `(eventKey, channel, target)`. With `state`, queues only when `value` differs from the stored one, and keys the event by the new sequence |
| `POST /v1/push/reminders` | `PUSH_ENQUEUE_SECRET` | `{ meetingId, clubId, userIds, remindAt, title, body, url, kind? }` → `{ scheduled }`. `kind` is `default` when omitted, or a `MeetingReminderKind` from `@clube-do-jogo/domain/meetings` (`rsvp_7d`, `rsvp_3d`, `rsvp_1d`, `maybe_2d`, `going_3h`). Keeps one unsent reminder per member, meeting and kind: a new `remindAt` cancels that kind's earlier unsent reminder and the queued deliveries of its earlier ones, and leaves other kinds and other events about the meeting alone. Repeating a `remindAt` already sent changes nothing |
| `DELETE /v1/push/reminders/:meetingId?clubId=&userId=&kind=` | `PUSH_ENQUEUE_SECRET` | Cancels the meeting's unsent reminders, narrowed by any of the optional filters, and marks their pending and in-flight deliveries `canceled` → `{ canceled, dropped }` |
| `POST /v1/push/worker` | `PUSH_WORKER_SECRET` | Runs one delivery tick, the same as the five-minute cron |

Member routes refuse a body over 16 KiB and service routes, `/worker` included, one over 128 KiB with `413`, before parsing it.

The recipients' push preferences and blocks live in Postgres, so the caller of `enqueue` and `reminders` filters
`userIds` before it calls.

Web Push is RFC 8291 `aes128gcm` with a VAPID ES256 JWT, both on WebCrypto (`src/push/vapid-webcrypto.ts`). Expo
Push sends every Expo delivery of a tick in one request to `https://exp.host/--/api/v2/push/send`. Push tickets are
read; push receipts are not.

### Cron Triggers

| Cron | Job |
| --- | --- |
| `*/5 * * * *` | `runPushTick`: turns up to 50 due reminders into outbox rows, then leases up to 10 due deliveries for 2 minutes and sends them. It reads and writes only D1 `ops` and makes no outbound request when nothing is due, so Postgres stays asleep. 10 Web Push requests plus one Expo request stay under the Free plan's 50 subrequests |
| `17 * * * *` | Purges expired auth rows, sent, failed, dead and canceled deliveries and finished reminders older than 7 days, targets disabled for 30 days and `push_state` untouched for 90 |
| `0 6 * * *` | `POST TRENDING_CRON_URL` with `Bearer TRENDING_CRON_SECRET`; logs and skips while the URL is unset, and refuses a URL that is not `https` on a public host name (trailing dots ignored) |

A delivery that fails with a network error, HTTP 429 or 5xx, or Expo `MessageRateExceeded` is retried after 1 min,
5 min, 30 min and 2 h, then marked `dead`. Web Push `404` or `410`, Expo `DeviceNotRegistered` and an endpoint that
fails the host check disable the subscription or installation and mark the row `dead` at once. Any other `4xx` or
Expo error marks it `failed`.

Delivery is at least once. A tick leases each row for 2 minutes, and a later tick claims a row whose lease ran out,
so a send that outlives its lease can reach the device twice. A tick settles a row, and disables a gone target, only
while it still holds that row's lease, and disables the target only before the lease runs out and only if its
`version` is the one the tick read when it claimed the row. Every registration, re-enable and disable bumps
`version`. A late answer therefore never overwrites the tick that reclaimed the row, never revives a canceled row,
and never disables a target that was re-registered, even in the same millisecond, or whose lease lapsed. The tick's
counts report only rows it settled.

## Local

```sh
npm test --workspace @clube-do-jogo/cf-api
npx wrangler d1 migrations apply OPS_DB --local
npm run dev --workspace @clube-do-jogo/cf-api
```

`wrangler dev` reads `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `JWT_SIGNING_KEY` and the push secrets below from
`apps/cf-api/.dev.vars` (git-ignored). `npx wrangler dev --test-scheduled` exposes `/__scheduled?cron=*/5+*+*+*+*`
to run a cron by hand. `npm run signing-key --workspace @clube-do-jogo/cf-api` prints a fresh private JWK.

## Production

1. In Google Cloud, add `https://clubedojogo-api.prismasoft.net/v1/auth/google/callback` to the OAuth client's
   redirect URIs. The host sits one level below `prismasoft.net` so the free Cloudflare certificate covers it.
2. Set the secrets with `npx wrangler secret put <NAME>`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `JWT_SIGNING_KEY` (the output of `npm run signing-key`), and for push:

   | Secret | Value |
   | --- | --- |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | The Vercel values, copied as they are. Browser subscriptions are bound to that public key. Web Push stays off unless `VAPID_SUBJECT` is a `mailto:` address or an `https:` URL |
   | `EXPO_PROJECT_ID` | The EAS project ID; native registration answers `503` without it |
   | `EXPO_ACCESS_TOKEN` | Only with Expo enhanced push security |
   | `PUSH_ENQUEUE_SECRET`, `PUSH_WORKER_SECRET` | Two separate random secrets (`openssl rand -base64 32`) |
   | `TRENDING_CRON_URL`, `TRENDING_CRON_SECRET` | `https://clubedojogo.prismasoft.net/api/explore/trending` and the Vercel `CRON_SECRET`, set in the same step that disables the GitHub workflow (runbook section 8) |

3. `npx wrangler d1 migrations list OPS_DB --remote` to see what is pending, then
   `npx wrangler d1 migrations apply OPS_DB --remote` and `npm run deploy --workspace @clube-do-jogo/cf-api`.
4. Point the Neon Data API at `https://clubedojogo-api.prismasoft.net/.well-known/jwks.json` with audience
   `authenticated`.

To rotate the signing key, put the old key's public half (its JWK without `d`) in `JWT_PREVIOUS_PUBLIC_KEY`, set a
new `JWT_SIGNING_KEY`, and remove `JWT_PREVIOUS_PUBLIC_KEY` once the last old access token has expired (15 minutes
plus the JWKS cache hour).
