import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { connect, world, type UserKey } from './phase2-helpers';

type ReactionOutcome = { enabled: boolean; changed: boolean; id: string | null; club_id: string; thread_id: string };
type InviteOutcome = { club_id: string; changed: boolean };

const w = world(8941);
let admin: pg.Client;
let cycleCommentId = '';
let meetingId = '';
let meetingMessageId = '';
const inviteHash = `outcome-hash-${randomUUID()}`;

async function runAs<T>(key: UserKey, sql: string, params: unknown[]): Promise<T> {
  const client = connect();
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: w.U[key], role: 'authenticated', session_id: w.SESSION[key], aal: 'aal1', email: `${key.toLowerCase()}@phase2.test` }),
    ]);
    await client.query('SET LOCAL ROLE authenticated');
    const result = await client.query(`SELECT ${sql} AS value`, params);
    await client.query('COMMIT');
    return result.rows[0].value as T;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

describe('realtime write outcome RPCs', () => {
  before(async () => {
    admin = connect();
    await admin.connect();
    await admin.query('SET session_replication_role = replica');
    for (const [key, uid] of Object.entries(w.U)) {
      await admin.query("INSERT INTO auth.users(id, email, aud, role) VALUES ($1, $2, 'authenticated', 'authenticated')", [
        uid,
        `${key.toLowerCase()}@phase2.test`,
      ]);
      await admin.query("INSERT INTO public.profiles(id, name, updated_at) VALUES ($1, $2, '2000-01-01')", [uid, `Pessoa ${key}`]);
      await admin.query('INSERT INTO auth.sessions(id, user_id) VALUES ($1, $2)', [w.SESSION[key as UserKey], uid]);
      await admin.query("INSERT INTO public.account_preferences(user_id, library_visibility) VALUES ($1, 'private')", [uid]);
    }
    await admin.query("INSERT INTO public.clubs(id, name, slug) VALUES ($1, 'Clube Outcome', 'clube-outcome-8941')", [w.CLUB]);
    await admin.query('INSERT INTO public.club_settings(club_id) VALUES ($1)', [w.CLUB]);
    await admin.query(
      `INSERT INTO public.club_memberships(club_id, user_id, role, status) VALUES
       ($1, $2, 'owner', 'active'), ($1, $3, 'member', 'active'), ($1, $4, 'member', 'left')`,
      [w.CLUB, w.U.A, w.U.C, w.U.G],
    );
    await admin.query("INSERT INTO public.games(id, title) VALUES ($1, 'Jogo Outcome')", [w.GAMES[0]]);
    await admin.query(
      `INSERT INTO public.club_cycles(id, club_id, month, game_id, status, started_at, ends_at)
       VALUES ($1, $2, '2026-12', $3, 'active', now() - interval '2 days', now() + interval '20 days')`,
      [w.CYCLE, w.CLUB, w.GAMES[0]],
    );
    await admin.query('SET session_replication_role = origin');

    const comment = await runAs<{ id: string }>(
      'A',
      'public.post_thread_message($1, $2, $3, NULL, ARRAY[]::uuid[])',
      ['cycle', w.CYCLE, 'Oi ciclo'],
    );
    cycleCommentId = comment.id;

    const meeting = await runAs<{ id: string }>(
      'A',
      'public.create_club_meeting($1, $2, $3, NULL, NULL, NULL, NULL)',
      [w.CLUB, 'Encontro Outcome', 'online'],
    );
    meetingId = meeting.id;

    const message = await runAs<{ id: string }>(
      'A',
      'public.post_thread_message($1, $2, $3, NULL, ARRAY[]::uuid[])',
      ['meeting', meetingId, 'Oi encontro'],
    );
    meetingMessageId = message.id;

    await admin.query(
      `INSERT INTO public.club_invites(club_id, invited_by, token_hash, max_uses, expires_at)
       VALUES ($1, $2, $3, 10, now() + interval '7 days')`,
      [w.CLUB, w.U.A, inviteHash],
    );
  });

  after(async () => {
    await admin.end();
  });

  it('reports exact reaction transitions for cycle and meeting threads and keeps set_thread_reaction boolean', async () => {
    for (const [kind, messageId, threadId] of [
      ['cycle', cycleCommentId, w.CYCLE],
      ['meeting', meetingMessageId, meetingId],
    ] as const) {
      const removedEmpty = await runAs<ReactionOutcome>('C', 'public.set_thread_reaction_outcome($1, $2, $3, $4)', [kind, messageId, '🔥', false]);
      assert.deepEqual(removedEmpty, { enabled: false, changed: false, id: null, club_id: w.CLUB, thread_id: threadId });

      const added = await runAs<ReactionOutcome>('C', 'public.set_thread_reaction_outcome($1, $2, $3, $4)', [kind, messageId, '🔥', true]);
      assert.equal(added.enabled, true);
      assert.equal(added.changed, true);
      assert.ok(added.id);
      assert.equal(added.club_id, w.CLUB);
      assert.equal(added.thread_id, threadId);

      const addedAgain = await runAs<ReactionOutcome>('C', 'public.set_thread_reaction_outcome($1, $2, $3, $4)', [kind, messageId, '🔥', true]);
      assert.deepEqual(addedAgain, { enabled: true, changed: false, id: null, club_id: w.CLUB, thread_id: threadId });

      const removed = await runAs<ReactionOutcome>('C', 'public.set_thread_reaction_outcome($1, $2, $3, $4)', [kind, messageId, '🔥', false]);
      assert.deepEqual(removed, { enabled: false, changed: true, id: added.id, club_id: w.CLUB, thread_id: threadId });

      const legacy = await runAs<boolean>('C', 'public.set_thread_reaction($1, $2, $3, $4)', [kind, messageId, '👍', true]);
      assert.equal(legacy, true);
      const legacyRemove = await runAs<boolean>('C', 'public.set_thread_reaction($1, $2, $3, $4)', [kind, messageId, '👍', false]);
      assert.equal(legacyRemove, false);
    }
  });

  it('serializes concurrent identical and opposite reaction writes so changed counts match final state', async () => {
    const adds = await Promise.all([
      runAs<ReactionOutcome>('C', 'public.set_thread_reaction_outcome($1, $2, $3, $4)', ['cycle', cycleCommentId, '⚡', true]),
      runAs<ReactionOutcome>('C', 'public.set_thread_reaction_outcome($1, $2, $3, $4)', ['cycle', cycleCommentId, '⚡', true]),
    ]);
    assert.equal(adds.filter((item) => item.changed).length, 1);

    const removes = await Promise.all([
      runAs<ReactionOutcome>('C', 'public.set_thread_reaction_outcome($1, $2, $3, $4)', ['cycle', cycleCommentId, '⚡', false]),
      runAs<ReactionOutcome>('C', 'public.set_thread_reaction_outcome($1, $2, $3, $4)', ['cycle', cycleCommentId, '⚡', false]),
    ]);
    assert.equal(removes.filter((item) => item.changed).length, 1);

    const opposite = await Promise.all([
      runAs<ReactionOutcome>('C', 'public.set_thread_reaction_outcome($1, $2, $3, $4)', ['cycle', cycleCommentId, '🎯', true]),
      runAs<ReactionOutcome>('C', 'public.set_thread_reaction_outcome($1, $2, $3, $4)', ['cycle', cycleCommentId, '🎯', false]),
    ]);
    const remaining = await admin.query(
      'SELECT count(*)::int AS total FROM public.comment_reactions WHERE comment_id = $1 AND user_id = $2 AND emoji = $3',
      [cycleCommentId, w.U.C, '🎯'],
    );
    const present = remaining.rows[0].total === 1;
    const netChanged = opposite.reduce((sum, item) => sum + (item.changed ? (item.enabled ? 1 : -1) : 0), 0);
    assert.equal(netChanged, present ? 1 : 0);
  });

  it('reports exact invite admission transitions and serializes concurrent joins', async () => {
    const parallel = await Promise.all([
      runAs<InviteOutcome>('F', 'public.accept_club_invite_outcome($1)', [inviteHash]),
      runAs<InviteOutcome>('F', 'public.accept_club_invite_outcome($1)', [inviteHash]),
    ]);
    assert.equal(parallel.filter((item) => item.changed).length, 1);
    assert.ok(parallel.every((item) => item.club_id === w.CLUB));

    const repeat = await runAs<InviteOutcome>('F', 'public.accept_club_invite_outcome($1)', [inviteHash]);
    assert.deepEqual(repeat, { club_id: w.CLUB, changed: false });

    const rejoined = await runAs<InviteOutcome>('G', 'public.accept_club_invite_outcome($1)', [inviteHash]);
    assert.deepEqual(rejoined, { club_id: w.CLUB, changed: true });

    const legacy = await runAs<string>('F', 'public.accept_club_invite($1)', [inviteHash]);
    assert.equal(legacy, w.CLUB);

    const uses = await admin.query('SELECT uses FROM public.club_invites WHERE token_hash = $1', [inviteHash]);
    assert.equal(uses.rows[0].uses, 2);
  });
});
