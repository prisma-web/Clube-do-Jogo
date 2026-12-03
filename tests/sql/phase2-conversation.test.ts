import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world, type UserKey } from './phase2-helpers';

const w = world(9203);
const db = connect();
const { as, asService, asRoot, attempt, call, failure, rows, resetLimits, step, notifications } = helpers(db, w);
type Message = { id: string; user_id: string; body: string; parent_id: string | null; mentioned_user_ids: string[]; edited_at: string | null; deleted_at: string | null;
  author: { name: string }; parent: { id: string; name: string; preview: string } | null; reactions: Array<{ emoji: string; count: number; mine: boolean }> };
type Page = { items: Message[]; next_before: string | null; notification_level: string; notification_level_custom: boolean; club_default_level: string; club_id: string | null };
let MEETING = '';
const post = (kind: string, thread: string, body: string, parent: string | null = null, mentions: string[] = []) =>
  call<Message>('post_thread_message($1, $2, $3, $4, $5)', [kind, thread, body, parent, mentions]);
const page = (kind: string, thread: string, extra = '') => call<Page>(`thread_messages($1, $2${extra})`, [kind, thread]);
const kinds = async (key: UserKey) => (await notifications(key)).filter(n => n.kind.startsWith('message_')).map(n => n.kind);
const mention = (key: UserKey) => `@[Pessoa ${key}](${w.U[key]})`;

before(async () => {
  await setup(db, w);
  await as('A');
  MEETING = (await call<{ id: string }>('create_club_meeting($1, $2, $3, NULL, $4)', [w.CLUB, 'Encontro', 'online', new Date(Date.now() + 5 * 86400e3).toISOString()])).id;
  await asRoot();
  await db.query('DELETE FROM user_notifications WHERE user_id = ANY($1)', [Object.values(w.U)]);
  await db.query('DELETE FROM request_limits');
});
after(() => teardown(db));

step('meeting thread: post, reply and read; default level notifies replies and mentions only', async () => {
  await as('A');
  const first = await post('meeting', MEETING, 'Quem leva os controles?');
  assert.deepEqual([first.user_id, first.author.name, first.parent, first.reactions], [w.U.A, 'Pessoa A', null, []]);
  assert.deepEqual([await kinds('B'), await kinds('C'), await kinds('D')], [[], [], []], 'a plain message notifies nobody by default');
  await as('C');
  const reply = await post('meeting', MEETING, `Eu levo! ${mention('D')} traz o cabo?`, first.id);
  assert.equal(reply.parent!.id, first.id);
  assert.equal(reply.parent!.preview, 'Quem leva os controles?');
  assert.deepEqual(reply.mentioned_user_ids, [w.U.D]);
  assert.deepEqual([await kinds('A'), await kinds('D'), await kinds('B'), await kinds('C')], [['message_reply'], ['message_mention'], [], []]);
  const [toA] = await notifications('A', 'message_reply');
  assert.deepEqual([toA.actor_id, toA.payload.thread_kind, toA.payload.meeting_id, toA.payload.message_id, toA.push], [w.U.C, 'meeting', MEETING, reply.id, 'user_pending']);
  assert.equal(toA.payload.preview, 'Eu levo! @Pessoa D traz o cabo?', 'mention markup is shown as plain text');
  assert.match(toA.href, new RegExp(`/encontros/${MEETING}$`));
  await as('D');
  const thread = await page('meeting', MEETING);
  assert.deepEqual(thread.items.map(m => m.id).sort(), [first.id, reply.id].sort());
  assert.deepEqual([thread.notification_level, thread.notification_level_custom, thread.club_default_level, thread.club_id], ['replies', false, 'replies', w.CLUB]);
  assert.equal(await failure('post_thread_message($1, $2, $3)', ['meeting', MEETING, '   ']), 'message_invalid');
  assert.equal(await failure('post_thread_message($1, $2, $3)', ['meeting', MEETING, 'x'.repeat(4001)]), 'message_invalid');
  assert.equal(await failure('post_thread_message($1, $2, $3, $4)', ['meeting', MEETING, 'oi', w.id(999)]), 'message_parent_invalid');
  assert.equal(await failure('post_thread_message($1, $2, $3)', ['chat', MEETING, 'oi']), 'message_invalid');
});

step('mentions are kept only for active members: outsiders, banned people and the author are stripped', async () => {
  await as('A');
  const everyone = Object.values(w.U);
  const sent = await post('meeting', MEETING, `Oi ${mention('B')} ${mention('E')} ${mention('F')} @[Fantasma](${w.id(777)}) @[Quebrado](nao-e-uuid)`, null, everyone);
  assert.deepEqual([...sent.mentioned_user_ids].sort(), [w.U.B, w.U.C, w.U.D].sort(), 'A (author), E (banned), F/H (outsiders), G (left) are gone');
  assert.equal((await notifications('E')).length + (await notifications('F')).length + (await notifications('G')).length + (await notifications('H')).length, 0);
  assert.deepEqual(await kinds('B'), ['message_mention']);
  await as('C');
  const marked = await post('meeting', MEETING, `Valeu ${mention('A')}`);
  assert.deepEqual(marked.mentioned_user_ids, [w.U.A]);
  const edited = await call<Message>('edit_thread_message($1, $2, $3)', ['meeting', marked.id, `Valeu ${mention('B')} e ${mention('E')}`]);
  assert.deepEqual(edited.mentioned_user_ids, [w.U.B]);
  assert.notEqual(edited.edited_at, null);
  assert.deepEqual(await kinds('B'), ['message_mention'], 'still only the first one');
  assert.match((await attempt('INSERT INTO club_messages(club_id, thread_kind, thread_id, user_id, body, mentioned_user_ids) VALUES ($1, $2, $3, $4, $5, $6)',
    [w.CLUB, 'meeting', MEETING, w.U.C, 'x', everyone])).error?.message || '', /permission denied/);
});

step('notification level per thread: all, replies, mentions, muted; the club default applies otherwise', async () => {
  await as('B');
  assert.equal(await call('set_thread_notification_level($1, $2, $3)', ['meeting', MEETING, 'all']), 'all');
  await as('C');
  assert.equal(await call('set_thread_notification_level($1, $2, $3)', ['meeting', MEETING, 'mentions']), 'mentions');
  await as('D');
  assert.equal(await call('set_thread_notification_level($1, $2, $3)', ['meeting', MEETING, 'muted']), 'muted');
  assert.equal(await failure('set_thread_notification_level($1, $2, $3)', ['meeting', MEETING, 'loud']), 'message_invalid');
  assert.equal((await page('meeting', MEETING)).notification_level, 'muted');
  await as('C');
  const fromC = await post('meeting', MEETING, 'Mensagem do C');
  await as('D');
  const fromD = await post('meeting', MEETING, 'Mensagem do D');
  await asRoot();
  await db.query('DELETE FROM user_notifications WHERE user_id = ANY($1)', [Object.values(w.U)]);
  await as('A');
  await post('meeting', MEETING, `Resposta para C, citando ${mention('D')}`, fromC.id);
  assert.deepEqual([await kinds('B'), await kinds('C'), await kinds('D')], [['message_new'], [], []],
    'B hears everything; C wants mentions only, so a reply is silent; D muted even the mention');
  await as('A');
  await post('meeting', MEETING, `Agora sim ${mention('C')}`, fromD.id);
  assert.deepEqual([(await kinds('B')).length, await kinds('C'), await kinds('D')], [2, ['message_mention'], []]);
  await as('D');
  assert.equal(await call('set_thread_notification_level($1, $2, NULL)', ['meeting', MEETING]), 'replies');
  await as('A');
  await db.query("UPDATE club_settings SET default_thread_level = 'all' WHERE club_id = $1", [w.CLUB]);
  await post('meeting', MEETING, 'Aviso geral');
  assert.deepEqual(await kinds('D'), ['message_new']);
  assert.deepEqual(await kinds('C'), ['message_mention'], 'an explicit choice wins over the club default');
  await as('C');
  assert.match((await attempt("UPDATE club_settings SET default_thread_level = 'muted' WHERE club_id = $1 RETURNING 1", [w.CLUB])).rows.length === 0 ? 'blocked' : 'changed', /blocked/);
  for (const outsider of ['E', 'F', 'H'] as const) {
    await as(outsider);
    assert.equal(await failure('set_thread_notification_level($1, $2, $3)', ['meeting', MEETING, 'all']), 'Membership required', outsider);
  }
});

step('RLS: only members read a thread; blocked authors are hidden and never notify the blocker', async () => {
  await as('A');
  const message = await post('meeting', MEETING, `Olá ${mention('C')}`);
  await as('B');
  await db.query('SELECT set_thread_reaction($1, $2, $3)', ['meeting', message.id, '🔥']);
  for (const outsider of ['E', 'F', 'G', 'H'] as const) {
    await as(outsider);
    assert.equal((await rows('SELECT 1 FROM club_messages')).length, 0, outsider);
    assert.equal((await rows('SELECT 1 FROM club_message_reactions')).length, 0, outsider);
    const empty = await page('meeting', MEETING);
    assert.deepEqual([empty.items, empty.club_id], [[], null], outsider);
    assert.equal(await failure('post_thread_message($1, $2, $3)', ['meeting', MEETING, 'oi']), 'Membership required', outsider);
    assert.equal(await failure('set_thread_reaction($1, $2, $3)', ['meeting', message.id, '👍']), 'Membership required', outsider);
    assert.equal(await failure('delete_thread_message($1, $2)', ['meeting', message.id]), 'Membership required', outsider);
  }
  await as(null);
  assert.match((await failure('thread_messages($1, $2)', ['meeting', MEETING])) || '', /permission denied/);
  await as('D');
  await db.query('INSERT INTO user_blocks(user_id, blocked_user_id) VALUES ($1, $2)', [w.U.D, w.U.A]);
  assert.deepEqual((await page('meeting', MEETING)).items, []);
  await as('A');
  await post('meeting', MEETING, `Chamando ${mention('D')} e ${mention('C')}`);
  assert.deepEqual(await kinds('D'), []);
  assert.equal((await kinds('C')).length, 2);
});

step('edit, delete and react on a meeting thread', async () => {
  await as('C');
  const mine = await post('meeting', MEETING, `Vou atrasar ${mention('D')}`);
  await as('D');
  assert.equal(await failure('edit_thread_message($1, $2, $3)', ['meeting', mine.id, 'hack']), 'Action not permitted');
  assert.equal(await failure('delete_thread_message($1, $2)', ['meeting', mine.id]), 'Action not permitted');
  assert.equal(await call('set_thread_reaction($1, $2, $3)', ['meeting', mine.id, '😂']), true);
  assert.equal(await call('set_thread_reaction($1, $2, $3)', ['meeting', mine.id, '😂']), true, 'idempotent');
  await as('C');
  assert.equal(await call('set_thread_reaction($1, $2, $3)', ['meeting', mine.id, '😂']), true);
  const [seen] = (await page('meeting', MEETING)).items.filter(m => m.id === mine.id);
  assert.deepEqual(seen.reactions.map(r => [r.emoji, r.count, r.mine]), [['😂', 2, true]]);
  assert.equal(await call('set_thread_reaction($1, $2, $3, false)', ['meeting', mine.id, '😂']), false);
  assert.equal(await failure('set_thread_reaction($1, $2, $3)', ['meeting', mine.id, 'x'.repeat(33)]), 'message_invalid');
  await resetLimits();
  for (const emoji of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) await db.query('SELECT set_thread_reaction($1, $2, $3)', ['meeting', mine.id, emoji]);
  assert.equal(await failure('set_thread_reaction($1, $2, $3)', ['meeting', mine.id, '11']), 'reaction_limit_reached', '10 different emojis at most');
  assert.deepEqual(await kinds('D'), ['message_mention']);
  await as('B');
  assert.equal(await failure('delete_thread_message($1, $2)', ['meeting', mine.id]), null);
  const [gone] = (await page('meeting', MEETING)).items.filter(m => m.id === mine.id);
  assert.deepEqual([gone.body, gone.mentioned_user_ids, gone.reactions, gone.deleted_at !== null], ['', [], [], true]);
  assert.deepEqual(await kinds('D'), []);
  assert.equal((await rows("SELECT 1 FROM club_audit_events WHERE club_id = $1 AND action = 'message.delete'", [w.CLUB])).length, 1);
  await as('C');
  assert.equal(await failure('edit_thread_message($1, $2, $3)', ['meeting', mine.id, 'voltei']), 'message_not_found');
  assert.equal(await failure('post_thread_message($1, $2, $3, $4)', ['meeting', MEETING, 'resposta', mine.id]), 'message_parent_invalid');
});

step('spoiler messages: the hint is kept, replies and notifications show only the warning, edits keep or clear the flag', async () => {
  type Spoiler = Message & { spoiler: boolean; spoiler_hint: string | null; game_id: string | null; parent: (Message['parent'] & { spoiler: boolean }) | null };
  const warning = 'Comentário com spoiler · depois do capítulo 3';
  await resetLimits();
  await as('B');
  const spoiler = await call<Spoiler>('post_thread_message($1, $2, $3, NULL, NULL, true, $4)', ['meeting', MEETING, `O final é no farol ${mention('C')}`, '  depois do capítulo 3 ']);
  assert.deepEqual([spoiler.spoiler, spoiler.spoiler_hint], [true, 'depois do capítulo 3']);
  const [toC] = await notifications('C', 'message_mention');
  assert.equal(toC.payload.preview, warning, 'the notification never carries the spoiler text');
  await as('C');
  const reply = await call<Spoiler>('post_thread_message($1, $2, $3, $4)', ['meeting', MEETING, 'Não acredito', spoiler.id]);
  assert.deepEqual([reply.spoiler, reply.parent!.preview, reply.parent!.spoiler], [false, warning, true]);
  await as('B');
  const kept = await call<Spoiler>('edit_thread_message($1, $2, $3)', ['meeting', spoiler.id, 'O final é no farol']);
  assert.deepEqual([kept.spoiler, kept.spoiler_hint], [true, 'depois do capítulo 3'], 'an edit from code that does not know spoilers keeps them');
  const cleared = await call<Spoiler>('edit_thread_message($1, $2, $3, NULL, false)', ['meeting', spoiler.id, 'O final é no farol']);
  assert.deepEqual([cleared.spoiler, cleared.spoiler_hint], [false, null]);
  assert.equal(await failure('post_thread_message($1, $2, $3, NULL, NULL, true, $4)', ['meeting', MEETING, 'oi', 'x'.repeat(81)]), 'message_invalid');
  const plain = await call<Spoiler>('post_thread_message($1, $2, $3, NULL, NULL, false, $4)', ['meeting', MEETING, 'Sem spoiler', 'dica solta']);
  assert.deepEqual([plain.spoiler, plain.spoiler_hint], [false, null], 'a hint without the flag is dropped');
  assert.match((await attempt('SELECT normalized_spoiler_hint(true, $1)', ['x'])).error?.message || '', /permission denied/);

  const onCycle = await call<Spoiler>('post_thread_message($1, $2, $3, NULL, NULL, true)', ['cycle', w.CYCLE, 'Zerei e o chefe final é o irmão']);
  assert.deepEqual([onCycle.spoiler, onCycle.spoiler_hint, onCycle.game_id], [true, null, w.GAMES[0]]);
  const [row] = await rows('SELECT spoiler, spoiler_hint FROM club_comments WHERE id = $1', [onCycle.id]);
  assert.deepEqual([row.spoiler, row.spoiler_hint], [true, null], 'the cycle thread writes the club_comments spoiler columns the app reads');
  assert.equal(await failure('delete_thread_message($1, $2)', ['cycle', onCycle.id]), null);
});

step('cycle thread stays in club_comments: the RPCs and the current clients share the same rows', async () => {
  await as('C');
  const viaRpc = await post('cycle', w.CYCLE, `Comecei ontem ${mention('D')} ${mention('F')}`);
  assert.deepEqual(viaRpc.mentioned_user_ids, [w.U.D]);
  const [stored] = await rows('SELECT club_id, cycle_id, game_id, club_month, body FROM club_comments WHERE id = $1', [viaRpc.id]);
  assert.deepEqual([stored.club_id, stored.cycle_id, stored.game_id, stored.club_month], [w.CLUB, w.CYCLE, w.GAMES[0], '2026-11'], 'a normal club_comments row');
  assert.deepEqual(await kinds('D'), ['message_mention']);
  assert.match((await notifications('D', 'message_mention'))[0].href, /\/conversa$/);
  await as('D');
  const legacy = await rows<{ id: string }>(`INSERT INTO club_comments(club_id, user_id, game_id, club_month, parent_id, body)
    VALUES ($1, $2, $3, '2026-11', $4, 'Resposta do app antigo') RETURNING id`, [w.CLUB, w.U.D, w.GAMES[0], viaRpc.id]);
  assert.deepEqual(await kinds('C'), ['message_reply']);
  await as('A');
  const thread = await page('cycle', w.CYCLE);
  assert.deepEqual(thread.items.map(m => m.id).sort(), [viaRpc.id, legacy[0].id].sort());
  assert.equal(thread.items.find(m => m.id === legacy[0].id)!.parent!.name, 'Pessoa C');
  assert.equal(await call('set_thread_reaction($1, $2, $3)', ['cycle', viaRpc.id, '🎮']), true);
  assert.equal((await rows('SELECT 1 FROM comment_reactions WHERE comment_id = $1 AND user_id = $2', [viaRpc.id, w.U.A])).length, 1);
  await as('C');
  const edited = await call<Message>('edit_thread_message($1, $2, $3)', ['cycle', viaRpc.id, 'Comecei anteontem']);
  assert.deepEqual([edited.body, edited.mentioned_user_ids], ['Comecei anteontem', []]);
  await as('A');
  assert.equal(await failure('delete_thread_message($1, $2)', ['cycle', viaRpc.id]), null);
  assert.deepEqual((await page('cycle', w.CYCLE)).items, []);
  assert.deepEqual([await kinds('C'), await kinds('D')], [[], []], 'their notifications went with them');
  await as('C');
  assert.equal(await failure('post_thread_message($1, $2, $3)', ['cycle', w.OLD_CYCLE, 'oi']), 'cycle_closed');
  assert.equal(await failure('post_thread_message($1, $2, $3)', ['cycle', w.OTHER_CYCLE, 'oi']), 'Membership required');
  assert.deepEqual((await page('cycle', w.OTHER_CYCLE)).items, []);
});

step('pagination: newest first, next_before walks back', async () => {
  await asRoot();
  await db.query(`INSERT INTO club_messages(club_id, thread_kind, thread_id, user_id, body, created_at)
    SELECT $1, 'meeting', $2, $3, 'm' || n, now() - make_interval(mins => n) FROM generate_series(1, 5) n`, [w.CLUB, MEETING, w.U.A]);
  await as('B');
  const first = await page('meeting', MEETING, ', NULL, 2');
  assert.deepEqual(first.items.map(m => m.body), ['m1', 'm2']);
  const second = await call<Page>('thread_messages($1, $2, $3, 2)', ['meeting', MEETING, first.next_before]);
  assert.deepEqual(second.items.map(m => m.body), ['m3', 'm4']);
  const last = await call<Page>('thread_messages($1, $2, $3, 2)', ['meeting', MEETING, second.next_before]);
  assert.deepEqual([last.items.map(m => m.body), last.next_before], [['m5'], null]);
});

step('new cycle: in-app notice for the club (not the actor), and the cycle thread level is carried over', async () => {
  await as('C');
  await db.query('SELECT set_thread_notification_level($1, $2, $3)', ['cycle', w.CYCLE, 'muted']);
  await as('A');
  const started = await call<{ cycle_id: string }>("set_scoped_club_game($1, $2, 'next')", [w.CLUB, w.GAMES[2]]);
  for (const member of ['B', 'C', 'D'] as const) {
    const [notice] = await notifications(member, 'cycle_started');
    assert.deepEqual([notice.payload.cycle_id, notice.payload.game_title, notice.actor_id, notice.push], [started.cycle_id, 'Jogo fase 2 2', w.U.A, null], member);
    assert.match(notice.href, /\/jogo-do-mes$/);
  }
  assert.equal((await notifications('A', 'cycle_started')).length, 0);
  await as('C');
  assert.equal((await page('cycle', started.cycle_id)).notification_level, 'muted');
  await as('A');
  const change = (await rows<{ id: string }>('SELECT id FROM club_cycle_changes WHERE club_id = $1 ORDER BY created_at DESC LIMIT 1', [w.CLUB]))[0].id;
  await db.query('SELECT scoped_cycle_undo($1)', [change]);
  assert.equal((await notifications('B', 'cycle_started')).length, 0);
});

step('inbox: each person reads only their own rows and may change only read_at', async () => {
  await as('A');
  await post('meeting', MEETING, `Para ${mention('C')}`);
  await post('meeting', MEETING, `De novo ${mention('C')} e ${mention('D')}`);
  await as('C');
  const mine = await rows<{ id: string; user_id: string }>('SELECT id, user_id FROM user_notifications');
  assert.deepEqual(mine.map(n => n.user_id), [w.U.C, w.U.C]);
  assert.equal(await call('unread_notification_count()'), 2);
  assert.deepEqual(await call('unread_notification_summary()'), { total: 2, clubs: { [w.CLUB]: 2 } });
  assert.match((await attempt("UPDATE user_notifications SET payload = '{}'")).error?.message || '', /permission denied/);
  assert.match((await attempt("UPDATE user_notifications SET user_id = $1", [w.U.D])).error?.message || '', /permission denied/);
  assert.match((await attempt('DELETE FROM user_notifications')).error?.message || '', /permission denied/);
  assert.match((await attempt("INSERT INTO user_notifications(user_id, kind, href) VALUES ($1, 'message_new', '/x')", [w.U.C])).error?.message || '', /permission denied/);
  assert.equal((await rows('UPDATE user_notifications SET read_at = now() WHERE user_id = $1 RETURNING 1', [w.U.D])).length, 0, "not D's rows");
  assert.equal((await rows('UPDATE user_notifications SET read_at = now() WHERE id = $1 RETURNING 1', [mine[0].id])).length, 1, 'opening one marks it read');
  assert.equal(await call('unread_notification_count()'), 1);
  assert.equal(await call('mark_notifications_read($1)', [[mine[0].id, w.id(555)]]), 0, 'already read / not mine');
  assert.equal(await call('mark_notifications_read()'), 1, 'mark all');
  assert.equal(await call('unread_notification_count()'), 0);
  await as('D');
  assert.equal(await call('unread_notification_count()'), 1, "D's own is untouched");
  await as(null);
  assert.match((await failure('unread_notification_count()')) || '', /permission denied/);
  assert.match((await attempt('SELECT 1 FROM user_notifications')).error?.message || '', /permission denied/);
  await as('C');
  assert.match((await failure("notify_users($1, $2, 'message_new', NULL, '{}', '/x')", [[w.U.D], w.CLUB])) || '', /permission denied/);
});

step('push jobs: one per notified person in the outbox, claimed by the service role, cancelled when moot', async () => {
  await asRoot();
  await db.query('UPDATE account_preferences SET push_enabled = false WHERE user_id = $1', [w.U.B]);
  await as('A');
  await post('meeting', MEETING, `Atenção ${mention('B')} ${mention('C')} ${mention('D')}`);
  assert.deepEqual([(await notifications('B'))[0].push, (await notifications('C'))[0].push, (await notifications('D'))[0].push], [null, 'user_pending', 'user_pending'],
    'B turned push off: in-app only');
  await as('C');
  await db.query('SELECT mark_notifications_read()');
  assert.match((await failure('claim_user_push_jobs()')) || '', /permission denied/);
  await asService();
  const jobs = await rows<{ job_id: string; recipient_user_id: string; message: Record<string, string>; attempt: number }>('SELECT * FROM claim_user_push_jobs(10)');
  assert.deepEqual(jobs.map(j => j.recipient_user_id), [w.U.D], 'C already read it, so only D is pushed');
  assert.match(jobs[0].message.title, /^Pessoa A mencionou você · Clube Fase 2$/);
  assert.equal(jobs[0].message.body, 'Abra a conversa para ver.', 'the message text never goes to a lock screen');
  assert.match(jobs[0].message.url, new RegExp(`/encontros/${MEETING}$`));
  assert.equal((await notifications('C'))[0].push, 'cancelled');
  await asService();
  assert.deepEqual(await rows('SELECT * FROM claim_user_push_jobs(10)'), [], 'leased');
  assert.equal(await call('complete_user_push_job($1, false, $2)', [jobs[0].job_id, 'network']), 'user_retry');
  await asRoot();
  await db.query('UPDATE notification_outbox SET available_at = now() WHERE id = $1', [jobs[0].job_id]);
  await asService();
  const retried = await rows<{ job_id: string; attempt: number }>('SELECT * FROM claim_user_push_jobs(10)');
  assert.deepEqual(retried.map(j => [j.job_id, j.attempt]), [[jobs[0].job_id, 2]]);
  assert.equal(await call('complete_user_push_job($1, true)', [jobs[0].job_id]), 'sent');
  await asRoot();
  assert.equal((await rows("SELECT 1 FROM notification_outbox WHERE recipient_user_id IS NOT NULL AND state IN ('pending', 'retryable_failure', 'sending')")).length, 0);
});
