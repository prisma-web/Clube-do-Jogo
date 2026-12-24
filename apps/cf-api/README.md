# cf-api

Cloudflare Worker (`clube-do-jogo-api`) that signs members in with Google, issues the ES256 access tokens the
Neon Data API verifies through `/.well-known/jwks.json`, and runs the push queue, meeting reminders and scheduled
jobs on D1 `ops`. The web and the app use it only in Cloudflare mode (`NEXT_PUBLIC_CF_API_URL` and
`EXPO_PUBLIC_CF_API_URL` set). Until that cut they sign in and send pushes through Supabase and Vercel.

## Endpoints

| Route | What it does |
| --- | --- |
| `GET /health` | `{ "ok": true }` |
| `GET /.well-known/jwks.json` | Current and previous public signing keys, cached for an hour |
| `GET /v1/auth/google/start` | `platform=web&next=/path`, or `platform=mobile&redirect_uri=<scheme>://auth/callback&code_challenge=<S256>&next=/path` |
| `GET /v1/auth/google/callback` | Web: sets the `__Host-refresh_token` cookie and returns to `WEB_ORIGIN + next`. App: returns to `<scheme>://auth/callback?code=…&next=…` |
| `POST /v1/auth/exchange` | App only. `{ code, code_verifier }` once, within a minute, opens the session and returns `{ access_token, refresh_token, expires_in, user }` |
| `GET /v1/auth/methods` | `{ "methods": ["google", "email_code"] }`; `email_code` is there only while the [email code](#email-code-sign-in) is configured, and the clients hide the option without it |
| `POST /v1/auth/email/start` | `{ email }` → always `202 { "ok": true }`; emails an eight-digit code when the address has an account |
| `POST /v1/auth/email/verify` | `{ email, code, platform: "web" \| "mobile" }`. Web: sets the `__Host-refresh_token` cookie and returns `{ access_token, expires_in, user }`. App: the same body as `/exchange` |
| `POST /v1/auth/refresh` | Refresh token from the body (app) or the cookie (web). Rotates it; the web reply carries `rotated: true` when it set a new cookie. An old token gets only an access token for 10 s and then revokes the session, unless the request repeats the `renewal_code` that replaced it: then a lost reply is recovered, as described below |
| `POST /v1/auth/logout` | `{ scope: "current" \| "others" \| "all" }` with a live refresh token from the body or the cookie, one replaced less than 10 s ago, or an old one with the `renewal_code` that replaced it, until 60 s after the next token was used |
| `GET /v1/auth/me` | `Authorization: Bearer <access_token>` → `{ user_id, email, session_id }` |
| `POST /v1/auth/delete-account` | `Authorization: Bearer <access_token>` of a live session. Runs `delete_user_account_data` with the service role, then removes the account from D1 and closes its sockets → `{ user_id, outcome, kept_for? }` |

Access tokens last 15 minutes and carry `sub`, `email`, `sid`, `role: "authenticated"`, `aud` and `iss`. Sessions
last 30 days from their last refresh. Refresh and logout with the cookie answer `403` unless `Origin` is `WEB_ORIGIN`.
D1 keeps only hashes of refresh tokens and exchange codes.

A client creates a random `renewal_code` when it is about to renew, saves it on the device and repeats it until the new
token arrives. The next refresh token is an HMAC of the current one and that code, under a key derived from
`JWT_SIGNING_KEY`, plus the hash of the code. So the Worker can:

- return the same next token, without storing it, to a client that lost the reply, however late, while that next token is
  unused. One request per minute gets it; the others get only an access token.
- answer with only an access token, for 60 s, a request that was on its way while another tab moved on: one that repeats
  the code that replaced its token, or the code that made it.

Any other use of a replaced token revokes the session after 10 s. That includes a stolen copy, which has another code,
whoever renewed first. The code is erased when the new token arrives (on the web, only if it took less
than 30 s; otherwise the next renewal erases it), so a copy taken between renewals does not hold it; a
copy of the token and the code taken while a reply is lost renews like the member until the next renewal. Clients that
send no code (the app up to v4.6.0, a tab opened before the change) keep the 10 s and do not recover a lost reply.

The app until its first read or sign-in, and the web always, do not renew while the read of the saved code hangs: they report an
error and ask again. A browser that refuses the read counts as having no code, so that blocked storage does not keep a
member out. If the device refuses to save the code, it lives in the memory of each tab, so a lost reply still ends the
session when the page closes or another tab renews first.

While the app cannot save a new token, it renews with the token and the code that are on the device. The Worker answers
that pair as a lost reply, so the session is still there when the app reopens.

Signing out leaves the device first, then waits up to 5 s for the Worker. Without a confirmation the member reads that
the server did not end the session. On the web the cookie would open the account again, so the browser remembers in
`localStorage` the id of the session opened last in any tab (`clube-do-jogo:cf-session`) and the id of the one to end
(`clube-do-jogo:cf-sign-out-pending`). Either is empty when it is not known, as when the replies of two sessions crossed
and the cookie may belong to either; a sign-out then ends whichever comes back. The next renewal in any tab finishes the
logout when it gets that session back, and keeps the account open when the cookie already belongs to a newer sign-in.
The next sign-in tries to finish it first. The saved renewal code stays until then, because the logout may need it. A
browser lock keeps logouts and sign-ins of different tabs apart: a late logout reply cannot clear a new cookie, and a
logout that waited while another tab signed in leaves the new session alone and reports the old one as not ended. A
browser that refuses to save the id tells the member that the sign-out failed.

Rotating `JWT_SIGNING_KEY` ends that recovery for replies lost just before it, and nothing else.

A callback whose `state` is missing, unknown, expired or already used, or whose web state cookie does not match, signs
nobody in and redirects with `?error=invalid_state`. The `state` of an app sign-in starts with the app's scheme
(`<scheme>.<random>`), so the Worker returns to `<scheme>://auth/callback` even after the stored row is gone. The scheme
must be in `MOBILE_SCHEMES`; every other `state` goes to `${WEB_ORIGIN}/auth/auth-code-error`.

A Google sign-in links to an existing account without a `google_sub` only when that row has
`legacy_link_allowed = 1` and Google vouches for the email: a verified Gmail address, or a Workspace account whose
`hd` claim is the email's domain. Linking clears the flag. Set it only on the accounts migrated from Supabase.

### Email code sign-in

A second way in for accounts that already exist in `auth_identities`, matched by `email_norm`. It never creates an
account and leaves `google_sub` and `legacy_link_allowed` alone, so a migrated member whose address is Gmail or
Workspace can still link Google later, under the rule above. Any other address, such as a Hotmail one, cannot: a Google
account with that email fails as `identity_conflict`, and the code stays the member's only way in. All three routes
share `ANON_LIMITER` per client address. Without both `RESEND_API_KEY` and `EMAIL_FROM` the two `POST` routes answer
`503 not_configured`.

- The code is eight digits from `crypto.getRandomValues`, without modulo bias. D1 keeps only `HMAC-SHA256(email, code)`,
  under an HKDF key derived from `JWT_SIGNING_KEY` with info `clube-do-jogo:email-code:v1`: a plain hash of eight
  digits falls to a hundred million guesses. Rotating the signing key only voids the codes of the last 10 minutes.
- A code lasts 10 minutes and works once. A new one replaces it, and five wrong tries burn it. The check and the count
  run in one D1 batch, so a burst of requests cannot buy extra tries or a second session.
- `RATE_LIMIT_DO` allows one code per minute and five per hour per email, and 20 per hour per client address. Over the
  limit the answer is `429` with `retry-after`, whether or not the address has an account. Each object deletes its
  storage by alarm once its window is empty, so a typed address leaves no object behind after an hour.
- Every per-address limit in this Worker, `ANON_LIMITER` included, counts an IPv4 address on its own and an IPv6 one by
  its /64, the block a single connection gets.
- A stranger who knows a member's email can use up that member's five hourly codes, and void the last one with five
  wrong tries. Until the hour passes, a member without Google cannot open a new session. Open sessions and Google
  sign-in are not affected. This is the accepted cost of not locking accounts.
- `start` writes a row for an unknown address too, with no `user_id`, and emails nobody. Every address therefore costs
  the same D1 work in `start` and in `verify`. The email goes out after the response, so a failed delivery shows only in
  the Worker's log. The hourly cron purges expired rows.
- `verify` answers `401 invalid_code` for a wrong, expired, burnt or unknown code, `403 forbidden_origin` when
  `platform` is `web` and `Origin` is not `WEB_ORIGIN`, and, after a good code, `403 account_deleted` or
  `502 profile_unavailable` from `ensure_profile`. Those last two spend the code.

### Profile and account deletion

With `POSTGREST_URL` set, every Google callback and every accepted email code calls `ensure_profile(p_user_id, p_display_name, p_avatar_url)` with
the service role before it opens a session, so a new member never signs in without a `profiles` row. The callback
fails closed and opens no session: an account Postgres marks deleted (`42501 Account deleted`) fails as
`account_deleted`, and any other failure (`5xx`, network, another refusal) as `profile_unavailable`. On
`platform=mobile` the redirect to the app appends `?error=account_deleted` or `?error=profile_unavailable`; on
`platform=web` it goes to `${WEB_ORIGIN}/auth/auth-code-error` with the same parameter. Without `POSTGREST_URL` the
callback skips the call.

The Worker signs its own service role token with `JWT_SIGNING_KEY`: `role: "service_role"`, no `sub`, and the `kid`,
`iss` and `aud` of the access tokens, so the Data API verifies it through the same JWKS. The token lives 5 minutes, and
each isolate reuses it until one minute before it expires. Account deletion and the notification lookups of the
realtime writes use the same token. No secret holds it.

`POST /v1/auth/delete-account` needs `POSTGREST_URL` (`503` otherwise). It checks the session in D1 and, when a refresh
cookie comes along, the `Origin`. Postgres decides first: a refusal (an owner who must hand the club over answers
`400`) is relayed as is and D1 stays untouched. Once Postgres answers `deleted`, `anonymized` or `absent`, one D1
batch removes the member's identity, sessions, used refresh tokens and exchange codes (the email code goes with the
identity, by `ON DELETE CASCADE`), disables their web subscriptions and app installations, and cancels their pending
pushes. The response clears the refresh cookie, and every `UserDO`, `ClubDO` and `GotyDO` socket of the
member closes with `4001 logged_out`.
Calling it again after a D1 failure is safe: the function answers `anonymized` or `absent` the second time.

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
| `POST /v1/push/worker` | `PUSH_WORKER_SECRET` | Runs one tick, the same as the five-minute cron |
| `POST /v1/push/reconcile` | `PUSH_WORKER_SECRET` | Runs the [sync with Neon](#what-wakes-neon) whatever the wakes say: claims due reminders, queues every waiting member push and rebuilds the wakes of scheduled meetings → `{ reminders, queued, waiting }`. `waiting: true` means Postgres still holds a push that is not delivered yet, and a wake stays armed for it. For the cut, after the data copy, and after an outage. `503` while `POSTGREST_URL` is unset |

Member routes refuse a body over 16 KiB and service routes, `/worker` included, one over 128 KiB with `413`, before parsing it.

The recipients' push preferences and blocks live in Postgres, so the caller of `enqueue` filters `userIds` before it
calls. `enqueue` sends the first deliveries right after it answers.

### What wakes Neon

Postgres decides who is notified: its functions write `user_notifications` and, for push, `notification_outbox` rows.
The Worker moves those rows to D1 and never polls for them. It opens a connection only for a row of `neon_wakes` that
is due:

| Wake | Written | Due | What it runs |
| --- | --- | --- | --- |
| `write:<uuid>` | before each `/v1/realtime/writes` action that can notify, beside the write | 2 minutes later | Only when the write's own follow-up failed. The follow-up broadcasts the bell, claims the waiting pushes (`claim_user_push_jobs`), queues them in D1, marks them `sent` and deletes the wake |
| `sync:<uuid>` | before the daily sync and `/v1/push/reconcile` | 2 minutes later | The same sync, only when that run failed or left a push waiting |
| `meeting:<id>:<due>` | when a meeting is created, approved, decided, edited or answered, one per reminder moment of `MEETING_REMINDER_RULES` | at that moment | `claim_due_meeting_reminders`, which writes the notifications, then the bell broadcast and the same queueing |

A wake names a moment, not a member. A meeting that moved or was cancelled leaves its old wakes behind; each costs one
query that finds nobody. `claim_user_push_jobs` leases each push for 5 minutes, so a Worker that dies after the claim
leaves nothing to claim and a push nobody sent. A wake is therefore deleted only when `notification_outbox` has no open
row left: pending, retrying or leased, whoever holds the lease. Any other wake returns after 6 minutes, one more than
the lease, doubling to 2 hours, and is dropped after 16 tries. A push closes by itself after 5 claims or a day, so it
cannot hold a wake for ever. D1 keys each push by `user:<notification id>` and target, so a repeated claim never sends
twice. The daily cron runs the same sync once as a safety net and rebuilds the meeting wakes.

Web Push is RFC 8291 `aes128gcm` with a VAPID ES256 JWT, both on WebCrypto (`src/push/vapid-webcrypto.ts`). Expo
Push sends every Expo delivery of a tick, up to 100, in one request to `https://exp.host/--/api/v2/push/send`. The tick reads
the push tickets, and the hourly cron reads the push receipts.

### Cron Triggers

| Cron | Job |
| --- | --- |
| `*/5 * * * *` | `runPushCron`: serves the due rows of `neon_wakes`, then leases due deliveries for 2 minutes and sends them: up to 10 Web Push requests and one Expo request of up to 100 messages. With no wake due it reads and writes only D1 `ops`, so Postgres stays asleep. The result carries `wakes`, the number served: `0` means the tick did not touch Neon |
| `17 * * * *` | Purges expired auth rows, sent, failed, dead and canceled deliveries older than 7 days, targets disabled for 30 days and `push_state` untouched for 90. Also reads Expo receipts (below) |
| `0 6 * * *` | The sync with Neon, skipped while `POSTGREST_URL` is unset, then `POST TRENDING_CRON_URL` with `Bearer TRENDING_CRON_SECRET`; logs and skips while the URL is unset, and refuses a URL that is not `https` on a public host name (trailing dots ignored) |
| `0 22 * * *` | 19:00 in Brasília. `remindPendingVotes`: asks Postgres (`pending_vote_reminders`) how many games each member with an active device still has to vote on, and queues one push per device, keyed by the day. Leaves out who turned notifications off. With no active device it does not open Neon. The ticks deliver the queue, so a large one takes several. A failed run is not repeated until the next day |

Expo answers a push with a ticket, and only the receipt, a few minutes later, says whether FCM or APNs took it. The
tick stores each Expo ticket and the token it went to (`expo_ticket_id`, `expo_push_token`). The hourly job asks
`getReceipts` once for up to 1000 tickets at least 15 minutes old, oldest first, and records the answer:

| Receipt | `push_outbox` | Device |
| --- | --- | --- |
| `ok` | `delivered_at` set, stays `sent` | |
| `DeviceNotRegistered` | `dead`, `last_error` | disabled, unless it registered again after the tick that sent the push began (a reinstall that kept the token, or the app opening), which proves it alive |
| any other error (`InvalidCredentials`, `MismatchSenderId`, …) | `failed`, `last_error` | |
| none after 24 hours (Expo keeps receipts a day) | stays `sent`, `last_error = receipt_unavailable`, ticket cleared | |

`sent_at` is when that tick began, so a device that registers while the request is still open counts as registered after
the send. With nothing waiting, the job is one indexed D1 query (`push_outbox_receipts_due`) and no request. The two
updates write `+push_outbox.status` and `+n.disabled_at` so SQLite drives them from the JSON list by primary key.
Without the `+` it walks every `sent` row or enabled device and rescans the list for each one, which took seconds on
thousands of rows. A failed `getReceipts` changes nothing, and the next hour asks again. A `MessageRateExceeded`
receipt ends as `failed` and that push is lost: the receipt is read 15 to 75 minutes after the send, or later, too late
to repeat a notification. The same error on the ticket is retried by the tick.

Meeting notices (`urgent = 1` in `push_outbox`) leave before everything else in the queue, chat included, and the daily
vote reminders (`urgent = -1`) after everything else. The limit counts
requests, because the Free plan allows 50 subrequests and 50 D1 queries per invocation. The busiest tick spends 33,
with each statement of a D1 batch counted as one:

| Step | Requests |
| --- | --- |
| Take and clear the due wakes | 3 |
| Claim the reminders, read their bells, read the meetings, store their wakes | 4 |
| Claim, queue (2) and close the waiting pushes, at most 2 rounds of 100 | 8 |
| Ask whether a push is still open | 1 |
| Lease the deliveries | 3 |
| Web Push and Expo | 10 + 1 |
| Settle the deliveries and disable gone targets | 3 |

The busiest write, a meeting edit, also spends 33: 6 on its wake, the write, the rows read before and after it and the
reminder wakes, 9 on the pushes, 1 to clear the wake and 17 on the tick. The broadcast adds one Durable Object
call per bell, at most 100, which the Free plan counts apart, among 1,000 calls to Cloudflare services. Ten Web Push
requests also keep the encryption near the 10 ms of CPU a Free invocation gets (about 0.8 ms each, measured in Node).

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

## Visitor limit

`POST /v1/limits/visitor`, with `VISITOR_LIMIT_SECRET` as the bearer, takes `{ key }` and answers
`{ verdict, retryAfterSeconds }`. The site calls it in Cloudflare mode for every signed-out catalog read, so the limit
does not wake Neon (`apps/web/src/lib/rate-limit.ts`). The proxy does not wait for the answer: the read goes out once this
instance's own count allows it (60 a minute per visitor, 600 together), and the Worker's verdict refuses the visitor's next
reads on that instance. The shared limit is therefore looser than an exact 60: a visitor whose burst reaches several
instances gets at most 60 reads from each one before the Worker's refusal arrives. Link previews
(`lib/share-preview`) still wait for the verdict. `key` is 32 hexadecimal characters of an HMAC of the visitor's
address (IPv4, or the /64 of an IPv6), made by the site: the Worker never sees the address, and its own
`cf-connecting-ip` would be Vercel's.

| `verdict` | Meaning | The site answers |
| --- | --- | --- |
| `ok` | Counted | the read |
| `client` | This visitor made 60 reads in the minute that began with their first one | `429` |
| `everyone` | Visitors together made 600 reads in a minute | `429` |
| `day` | Visitors used 50,000 calls since 00:00 UTC, half of what the Free plan gives the Worker, and the rest is for members | by its own count |

One `RateLimitDO` object (`visitor:catalog`) holds every count in one row. The site keeps a refusal in memory until
`retryAfterSeconds` runs out, so a refused visitor costs no more calls from that instance. After a `day` it logs once and
counts visitors in memory until 00:00 UTC, 60 reads a minute each and 600 together on each instance: spending the day's
calls on purpose loosens the limit but does not close the catalog to everyone else. Without the secret, without an
answer in 3 s or with any other answer, each instance counts visitors in memory with the same limits and logs the reason
once. After a failed call it leaves the Worker alone for 30 s, then one read asks again. Members never depend on this
route.

## Realtime

Three SQLite-backed Durable Object classes replace Supabase Realtime, each placed with `locationHint: "sam"`:
`UserDO` (one per member: `user_notifications`, `user_reward_grants`, `club_memberships`), `ClubDO` (one per club:
`club_cycles`, `club_settings`, `club_meetings`, `club_comments`, `comment_reactions`, `club_messages`,
`club_message_reactions`) and `GotyDO` (one per edition: `goty_events`, `goty_categories`). The table map, the
wire frames and the binding matcher live in `@clube-do-jogo/domain/realtime`, shared with the client adapter
`createCfRealtimePort` in `@clube-do-jogo/data`. Nothing calls these routes until the `N4b` cutover.

| Route | Caller | What it does |
| --- | --- | --- |
| `POST /v1/realtime/ticket` | member | `{ scope: "user" }`, `{ scope: "club", clubId }` or `{ scope: "goty", editionYear }` → `{ ticket, expiresAt, authExpiresAt, url }`, `Cache-Control: no-store`. A user ticket always names the caller. A club ticket needs an active membership (`403` otherwise, `503` while `POSTGREST_URL` is unset or does not answer), which the club's object [remembers](#club-membership-and-neon). Club and GOTY tickets record their target on the caller's `UserDO` and re-check `auth_sessions` in `OPS_DB` before minting so a concurrent logout cancels them |
| `GET /v1/realtime/ws/:scope/:target?ticket=` | anyone with a ticket | WebSocket upgrade. The Worker checks `Origin` (absent, `WEB_ORIGIN`, or the API's own origin, which React Native on Android always sends), the target, the ticket and `auth_sessions` in `OPS_DB` before it wakes the object; the object checks them again, spends the ticket's `jti` once and answers `403` to a ticket whose authorization lapsed or that was minted before a revocation |
| `POST /v1/realtime/internal/broadcast` | `REALTIME_BROADCAST_SECRET` | `{ scope, target, event?, disconnectUserId? }` → `{ delivered, disconnected }`. The event's table must belong to the scope and its row must name the target. `disconnectUserId` (club only) closes that member's sockets with `4003` and refuses their pending tickets before the event goes out. The event is stripped to its structural keys like every other broadcast |
| `POST /v1/realtime/writes/<table-group>` | member | `{ action, args }`; see below |

A ticket is `base64url(claims).base64url(HMAC-SHA256)`, with `sub`, `scope`, `target`, `exp` (60 s), a random
`jti`, the caller's session `sid`, `iat` (ms) and `authExp`: the access token's `exp` in ms, at most 15 minutes after
`iat`. The key is `REALTIME_TICKET_SECRET` when set, otherwise an HKDF-SHA256 key derived from `JWT_SIGNING_KEY`
with info `clube-do-jogo:realtime-ticket:v1`. Sockets use the Hibernation API: `ping` gets `pong` from the runtime
without waking the object, each socket keeps `{ userId, sid, scope, target, connectedAt, authExp }` as its
attachment, and a client message over 256 UTF-8 bytes closes it with `1009`. Once `authExp` passes, the next
broadcast or message closes the socket with `4001` `session_expired` instead of delivering; the client renews its
ticket 30 s before `authExpiresAt` and swaps sockets without a status change.

Revocation closes the sockets and stamps the object's SQLite storage, so a ticket minted before it is refused
(`403`) for the 65 s a ticket can live: removing a member stamps the club for that user; `POST /v1/auth/logout`
closes with `4001` `logged_out` on the member's `UserDO` and on every club and GOTY hub it holds a ticket for, per scope:
`all` (every session), `current` (that `sid`) or `others` (every `sid` but the caller's). Clients treat `4003` and
`4001` as final, except `4001` `session_expired`, and reconnect after anything else. `POST /v1/realtime/ticket`
checks `auth_sessions` in `OPS_DB` before minting, so a revoked session is refused (`401`) immediately even if its
access token has not reached `exp`.

### Club membership and Neon

A club tab renews its ticket every 14.5 minutes, hidden or not. One query per renewal would keep the Neon compute from
staying suspended, so `ClubDO` remembers who is an active member. When a ticket asks for someone it does not know, the Worker reads the
club's active members from PostgREST with the caller's token, and the object keeps them for six hours from the moment
the question was asked. Every tab of the club then costs one query per six hours together. Someone missing from that
list is always asked for again, so a new member gets in at once. Each answer replaces the list, unless it names only the
person who asked: that is all the database shows in an archived club, so it is added instead.

- A membership that ends through the Worker (`removed`, `banned`, `leave`, the internal route) erases the member from the
  list, closes the sockets and refuses pending tickets at once, with two more tries if the object fails. A lookup that
  started before a removal never puts the member back. A logout or an account deletion ends the session, and a ticket
  needs a live one.
- A membership that ends any other way (SQL by an operator, `manage_club_member` called straight on the Data API, or a
  disconnect that failed three times after the write) is noticed at the next answer that lists the club, or at the first
  renewal after six hours. The last socket then closes with its authorization: at most 6 h 15 min after the last query.
  Until then that person receives only the structural keys of each event, never a message's content, whose readers are
  looked up at each send; every read still goes through RLS. To end it at once, call `POST /v1/realtime/internal/broadcast` with `disconnectUserId`.

The write routes forward the caller's token to `POSTGREST_URL`, so RLS and the database functions stay the only
authority, and broadcast after a `2xx` only, from the rows PostgREST returns or reads back with the same token,
inside `waitUntil`, and only when a row changed. Every id is checked as a UUID, an edition year or a GOTY key
(`[a-z0-9:._-]`, up to 128 characters for a category and 160 for a nominee) and every argument and settings column
is on a list before anything reaches a URL or the database. A club is routed by the row's `club_id`, never by the
id the client sent: undo and redo read the club of `club_cycle_changes`, and option votes and removals read the
meeting and club of `club_meeting_options`, before the write.

Every event is an invalidation: `sanitizeRealtimeEvent` in `@clube-do-jogo/domain/realtime` keeps only the keys a
client needs to route and refetch under its own RLS (ids, `club_id`, `user_id` on user tables, `cycle_id`,
`thread_id`, `month`, `edition_year`, reward timestamps), so no message text, author or emoji crosses `user_blocks`.
It runs in the write routes, in the internal route and again in the object before any frame goes out.

One frame carries more. When a member posts in a thread, the frame of the `INSERT` has a `message` field beside `event`
with the item `post_thread_message` returned, so the people whose thread is in step do not each ask the database for it. The
function returns it without RLS, so `messageContent` (`src/realtime/audience.ts`) asks, with the service role and after the
write, who may read it: the club's active members, except anyone with a row in `user_blocks`, in either direction, with the
author or with the author of the quoted message. `ClubDO` sends the field only to sockets of those people; everyone else gets the same frame
without it and reads under RLS. Nobody gets it when the answer is in doubt: a lookup fails, 100 or more block rows come back, the
author or the person quoted is not an active member, the author cannot read what they quote (a deleted account, for one), the message
already has reactions, or the object already announced its deletion. Edits, reactions, deletions
and the internal route never carry it. A client without support for the field ignores it.

`user_notifications` come only from the rows the database created. With the service role, each write reads only the
notifications belonging to its own entity and kind (`dedupe_key` for messages, `cycle-started:<id>`, and meeting
create/approve/decide/cancel; `kind = meeting_changed` + `payload->>meeting_id` for meeting edits;
`kind = invite_accepted` + `actor_id` + `club_id` for invite joins; `kind = votes_revealed` + `club_id` for a reveal; 100 at
most), and each row goes to its member's
`UserDO`. Edits never notify on threads.

`POSTGREST_URL` points at the Neon Data API once `N4a` applies `001_neon_auth_compat.sql` and
`003_neon_profile_lifecycle.sql` (without `ensure_profile`, every Google sign-in fails with `profile_unavailable`), where
`session_assured()` accepts this Worker's ES256 tokens (published at `/.well-known/jwks.json`, with the session in
both `sid` and `session_id`). The production Supabase database checks `session_id` against `auth.sessions`, so it
cannot take these tokens, and the site and the app keep Supabase Realtime until the `N4b` cutover.

| Path | Actions | Broadcast |
| --- | --- | --- |
| `cycle-comments`, `club-messages` | `create`, `edit`, `delete` (`post_thread_message`, `edit_thread_message`, `delete_thread_message`, kind `cycle` or `meeting`) | the comment or message to its `ClubDO`, on `create` with its content for who may read it; on `create`, the notifications the database made |
| `comment-reactions`, `club-message-reactions` | `add`, `remove` (`set_thread_reaction_outcome`) | the reaction to the message's `ClubDO`, only when the transaction changed a row |
| `club-cycles` | `set-game`, `undo`, `redo` | the club's latest `club_cycles` row, or a `DELETE` when none is left; notifications |
| `club-settings` | `update` (`PATCH club_settings`), `reveal` (`set_club_votes_revealed`) | the returned row; notifications on `reveal` |
| `club-meetings` | `create`, `approve`, `add-option`, `remove-option`, `option-vote`, `decide`, `update`, `cancel`, `complete`, `rsvp` | the meeting; notifications for `create`, `approve`, `decide`, `update` and `cancel` |
| `club-memberships` | `manage` (`manage_club_member`), `join` (`accept_club_invite_outcome`), `redeem` (`redeem_club_invite`) | `club_memberships` to the member's `UserDO`, on `join` and `redeem` only when the transaction activated the membership; `leave`, `removed` and `banned` also close the member's `ClubDO` sockets |
| `notifications` | `read` (`mark_notifications_read`), `unread` (`PATCH user_notifications`) | the caller's `UserDO`, when a row changed |
| `reward-grants` | `acknowledge` | the grant row |
| `goty-events`, `goty-categories` | `settings`, `winner` | the edition's `GotyDO` |

## Catalog cache

Public catalog reads go through the Workers Cache API (`caches.default`) in front of the site, so a repeated search
or Explorar page never wakes the Neon `clube-cgdb` compute. Every route answers `503` until `CATALOG_ORIGIN` is set,
and also when it is not a bare public `https` origin (no IP, port, credentials, path or `.localhost`, `.local`,
`.internal` host). Every request, cache hits included, counts against `ANON_LIMITER` per client address (an IPv6 one by
its /64).

| Route | Origin | Edge TTL |
| --- | --- | --- |
| `GET /v1/catalog/discover` | `/api/discover?anonymous=1` | `s-maxage=300, stale-while-revalidate=600` |
| `GET /v1/catalog/search?q=` | `/api/search?anonymous=1` | `s-maxage=300, stale-while-revalidate=600` |
| `GET /v1/catalog/games/:id` | `/api/catalog/games/:id` | `s-maxage=900, stale-while-revalidate=1800` |

`anonymous=1` asks the site for its visitor copy, the one it marks `public` (the site's proxy adds it as well for any
caller without a session). `/api/catalog/games/:id` answers the public catalog columns only; a club game or an unknown
id answers `404`. In Cloudflare mode the site answers all three from `clube-cgdb` without reading the club's database
([`docs/public-profiles.md`](../../docs/public-profiles.md#sem-conta-no-modo-cloudflare)). `/api/games/:id` is the
local preview route and answers `404` in production.

The cache key is the route plus its allowlisted parameters, normalized and sorted: `source` (`popular`, `rated`,
`recent` or `anticipated`; the member-only `friends` and `ranking` answer `400`), `q` (trimmed, 120 characters at
most), `genre`, `platform` and `year` (positive integers, anything else dropped as the origin drops it), `offset` and
`limit` (integers, the defaults `0` and `24` left out). Search takes only `q`, trimmed with inner spaces collapsed,
2 to 120 characters. A game id must be a UUID and is lowercased. Every other parameter is dropped before the key and
the origin request are built; `anonymous=1` is added to the origin request only.

The origin request is a fresh `GET` with only `Accept: application/json`: no `Cookie`, `Authorization`,
`X-Forwarded-*`, `X-Real-IP` or other client header, and redirects are not followed. A credentialed caller gets the
same anonymous response as everyone else. The Worker stores a response only when it is a `200` JSON body of at most
2 MiB whose `Cache-Control` is `public` or carries `s-maxage`, has no `private`, `no-store` or `no-cache`, and comes
without `Set-Cookie` and without `Vary` on `Cookie`, `Authorization` or `*`. Anything else is relayed as
`Cache-Control: private, no-store` (JSON) or answered `502` (a redirect or a non-JSON body). Every response carries
`x-catalog-cache: HIT`, `MISS` or `BYPASS`.

The site's anonymous limiter keys on the client address, so all cache misses share the Worker's egress addresses
there. The Cache API works on the custom domain only, not on `*.workers.dev`. Set `CATALOG_ORIGIN` with
`npx wrangler secret put CATALOG_ORIGIN` (`https://clubedojogo.prismasoft.net`) when the clients move to these routes;
the catalog database itself moves to Neon `clube-cgdb` with `npm run db:cgdb-to-neon`
([`infra/catalog-db/neon/README.md`](../../infra/catalog-db/neon/README.md)).

## Local

```sh
npm test --workspace @clube-do-jogo/cf-api
npx wrangler d1 migrations apply OPS_DB --local
npm run dev --workspace @clube-do-jogo/cf-api
```

`test/realtime.test.ts` bundles the Worker with esbuild and runs it, with the three realtime objects, on Miniflare,
with PostgREST faked through the outbound service. `wrangler dev` reads `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `JWT_SIGNING_KEY` and the push secrets below from
`apps/cf-api/.dev.vars` (git-ignored). `npx wrangler dev --test-scheduled` exposes `/__scheduled?cron=*/5+*+*+*+*`
to run a cron by hand. `npm run signing-key --workspace @clube-do-jogo/cf-api` prints a fresh private JWK.

## Production

1. In Google Cloud, add `https://clubedojogo-api.prismasoft.net/v1/auth/google/callback` to the OAuth client's
   redirect URIs. The host sits one level below `prismasoft.net` so the free Cloudflare certificate covers it.
2. Set the secrets with `npx wrangler secret put <NAME>`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `JWT_SIGNING_KEY` (the output of `npm run signing-key`; keep a copy in the password manager, because Cloudflare
   never shows a secret again), `JWT_WEB_SERVICE_PUBLIC_KEY` (see
   [service token for the web server](#service-token-for-the-web-server)), and for push:

   | Secret | Value |
   | --- | --- |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | A new pair kept in the password manager: the Vercel private key is `Sensitive` and cannot be read back. At the cut the site's `NEXT_PUBLIC_VAPID_PUBLIC_KEY` changes to this public key, and each browser renews its subscription the first time it opens the site signed in; until then pushes to it fail. Web Push stays off unless `VAPID_SUBJECT` is a `mailto:` address or an `https:` URL |
   | `RESEND_API_KEY`, `EMAIL_FROM` | A Resend key that may only send, and the sender, such as `Clube do Jogo <login@prismasoft.net>`, on a domain verified there. They turn on the email code |
   | `EXPO_PROJECT_ID` | The expo.dev project ID, the same UUID as the GitHub variable the app build reads (`docs/mobile-release.md`, "Push nos celulares"); native registration answers `503` without it |
   | `EXPO_ACCESS_TOKEN` | Only with Expo enhanced push security |
   | `PUSH_ENQUEUE_SECRET`, `PUSH_WORKER_SECRET` | Two separate random secrets (`openssl rand -base64 32`). The web server needs the same `PUSH_ENQUEUE_SECRET` |
   | `VISITOR_LIMIT_SECRET` | A random secret (`openssl rand -hex 32`), the same value as the Vercel variable of that name. Without it on either side, each instance of the site counts signed-out visitors in memory, a looser limit |
   | `TRENDING_CRON_URL`, `TRENDING_CRON_SECRET` | `https://clubedojogo.prismasoft.net/api/explore/trending` and the Vercel `CRON_SECRET`, set in the same step that disables the GitHub workflow (`docs/deploy-runbook.md`, "Em alta: mover do GitHub para o Worker") |

3. `npx wrangler d1 migrations list OPS_DB --remote` to see what is pending, then
   `npx wrangler d1 migrations apply OPS_DB --remote`, and only then `npx wrangler deploy --config wrangler.prod.jsonc`.
   `wrangler.jsonc` is public and holds neither the domain nor the D1 id, so the deploy uses a generated, git-ignored
   `wrangler.prod.jsonc` (`docs/deploy-runbook.md`, "Worker `apps/cf-api`", has the command); `d1` and `secret` commands find the Worker and the D1 by
   name. The code needs its tables even while a feature is off: without
   `0005_expo_receipts.sql` every tick that sends anything, web included, fails to record it, so the push is leased
   again and goes out five times in all; without
   `0004_neon_wakes.sql` every five-minute tick fails, so no push goes out; without
   `0003_email_codes.sql` the hourly cleanup fails whole, so expired sessions and states pile up too, and the email code
   routes answer `500` once their secrets are set.
4. Point the Neon Data API at `https://clubedojogo-api.prismasoft.net/.well-known/jwks.json` with audience
   `authenticated`.

To rotate the signing key, put the old key's public half (its JWK without `d`) in `JWT_PREVIOUS_PUBLIC_KEY` and set a
new `JWT_SIGNING_KEY`. Copy the public half whose kid does not start with `web-`: a `web-` key there stops every sign-in.
The Worker signs its own tokens with the new key at once.
Remove `JWT_PREVIOUS_PUBLIC_KEY` once the last old access token has expired (15 minutes plus the JWKS cache hour).
Once Vercel holds a token minted with the web service key (below), a rotation does not touch it. A token minted with
`JWT_SIGNING_KEY` before that stops working when `JWT_PREVIOUS_PUBLIC_KEY` goes.

### Service token for the web server

The web server needs a static token: the Vercel variable `POSTGREST_SERVICE_ROLE_KEY`, which the site reads in
Cloudflare mode (`apps/web/src/lib/neon-server.ts`) for its route handlers. It carries `role: "service_role"` and
bypasses RLS, so treat it like the database password. The Worker never reads it.

The token is signed with a key of its own, the web service key, never with `JWT_SIGNING_KEY`. The Worker holds only the
public half, in the secret `JWT_WEB_SERVICE_PUBLIC_KEY`, and publishes it in the JWKS beside its own keys, so the Data
API accepts the token. Its `kid` starts with `web-`, and neither the Worker nor the site accepts a `web-` key for a
member's access token. The Data API does accept any role and `sub` it signs, so keep the private half as close as
`JWT_SIGNING_KEY`. A secret that is not a public JWK with a `web-` kid is left out of the JWKS and logged; members keep
signing in, and the site's service routes fail until it is fixed.

Create the web service key once, and again for each revocation, from `apps/cf-api`:

```sh
umask 077
dir=$(mktemp -d)
npm run -s signing-key -- --web > "$dir/web-service-key.json"
node -e 'const k = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); delete k.d; process.stdout.write(JSON.stringify(k))' "$dir/web-service-key.json" \
  | npx wrangler secret put JWT_WEB_SERVICE_PUBLIC_KEY --config wrangler.prod.jsonc
echo "$dir/web-service-key.json"
```

Save that file in the password manager, because Cloudflare holds only the public half. Then delete it with
`rm -r "$dir"`.

Check that `curl -sS https://clubedojogo-api.prismasoft.net/.well-known/jwks.json` lists the new `web-` kid. The Data
API caches the JWKS for up to an hour, so wait that long before the first token signed with a new key.

Mint the token from the repository root with Node 22.18 or later, with the web service key in a file outside the repository:

```sh
umask 077
dir=$(mktemp -d)
# save the web service key from the password manager as $dir/web-service-key.json
node apps/cf-api/scripts/mint-service-token.mjs --key "$dir/web-service-key.json" --expires 2027-03-15 --out "$dir/service-token"
printf 'authorization: Bearer %s' "$(cat "$dir/service-token")" | curl -sS -H @- "<POSTGREST_URL>/profiles?select=id&limit=1"
# the Data API must answer one row; save $dir/service-token in Vercel as POSTGREST_SERVICE_ROLE_KEY (Production, Sensitive)
rm -r "$dir"
```

`--key -` reads the key from stdin. `--expires` is required, in UTC (`YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SSZ`), at most 90
days away. `--out` must not exist yet and is created with mode `600`. `iss` and `aud` come from `wrangler.jsonc`, or from
the file in `--config` when the Worker is deployed with another one. The script prints the issuer and the expiry, never
the key or the token.

Renew the token before it expires: mint another with the same key and a later `--expires`, replace the variable in
Vercel and redeploy the site. Both tokens work until the old one expires. Nothing warns before the expiry, so put a
reminder about ten days before the date when you mint.

To revoke a leaked token, create a new web service key as above (`wrangler secret put` replaces the public half), wait
for the JWKS cache, mint a token with the new key and replace it in Vercel. To cut access at once and accept the site's
service routes answering errors until the new token is in place, run `npx wrangler secret delete
JWT_WEB_SERVICE_PUBLIC_KEY` first. Members stay signed in either way, and the Data API may accept the leaked token
until its cached JWKS expires.
