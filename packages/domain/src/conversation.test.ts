import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendMessage,
  composeBody,
  conversationPreview,
  decomposeBody,
  emptyThread,
  isPendingMessage,
  dropMessage,
  mergeLatestPage,
  mergeMessages,
  messagesBeyondPage,
  messagePreviewText,
  optimisticMessage,
  patchMessage,
  prependOlderPage,
  previewText,
  removeMessage,
  sameSpoiler,
  settleMessage,
  spoilerHint,
  threadDayGroups,
  withReaction,
  type ThreadState,
} from './conversation';
import { spoilerNotificationLabel, spoilerTagLabel } from './labels';
import type { ThreadMessage, ThreadMessagesPage } from './notifications';

const ANA = '11111111-1111-4111-8111-111111111111';
const BRUNO = '22222222-2222-4222-8222-222222222222';
const BRUNA = '33333333-3333-4333-8333-333333333333';

function message(id: string, created_at: string, overrides: Partial<ThreadMessage> = {}): ThreadMessage {
  const user_id = overrides.user_id ?? ANA;
  return {
    id,
    thread_kind: 'cycle',
    thread_id: 'cycle-1',
    club_id: 'club-1',
    user_id,
    parent_id: null,
    body: `mensagem ${id}`,
    mentioned_user_ids: [],
    created_at,
    edited_at: null,
    deleted_at: null,
    spoiler: false,
    spoiler_hint: null,
    author: { id: user_id, name: user_id === ANA ? 'Ana Souza' : 'Bruno Lima', avatar_url: null },
    parent: null,
    reactions: [],
    ...overrides,
  };
}

function page(items: ThreadMessage[], next_before: string | null): ThreadMessagesPage {
  return {
    items,
    next_before,
    club_id: 'club-1',
    notification_level: 'all',
    notification_level_custom: true,
    club_default_level: 'replies',
  };
}

function state(messages: ThreadMessage[], nextBefore: string | null = null): ThreadState {
  const saved = messages.filter(item => !isPendingMessage(item));
  return { ...emptyThread(), messages, nextBefore, syncedAt: saved[saved.length - 1]?.created_at ?? null };
}

test('the first page arrives newest first and is shown oldest first, with the thread settings', () => {
  const merged = mergeLatestPage(undefined, page([message('b', '2026-12-02T10:00:00Z'), message('a', '2026-12-01T10:00:00Z')], 'cursor-a'));
  assert.deepEqual(merged.messages.map(item => item.id), ['a', 'b']);
  assert.equal(merged.nextBefore, 'cursor-a');
  assert.deepEqual([merged.level, merged.levelCustom, merged.clubDefault], ['all', true, 'replies']);
});

test('a refreshed latest page keeps older loaded messages and drops pending copies that were saved', () => {
  const older = message('old', '2026-11-20T10:00:00Z');
  const kept = message('a', '2026-12-01T10:00:00Z');
  const sent = optimisticMessage({ uuid: 'one', now: new Date('2026-12-03T10:00:00Z'), kind: 'cycle', threadId: 'cycle-1', clubId: 'club-1',
    author: kept.author, body: 'oi', mentionIds: [], parent: null });
  const stillSending = optimisticMessage({ uuid: 'two', now: new Date('2026-12-03T10:01:00Z'), kind: 'cycle', threadId: 'cycle-1', clubId: 'club-1',
    author: kept.author, body: 'tudo bem?', mentionIds: [], parent: null });
  const current = state([older, kept, sent, stillSending], 'cursor-old');
  const saved = message('saved', '2026-12-03T10:00:01Z', { body: 'oi' });
  const merged = mergeLatestPage(current, page([saved, kept], 'cursor-a'));
  assert.deepEqual(merged.messages.map(item => item.id), ['old', 'a', 'saved', stillSending.id]);
  assert.equal(merged.nextBefore, 'cursor-old', 'older history stays paginated from where it was');
});

test('a latest page that reaches the start of the thread replaces everything not pending', () => {
  const current = state([message('gone', '2026-11-20T10:00:00Z'), message('a', '2026-12-01T10:00:00Z')], 'cursor-old');
  const merged = mergeLatestPage(current, page([message('a', '2026-12-01T10:00:00Z')], null));
  assert.deepEqual(merged.messages.map(item => item.id), ['a']);
  assert.equal(merged.nextBefore, null);
});

test('an older page is prepended without duplicates', () => {
  const current = state([message('b', '2026-12-02T10:00:00Z')], 'cursor-b');
  const older = prependOlderPage(current, page([message('b', '2026-12-02T10:00:00Z'), message('a', '2026-12-01T10:00:00Z')], null));
  assert.deepEqual(older.messages.map(item => item.id), ['a', 'b']);
  assert.equal(older.nextBefore, null);
});

test('an optimistic reply carries a trimmed spoiler hint and a plain-text or veiled parent preview', () => {
  const parent = message('p', '2026-12-01T10:00:00Z', { body: `fala @[Bruno Lima](${BRUNO}) ${'x'.repeat(200)}` });
  const reply = optimisticMessage({ uuid: 'abc', now: new Date('2026-12-01T11:00:00Z'), kind: 'meeting', threadId: 'm-1', clubId: 'club-1',
    author: parent.author, body: 'resposta', mentionIds: [BRUNO], parent, spoiler: { hint: '  final  ' } });
  assert.equal(reply.id, 'optimistic-abc');
  assert.equal(isPendingMessage(reply), true);
  assert.equal(reply.created_at, '2026-12-01T11:00:00.000Z');
  assert.equal(reply.spoiler, true);
  assert.equal(reply.spoiler_hint, 'final');
  assert.equal(reply.parent?.preview.length, 140);
  assert.ok(reply.parent?.preview.startsWith('fala @Bruno Lima '));
  const veiled = optimisticMessage({ uuid: 'def', kind: 'cycle', threadId: 'cycle-1', clubId: 'club-1', author: parent.author, body: 'ok',
    mentionIds: [], parent: { ...parent, spoiler: true, spoiler_hint: 'chefe final' } });
  assert.equal(veiled.parent?.preview, spoilerNotificationLabel('chefe final'));
  assert.equal(veiled.spoiler, false);
  assert.equal(veiled.spoiler_hint, null);
  assert.equal(isPendingMessage(message('real', '2026-12-01T10:00:00Z')), false);
});

test('append ignores a known id and settling drops the pending copy when the saved one already arrived', () => {
  const pending = message('optimistic-1', '2026-12-01T10:00:00Z');
  const saved = message('saved', '2026-12-01T10:00:00Z');
  const base = state([pending]);
  assert.equal(appendMessage(base, pending), base);
  assert.deepEqual(ids(settleMessage(base, pending.id, saved)), ['saved']);
  assert.deepEqual(ids(settleMessage(state([saved, pending]), pending.id, saved)), ['saved']);
  assert.equal(patchMessage(base, 'optimistic-1', item => ({ ...item, body: 'editado' })).messages[0].body, 'editado');
});

test('removing a cycle message removes its whole reply chain; a meeting message becomes a tombstone', () => {
  const root = message('root', '2026-12-01T10:00:00Z');
  const reply = message('reply', '2026-12-01T10:01:00Z', { parent_id: 'root' });
  const nested = message('nested', '2026-12-01T10:02:00Z', { parent_id: 'reply' });
  const other = message('other', '2026-12-01T10:03:00Z');
  const thread = state([nested, root, reply, other]);
  assert.deepEqual(removeMessage(thread, 'cycle', 'root').messages.map(item => item.id), ['other']);
  const now = new Date('2026-12-05T12:00:00Z');
  const tombstone = removeMessage(state([{ ...root, reactions: [{ emoji: '👍', count: 1, mine: true, user_ids: [ANA] }] }, reply]), 'meeting', 'root', now);
  assert.deepEqual(tombstone.messages.map(item => item.id), ['root', 'reply']);
  assert.equal(tombstone.messages[0].body, '');
  assert.deepEqual(tombstone.messages[0].reactions, []);
  assert.equal(tombstone.messages[0].deleted_at, '2026-12-05T12:00:00.000Z');
  const pendingMeeting = removeMessage(state([message('optimistic-9', '2026-12-01T10:00:00Z')]), 'meeting', 'optimistic-9');
  assert.deepEqual(pendingMeeting.messages, [], 'an unsent meeting message simply disappears');
});

test('reactions toggle per user and disappear at zero', () => {
  const plain = message('m', '2026-12-01T10:00:00Z');
  const one = withReaction(plain, '🔥', ANA, true);
  assert.deepEqual(one.reactions, [{ emoji: '🔥', user_ids: [ANA], count: 1, mine: true }]);
  const two = withReaction(one, '🔥', BRUNO, true);
  assert.deepEqual(two.reactions[0].user_ids, [ANA, BRUNO]);
  assert.equal(withReaction(two, '🔥', ANA, true).reactions[0].count, 2, 'reacting twice does not double count');
  assert.deepEqual(withReaction(one, '🔥', ANA, false).reactions, []);
});

test('composing turns @names into mention markup, longest name first, only at word ends', () => {
  const picked = [{ id: BRUNO, name: 'Bruno' }, { id: BRUNA, name: 'Bruno Lima' }, { id: BRUNO, name: 'Bruno' }];
  const composed = composeBody('  oi @Bruno Lima e @Bruno, e @Brunoso  ', picked);
  assert.equal(composed.body, `oi @[Bruno Lima](${BRUNA}) e @[Bruno](${BRUNO}), e @Brunoso`);
  assert.deepEqual(composed.mentionIds, [BRUNA, BRUNO]);
  assert.deepEqual(decomposeBody(composed.body, [BRUNO]), { text: 'oi @Bruno Lima e @Bruno, e @Brunoso', picked: [{ id: BRUNO, name: 'Bruno' }] });
});

test('previews flatten mentions and whitespace, truncate with an ellipsis, and veil spoilers', () => {
  assert.equal(previewText(`  oi\n\n@[Ana](${ANA})  `), 'oi @Ana');
  assert.equal(previewText('abcdef', 5), 'abcd…');
  assert.equal(previewText('abcde', 5), 'abcde');
  assert.equal(messagePreviewText({ body: 'o vilão morre', spoiler: true, spoiler_hint: 'final' }, 80), spoilerTagLabel('final'));
  assert.equal(messagePreviewText({ body: 'sem spoiler', spoiler: false, spoiler_hint: null }), 'sem spoiler');
});

test('spoiler equality compares presence and the trimmed hint', () => {
  assert.equal(spoilerHint({ hint: '   ' }), null);
  assert.equal(spoilerHint(null), null);
  assert.equal(sameSpoiler({ spoiler: true, spoiler_hint: 'final' }, { hint: ' final ' }), true);
  assert.equal(sameSpoiler({ spoiler: true, spoiler_hint: null }, null), false);
  assert.equal(sameSpoiler({ spoiler: false, spoiler_hint: null }, null), true);
  assert.equal(sameSpoiler({}, { hint: null }), false);
});

test('messages group by author run and mark the first group of each local day', () => {
  const groups = threadDayGroups([
    message('1', '2026-12-01T13:00:00'),
    message('2', '2026-12-01T13:05:00'),
    message('3', '2026-12-01T14:00:00', { user_id: BRUNO }),
    message('4', '2026-12-02T09:00:00', { user_id: BRUNO }),
  ]);
  assert.deepEqual(groups.map(group => [group.items.map(item => item.id), group.newDay]), [
    [['1', '2'], true],
    [['3'], false],
    [['4'], true],
  ]);
  assert.deepEqual(threadDayGroups([]), []);
});

test('the conversation card previews the last three messages that are not deleted', () => {
  const messages = ['a', 'b', 'c', 'd', 'e'].map((id, index) =>
    message(id, `2026-12-01T10:0${index}:00Z`, { deleted_at: id === 'e' ? '2026-12-01T11:00:00Z' : null }));
  assert.deepEqual(conversationPreview(messages).map(item => item.id), ['b', 'c', 'd']);
  assert.deepEqual(conversationPreview(messages, 0), []);
  assert.deepEqual(conversationPreview([]), []);
});

const ids = (thread: ThreadState) => thread.messages.map(item => item.id);
const sent = (uuid: string, body: string) => optimisticMessage({ uuid, now: new Date('2020-01-01T00:00:00Z'), kind: 'cycle', threadId: 'cycle-1', clubId: 'club-1',
  author: message('x', '2026-12-01T10:00:00Z').author, body, mentionIds: [], parent: null });

test('messages read by id land in server order, whatever order they arrive in, and twice changes nothing', () => {
  const a = message('a', '2026-12-01T10:00:00.1+00:00');
  const b = message('b', '2026-12-01T10:00:00.100002+00:00');
  const c = message('c', '2026-12-01T10:00:00.100002+00:00');
  const d = message('d', '2026-12-01T10:00:00.10001+00:00');
  const base = state([a, sent('1', 'enviando')]);
  const merged = mergeMessages(mergeMessages(base, [d]), [c, b]);
  assert.deepEqual(ids(merged), ['a', 'b', 'c', 'd', 'optimistic-1']);
  assert.deepEqual(ids(mergeMessages(merged, [b, d])), ids(merged));
});

test('a message read by id replaces the loaded copy and leaves the others untouched', () => {
  const a = message('a', '2026-12-01T10:00:00Z');
  const b = message('b', '2026-12-01T10:01:00Z');
  const edited = { ...b, body: 'editada', edited_at: '2026-12-01T10:05:00Z' };
  const merged = mergeMessages(state([a, b]), [edited]);
  assert.deepEqual(merged.messages, [a, edited]);
  assert.equal(merged.messages[0], a);
});

test('an old message outside the loaded history is not shown out of place', () => {
  const recent = message('recent', '2026-12-01T10:00:00Z');
  const old = message('old', '2026-11-01T10:00:00Z');
  assert.deepEqual(ids(mergeMessages(state([recent], 'cursor'), [old])), ['recent']);
  assert.deepEqual(ids(mergeMessages(state([recent], null), [old])), ['old', 'recent']);
});

test('an arriving copy of a sent message takes one pending copy, never both of two equal ones', () => {
  const saved = message('saved', '2026-12-01T10:01:00Z', { body: 'oi' });
  const merged = mergeMessages(state([sent('1', 'oi'), sent('2', 'oi')]), [saved]);
  assert.deepEqual(ids(merged), ['saved', 'optimistic-2']);
});

test('a sent message settles in server order, even when its pending copy is already gone', () => {
  const later = message('later', '2026-12-01T10:02:00Z');
  const saved = message('saved', '2026-12-01T10:01:00Z', { body: 'oi' });
  const pending = sent('1', 'oi');
  assert.deepEqual(ids(settleMessage(state([later, pending]), pending.id, saved)), ['saved', 'later']);
  assert.deepEqual(ids(settleMessage(state([later]), pending.id, saved)), ['saved', 'later']);
  assert.deepEqual(ids(settleMessage(state([saved, later, pending]), pending.id, saved)), ['saved', 'later']);
});

test('a deleted cycle message never comes back from a read that started before, nor do its replies', () => {
  const root = message('root', '2026-12-01T10:00:00Z');
  const reply = message('reply', '2026-12-01T10:01:00Z', { parent_id: 'root' });
  const nested = message('nested', '2026-12-01T10:02:00Z', { parent_id: 'reply' });
  const other = message('other', '2026-12-01T10:03:00Z');
  const deleted = removeMessage(state([root, other]), 'cycle', 'root');
  assert.deepEqual(ids(mergeMessages(deleted, [root, reply, nested])), ['other']);
  assert.deepEqual(ids(mergeLatestPage(deleted, page([other, nested, reply, root], null))), ['other']);
  assert.deepEqual(ids(prependOlderPage({ ...deleted, nextBefore: 'c' }, page([nested, reply, root], null))), ['other']);
});

test('a message this person can no longer read leaves alone, without taking the replies', () => {
  const root = message('root', '2026-12-01T10:00:00Z');
  const reply = message('reply', '2026-12-01T10:01:00Z', { parent_id: 'root' });
  assert.deepEqual(ids(dropMessage(state([root, reply]), 'root')), ['reply']);
});

test('after a long gap the page replaces history it does not connect to, so no hole is hidden', () => {
  const before = message('before', '2026-12-01T10:00:00Z');
  const island = message('island', '2026-12-01T12:00:00Z');
  const current = { ...state([before], 'cursor-old'), syncedAt: before.created_at };
  const withIsland = settleMessage(current, 'optimistic-9', island);
  const latest = page([message('z', '2026-12-01T13:00:00Z'), message('y', '2026-12-01T12:30:00Z')], 'cursor-y');
  const merged = mergeLatestPage(withIsland, latest);
  assert.deepEqual(ids(merged), ['y', 'z']);
  assert.equal(merged.nextBefore, 'cursor-y');
});

test('older loaded messages are refreshed with the page: edited ones change and missing ones leave', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((id, day) => message(id, `2026-12-0${day + 1}T10:00:00Z`));
  const current = { ...state([a, b, c], 'cursor-old'), syncedAt: c.created_at };
  const latest = page([c], 'cursor-c');
  assert.deepEqual(messagesBeyondPage(current, latest).map(item => item.id), ['a', 'b']);
  const edited = { ...b, body: 'editada' };
  const merged = mergeLatestPage(current, latest, { asked: ['a', 'b'], items: [edited] });
  assert.deepEqual(merged.messages, [edited, c]);
  assert.equal(merged.nextBefore, 'cursor-old');
});
