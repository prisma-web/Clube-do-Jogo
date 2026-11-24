// Phase 2 invites (supabase/migrations/20261127020000_phase2_invites.sql): link token and short
// code, limits, expiry, bans, member_invites, listing/revoking and the "invite accepted" notice.
//
// Local stack only, inside one transaction that is always rolled back:
//   npx tsx --test tests/sql/phase2-invites.test.ts
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9201);
const db = connect();
const { as, asRoot, call, failure, rows, resetLimits, step, notifications, attempt } = helpers(db, w);
type Invite = { id: string; token: string; code: string | null; code_display: string | null; path: string; expires_at: string | null; max_uses: number | null };
const create = (options = '') => call<Invite>(`create_club_invite($1${options})`, [w.CLUB]);
const membership = async (user: string) => {
  await asRoot();
  return (await rows('SELECT role, status FROM club_memberships WHERE club_id = $1 AND user_id = $2', [w.CLUB, user]))[0];
};

before(() => setup(db, w));
after(() => teardown(db));

step('create: 43-character token, 8-character Crockford code, hashes only in the table', async () => {
  await as('B');
  const invite = await create();
  assert.match(invite.token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(invite.code || '', /^[0-9A-HJKMNP-TV-Z]{8}$/);
  assert.equal(invite.code_display, `${invite.code!.slice(0, 4)}-${invite.code!.slice(4)}`);
  assert.equal(invite.path, `/convite/${invite.token}`);
  assert.equal(invite.max_uses, null, 'unlimited by default');
  assert.ok(Math.abs(Date.parse(invite.expires_at!) - Date.now() - 7 * 86400e3) < 3600e3, 'seven days by default');
  await asRoot();
  const [row] = await rows('SELECT token_hash, code_hash, invited_by FROM club_invites WHERE id = $1', [invite.id]);
  assert.equal(row.token_hash, createHash('sha256').update(invite.token).digest('hex'), 'same hash the /api/invites route computes');
  assert.equal(row.code_hash, createHash('sha256').update(invite.code!).digest('hex'));
  assert.equal(row.invited_by, w.U.B);
  assert.equal(JSON.stringify(row).includes(invite.code!), false);
});

step('create: never expires, unlimited, without code; options are validated', async () => {
  await as('A');
  const open = await create(', NULL, NULL, false');
  assert.equal(open.expires_at, null);
  assert.equal(open.max_uses, null);
  assert.equal(open.code, null);
  const limited = await create(', 1800, 100');
  assert.equal(limited.max_uses, 100);
  assert.equal(await failure('create_club_invite($1, 60)', [w.CLUB]), 'invite_invalid_options');
  assert.equal(await failure('create_club_invite($1, 604800, 101)', [w.CLUB]), 'invite_invalid_options');
  assert.equal(await failure('create_club_invite($1, 604800, 0)', [w.CLUB]), 'invite_invalid_options');
});

step('who may create: members only while member_invites is on; outsiders never', async () => {
  await as('C');
  assert.ok((await create()).token);
  await asRoot();
  await db.query('UPDATE club_settings SET member_invites = false WHERE club_id = $1', [w.CLUB]);
  await as('C');
  assert.equal(await failure('create_club_invite($1)', [w.CLUB]), 'invite_not_allowed');
  await as('B');
  assert.ok((await create()).token, 'admins still can');
  for (const outsider of ['E', 'F', 'G', 'H'] as const) {
    await as(outsider);
    assert.equal(await failure('create_club_invite($1)', [w.CLUB]), 'Membership required', outsider);
  }
  await as(null);
  assert.match((await failure('create_club_invite($1)', [w.CLUB])) || '', /permission denied/);
});

step('preview: by token without a session, by code only signed in; shows the invite page data', async () => {
  await as('B');
  const invite = await create();
  await as(null);
  const preview = await call<Record<string, any>>('preview_club_invite($1)', [invite.token]);
  assert.equal(preview.club.name, 'Clube Fase 2');
  assert.equal(preview.member_count, 4);
  assert.equal(preview.inviter.name, 'Pessoa B');
  assert.deepEqual(preview.members.map((m: { name: string }) => m.name), ['Pessoa A', 'Pessoa B', 'Pessoa C', 'Pessoa D']);
  assert.equal(JSON.stringify(preview).includes(w.U.A), false, 'no user ids in a preview');
  assert.equal(preview.membership, null);
  assert.equal(await failure('preview_club_invite($1)', [invite.code]), 'Authentication required', 'a code needs a session');
  await as('F');
  const byCode = await call<Record<string, any>>('preview_club_invite($1)', [invite.code_display!.toLowerCase()]);
  assert.equal(byCode.club.name, 'Clube Fase 2');
  const sloppy = ` ${invite.code!.replace(/0/g, 'o').replace(/1/g, 'l')} `;
  assert.equal((await call<Record<string, any>>('preview_club_invite($1)', [sloppy])).club.name, 'Clube Fase 2', 'O/I/L are read as 0/1');
  // Unknown invites are NULL, not an error, so wrong guesses stay counted by the rate limit.
  assert.equal(await call('preview_club_invite($1)', ['ZZZZ-ZZZZ']), null);
  assert.equal(await call('preview_club_invite($1)', ['not a code']), null);
  assert.equal(await call('preview_club_invite($1)', ['x'.repeat(43)]), null);
  assert.equal(await call('redeem_club_invite($1)', ['ZZZZ-ZZZZ']), null);
  await as('E');
  assert.equal((await call<Record<string, any>>('preview_club_invite($1)', [invite.token])).membership, 'banned');
});

step('code lookups are rate limited per account', async () => {
  await as('B');
  const invite = await create();
  await as('F');
  await resetLimits();
  for (let n = 0; n < 10; n++) assert.equal(await call('preview_club_invite($1)', ['ZZZZ-ZZZZ']), null);
  assert.equal(await failure('redeem_club_invite($1)', [invite.code]), 'rate_limited');
  assert.equal(await failure('preview_club_invite($1)', [invite.code]), 'rate_limited');
  assert.ok(await call('preview_club_invite($1)', [invite.token]), 'tokens are not guessable and stay unlimited');
});

step('redeem: joins by code or token, counts the use, is idempotent, notifies the inviter', async () => {
  await as('B');
  const invite = await create(', 604800, 2');
  await as('F');
  const joined = await call<Record<string, any>>('redeem_club_invite($1)', [invite.code_display]);
  assert.deepEqual([joined.club_id, joined.joined, joined.already_member], [w.CLUB, true, false]);
  assert.match(joined.slug, /^fase2-/);
  assert.deepEqual(await membership(w.U.F), { role: 'member', status: 'active' });
  await as('F');
  const again = await call<Record<string, any>>('redeem_club_invite($1)', [invite.token]);
  assert.deepEqual([again.joined, again.already_member], [false, true]);
  await asRoot();
  assert.equal((await rows('SELECT uses FROM club_invites WHERE id = $1', [invite.id]))[0].uses, 1, 'the retry consumed nothing');
  const notices = await notifications('B', 'invite_accepted');
  assert.equal(notices.length, 1);
  assert.equal(notices[0].actor_id, w.U.F);
  assert.equal(notices[0].payload.actor_name, 'Pessoa F');
  assert.equal(notices[0].push, 'user_pending');
  assert.equal((await notifications('F')).length, 0, 'the person who joined is not notified');
  const audit = await rows("SELECT actor_id FROM club_audit_events WHERE club_id = $1 AND action = 'invite.accept'", [w.CLUB]);
  assert.deepEqual(audit, [{ actor_id: w.U.F }]);
});

step('redeem: someone who left comes back as member; a banned person is refused until unbanned', async () => {
  await as('A');
  const invite = await create();
  await as('G');
  assert.equal((await call<Record<string, any>>('redeem_club_invite($1)', [invite.token])).joined, true);
  assert.deepEqual(await membership(w.U.G), { role: 'member', status: 'active' });
  await as('E');
  assert.equal(await failure('redeem_club_invite($1)', [invite.token]), 'invite_banned');
  assert.equal(await failure('redeem_club_invite($1)', [invite.code]), 'invite_banned');
  assert.deepEqual(await membership(w.U.E), { role: 'member', status: 'banned' });
  await as('A');
  await db.query("SELECT manage_club_member($1, $2, 'unban')", [w.CLUB, w.U.E]);
  await as('E');
  assert.equal((await call<Record<string, any>>('redeem_club_invite($1)', [invite.token])).joined, true, 'unbanned people return through an invite');
  assert.deepEqual(await membership(w.U.E), { role: 'member', status: 'active' });
});

step('limits: uses, expiry, revocation and the plan member limit', async () => {
  await as('B');
  const single = await create(', 604800, 1');
  const expiring = await create(', 1800');
  const revoked = await create();
  await as('F');
  assert.equal((await call<Record<string, any>>('redeem_club_invite($1)', [single.token])).joined, true);
  await as('H');
  assert.equal(await failure('redeem_club_invite($1)', [single.token]), 'invite_exhausted');
  assert.equal(await failure('preview_club_invite($1)', [single.token]), 'invite_exhausted');
  await as('F');
  assert.equal((await call<Record<string, any>>('preview_club_invite($1)', [single.token])).membership, 'active', 'a member can still open their invite');
  await asRoot();
  await db.query("UPDATE club_invites SET expires_at = now() - interval '1 second' WHERE id = $1", [expiring.id]);
  await as('H');
  assert.equal(await failure('redeem_club_invite($1)', [expiring.token]), 'invite_expired');
  assert.equal(await failure('preview_club_invite($1)', [expiring.code]), 'invite_expired');
  await as('B');
  await db.query('SELECT revoke_club_invite($1)', [revoked.id]);
  await as('H');
  assert.equal(await failure('redeem_club_invite($1)', [revoked.token]), 'invite_revoked');
  // Plan limit: the free plan's member cap is reached.
  await asRoot();
  await db.query('UPDATE platform_settings SET free_members = 5');
  await as('A');
  await resetLimits();
  const open = await create();
  await as('H');
  assert.equal(await failure('redeem_club_invite($1)', [open.token]), 'member_limit_reached');
  await asRoot();
  assert.equal((await rows('SELECT uses FROM club_invites WHERE id = $1', [open.id]))[0].uses, 0);
});

step('a never-expiring unlimited invite keeps working, also through the legacy accept_club_invite', async () => {
  await as('A');
  const open = await create(', NULL, NULL, true');
  await as('F');
  const viaLegacy = await attempt('SELECT accept_club_invite($1) AS club', [createHash('sha256').update(open.token).digest('hex')]);
  assert.equal(viaLegacy.error, null);
  assert.equal(viaLegacy.rows[0].club, w.CLUB);
  await as('H');
  assert.equal((await call<Record<string, any>>('redeem_club_invite($1)', [open.code])).joined, true);
  await asRoot();
  assert.equal((await rows('SELECT uses FROM club_invites WHERE id = $1', [open.id]))[0].uses, 2);
  assert.equal((await notifications('A', 'invite_accepted')).length, 2, 'the legacy path notifies the inviter too');
});

step('list and revoke: admins see every invite, a member only their own; no secrets are listed', async () => {
  await as('B');
  const fromAdmin = await create();
  await as('C');
  const fromMember = await create(', 3600, 5');
  const mine = await call<Array<Record<string, any>>>('list_club_invites($1)', [w.CLUB]);
  assert.deepEqual(mine.map(i => i.id), [fromMember.id]);
  assert.equal(await failure('revoke_club_invite($1)', [fromAdmin.id]), 'Admin required');
  await as('A');
  const all = await call<Array<Record<string, any>>>('list_club_invites($1)', [w.CLUB]);
  assert.deepEqual(all.map(i => i.id).sort(), [fromAdmin.id, fromMember.id].sort());
  const row = all.find(i => i.id === fromMember.id)!;
  assert.deepEqual([row.status, row.max_uses, row.uses, row.has_code, row.invited_by.name], ['active', 5, 0, true, 'Pessoa C']);
  assert.equal(JSON.stringify(all).includes(fromMember.code!), false);
  assert.equal(JSON.stringify(all).includes(fromMember.token), false);
  await as('C');
  assert.equal(await failure('revoke_club_invite($1)', [fromMember.id]), null, 'the creator may revoke their own invite');
  await as('A');
  assert.deepEqual((await call<Array<Record<string, any>>>('list_club_invites($1)', [w.CLUB])).map(i => i.id), [fromAdmin.id]);
  const withInactive = await call<Array<Record<string, any>>>('list_club_invites($1, true)', [w.CLUB]);
  assert.equal(withInactive.find(i => i.id === fromMember.id)!.status, 'revoked');
  await as('F');
  assert.equal(await failure('list_club_invites($1)', [w.CLUB]), 'Membership required');
  assert.deepEqual(await rows('SELECT id FROM club_invites WHERE club_id = $1', [w.CLUB]), [], 'the table itself stays admin-only');
});

step('legacy e-mail bound invite: only the invited account may redeem it', async () => {
  await asRoot();
  const token = 'L'.repeat(43);
  await db.query(`INSERT INTO club_invites(club_id, token_hash, invited_by, expires_at, max_uses, email)
    VALUES ($1, $2, $3, now() + interval '1 day', 1, 'f@phase2.test')`, [w.CLUB, createHash('sha256').update(token).digest('hex'), w.U.A]);
  await as('H');
  assert.equal(await failure('redeem_club_invite($1)', [token]), 'invite_email_mismatch');
  await as('F');
  assert.equal((await call<Record<string, any>>('redeem_club_invite($1)', [token])).joined, true);
});
