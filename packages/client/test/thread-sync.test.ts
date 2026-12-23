import assert from 'node:assert/strict';
import test, { mock, type TestContext } from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { focusManager, QueryObserver } from '@tanstack/react-query';
import type { ThreadChange } from '@clube-do-jogo/data';
import {
  patchMessage,
  prependOlderPage,
  THREAD_PAGE_SIZE,
  withReaction,
  type ThreadMessage,
  type ThreadMessagesPage,
  type ThreadState,
} from '@clube-do-jogo/domain';
import { createQueryClient, writeQuery } from '../src/query-cache';
import { createThreadSync, shareThreadSync, THREAD_SYNC_GAP_MS } from '../src/thread-sync';
import { readLatest, rereadThreads, THREAD_QUERY } from '../src/threads';

const threadKey = ['club', 1, 'ana', 'k1', 'thread', 'cycle', 't1'] as const;
const at = (second: number) => new Date(Date.UTC(2026, 11, 22, 12, 0, second)).toISOString();

function message(id: string, second: number, more: Partial<ThreadMessage> = {}): ThreadMessage {
  return {
    id, thread_kind: 'cycle', thread_id: 't1', club_id: 'k1', user_id: 'bia', parent_id: null, body: `texto ${id}`, mentioned_user_ids: [], created_at: at(second),
    edited_at: null, deleted_at: null, spoiler: false, spoiler_hint: null, author: { id: 'bia', name: 'Bia', avatar_url: null }, parent: null, reactions: [], ...more,
  };
}

class Server {
  rows: ThreadMessage[] = [];
  readonly blocked = new Set<string>();
  readonly pageReads: Array<string | null> = [];
  readonly idReads: string[][] = [];
  hold = false;
  fail: Error | null = null;
  readonly waiting: Array<() => void> = [];

  constructor(count: number) {
    for (let index = 1; index <= count; index += 1) this.rows.push(message(`m${index}`, index));
  }

  private visible(): ThreadMessage[] {
    return this.rows.filter(row => !this.blocked.has(row.user_id)).map((row) => {
      const parent = this.rows.find(item => item.id === row.parent_id && !this.blocked.has(item.user_id));
      return structuredClone({ ...row, parent: parent ? { id: parent.id, user_id: parent.user_id, name: 'Bia', preview: parent.body, deleted: Boolean(parent.deleted_at) } : null });
    });
  }

  item(id: string): ThreadMessage {
    return this.visible().find(row => row.id === id)!;
  }

  private async answer<T>(value: T): Promise<T> {
    if (this.hold) await new Promise<void>(resolve => this.waiting.push(resolve));
    if (this.fail) throw this.fail;
    return value;
  }

  page(before: string | null = null): Promise<ThreadMessagesPage> {
    this.pageReads.push(before);
    const items = this.visible().filter(row => !before || row.created_at < before).reverse().slice(0, THREAD_PAGE_SIZE);
    return this.answer({ items, next_before: items.length === THREAD_PAGE_SIZE ? items[items.length - 1].created_at : null, club_id: 'k1',
      notification_level: 'replies', notification_level_custom: false, club_default_level: 'replies' });
  }

  byId(ids: readonly string[]): Promise<ThreadMessage[]> {
    this.idReads.push([...ids]);
    return this.answer(this.visible().filter(row => ids.includes(row.id)));
  }

  change(id: string, more: Partial<ThreadMessage>) {
    this.rows = this.rows.map(row => (row.id === id ? { ...row, ...more } : row));
  }

  async release() {
    for (const go of this.waiting.splice(0)) go();
    await flush();
  }
}

async function flush() {
  for (let turn = 0; turn < 6; turn += 1) await settle();
}

const posted = (id: string): ThreadChange => ({ eventType: 'INSERT', table: 'club_comments', new: { id }, old: {} });
const carried = (item: ThreadMessage): ThreadChange => ({ ...posted(item.id), message: structuredClone(item) });
const changed = (id: string): ThreadChange => ({ eventType: 'UPDATE', table: 'club_comments', new: { id }, old: {} });
const removed = (id: string): ThreadChange => ({ eventType: 'DELETE', table: 'club_comments', new: {}, old: { id } });
const reacted = (id: string, table = 'comment_reactions'): ThreadChange => ({ eventType: 'INSERT', table, new: { id: 'r', comment_id: id }, old: {} });

async function open(t: TestContext, count = 3, hold = false, connected = true) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2026, 11, 22, 13) });
  t.after(() => mock.timers.reset());
  const server = new Server(count);
  server.hold = hold;
  const queryClient = createQueryClient();
  const read = () => queryClient.getQueryData<ThreadState>(threadKey);
  const observer = new QueryObserver<ThreadState, Error>(queryClient, {
    queryKey: threadKey,
    ...THREAD_QUERY,
    queryFn: () => readLatest(read, () => server.page(), ids => server.byId(ids)),
  });
  t.after(observer.subscribe(() => undefined));
  t.after(() => queryClient.clear());
  let emit: (change: ThreadChange) => void = () => undefined;
  let status: (status: string) => void = () => undefined;
  const sync = createThreadSync({
    queryClient,
    queryKey: threadKey,
    read: ids => server.byId(ids),
    subscribe: (onChange, onStatus) => {
      emit = onChange;
      status = onStatus;
      if (connected) onStatus('SUBSCRIBED');
      return () => undefined;
    },
  });
  t.after(() => sync.stop());
  await flush();
  const tick = async (ms = THREAD_SYNC_GAP_MS) => {
    mock.timers.tick(ms);
    await flush();
  };
  const shown = () => read()?.messages.map(item => item.id) ?? [];
  const settled = async () => {
    for (let turn = 0; turn < 6; turn += 1) await tick();
    const fresh = await new Server(0).page.call(server);
    assert.deepEqual(read()?.messages.slice(-THREAD_PAGE_SIZE), [...fresh.items].reverse(), 'the client equals the server');
    server.pageReads.pop();
  };
  return { server, queryClient, sync, read, emit: (change: ThreadChange) => emit(change), status: (value: string) => status(value), tick, shown, settled };
}

test('a new message is read alone, not with the whole page', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('new', 10, { mentioned_user_ids: ['ana'], spoiler: true, spoiler_hint: 'final' }));
  live.emit(posted('new'));
  await live.tick();
  assert.deepEqual(live.server.idReads, [['new']]);
  assert.equal(live.server.pageReads.length, 1);
  const arrived = live.read()?.messages.at(-1);
  assert.deepEqual([arrived?.id, arrived?.mentioned_user_ids, arrived?.spoiler, arrived?.spoiler_hint], ['new', ['ana'], true, 'final']);
  await live.settled();
});

test('a message this device already saved is not read again', async (t) => {
  const live = await open(t);
  live.emit(posted('m3'));
  await live.tick();
  assert.deepEqual(live.server.idReads, []);
});

test('the first event after a quiet moment is read at once and the ones right behind it share the next read', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('n1', 10));
  live.emit(posted('n1'));
  await live.tick(0);
  assert.deepEqual(live.shown().at(-1), 'n1');
  live.server.rows.push(message('n2', 11), message('n3', 12));
  live.emit(posted('n2'));
  live.emit(posted('n3'));
  await live.tick(THREAD_SYNC_GAP_MS - 1);
  assert.equal(live.server.idReads.length, 1);
  await live.tick(1);
  assert.deepEqual(live.server.idReads, [['n1'], ['n2', 'n3']]);
});

test('repeated events in a burst become one read of what changed', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('n1', 10), message('n2', 11));
  for (const change of [posted('n2'), posted('n1'), posted('n2'), reacted('m1'), reacted('m1')]) live.emit(change);
  await live.tick();
  assert.deepEqual(live.server.idReads.map(ids => [...ids].sort()), [['m1', 'n1', 'n2']]);
  assert.deepEqual(live.shown(), ['m1', 'm2', 'm3', 'n1', 'n2']);
  live.emit(posted('n1'));
  await live.tick();
  assert.equal(live.server.idReads.length, 1);
  await live.settled();
});

test('a reaction in another thread of the club reads nothing', async (t) => {
  const live = await open(t);
  live.emit(reacted('elsewhere'));
  await live.tick();
  assert.deepEqual([live.server.idReads.length, live.server.pageReads.length], [0, 1]);
});

test('a reaction whose event lacks the message reads the page again', async (t) => {
  const live = await open(t);
  live.server.change('m2', { reactions: [{ emoji: '🔥', count: 1, mine: false, user_ids: ['bia'] }] });
  live.emit({ eventType: 'DELETE', table: 'comment_reactions', new: {}, old: { id: 'r1' } });
  await live.tick();
  assert.equal(live.server.pageReads.length, 2);
  await live.settled();
});

test('an edited message also refreshes the replies that quote it', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('reply', 10, { parent_id: 'm1' }));
  live.emit(posted('reply'));
  await live.tick();
  live.server.change('m1', { body: 'editada', edited_at: at(20) });
  live.emit(changed('m1'));
  await live.tick();
  assert.deepEqual(live.server.idReads.at(-1), ['m1', 'reply']);
  assert.equal(live.read()?.messages.at(-1)?.parent?.preview, 'editada');
  await live.settled();
});

test('a deleted message and its replies leave at once, without a read', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('reply', 10, { parent_id: 'm2' }));
  live.emit(posted('reply'));
  await live.tick();
  live.server.rows = live.server.rows.filter(row => row.id !== 'm2' && row.id !== 'reply');
  live.emit(removed('m2'));
  assert.deepEqual(live.shown(), ['m1', 'm3']);
  await live.tick();
  assert.equal(live.server.idReads.length, 1);
  await live.settled();
});

test('a deletion that overtakes the message, or a read of it, wins', async (t) => {
  const live = await open(t);
  live.emit(removed('early'));
  live.server.rows.push(message('early', 10), message('late', 11));
  live.server.hold = true;
  live.emit(posted('early'));
  live.emit(posted('late'));
  await live.tick();
  live.server.rows = live.server.rows.filter(row => row.id !== 'early' && row.id !== 'late');
  live.emit(removed('late'));
  live.server.hold = false;
  await live.server.release();
  assert.deepEqual(live.shown(), ['m1', 'm2', 'm3']);
  await live.settled();
});

test('a deleted meeting message stays as deleted and its quotes say so', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('reply', 10, { parent_id: 'm1' }));
  live.emit(posted('reply'));
  await live.tick();
  live.server.change('m1', { body: '', deleted_at: at(20) });
  live.emit({ eventType: 'UPDATE', table: 'club_messages', new: { id: 'm1' }, old: {} });
  await live.tick();
  assert.equal(live.read()?.messages[0].deleted_at, at(20));
  assert.equal(live.read()?.messages.at(-1)?.parent?.deleted, true);
});

test('an edit that lands during a read is read again', async (t) => {
  const live = await open(t);
  live.server.hold = true;
  live.server.change('m1', { body: 'primeira' });
  live.emit(changed('m1'));
  await live.tick();
  live.server.change('m1', { body: 'segunda' });
  live.emit(changed('m1'));
  live.server.hold = false;
  await live.server.release();
  assert.equal(live.read()?.messages[0].body, 'primeira');
  await live.settled();
  assert.equal(live.read()?.messages[0].body, 'segunda');
});

test('a message from a blocked person never appears, and one blocked later leaves with its quotes', async (t) => {
  const live = await open(t);
  live.server.blocked.add('caio');
  live.server.rows.push(message('hidden', 10, { user_id: 'caio' }));
  live.emit(posted('hidden'));
  await live.tick();
  assert.deepEqual(live.shown(), ['m1', 'm2', 'm3']);
  assert.equal(live.server.pageReads.length, 1);

  live.server.rows.push(message('duda', 11, { user_id: 'duda' }), message('quote', 12, { parent_id: 'duda' }));
  live.emit(posted('duda'));
  live.emit(posted('quote'));
  await live.tick();
  live.server.blocked.add('duda');
  live.emit(reacted('duda'));
  await live.settled();
  assert.deepEqual(live.shown(), ['m1', 'm2', 'm3', 'quote']);
  assert.equal(live.read()?.messages.at(-1)?.parent, null);
});

test('reconnecting reads the page and every older loaded message, so missed changes all land', async (t) => {
  const live = await open(t, 120);
  const cursor = live.read()!.nextBefore!;
  await live.sync.whilePaused(async () => {
    const older = await live.server.page(cursor);
    live.queryClient.setQueryData<ThreadState>(threadKey, state => state && prependOlderPage(state, older, cursor));
  });
  assert.equal(live.shown().length, 100);
  live.status('CHANNEL_ERROR');
  live.server.change('m30', { body: 'editada na queda' });
  live.server.rows = live.server.rows.filter(row => row.id !== 'm31' && row.id !== 'm110');
  live.server.rows.push(message('missed', 200));
  live.status('SUBSCRIBED');
  await live.settled();
  const oldest = live.read()!.messages[0].id;
  const expected = live.server.rows.slice(live.server.rows.findIndex(row => row.id === oldest));
  assert.deepEqual(live.read()?.messages, expected);
  assert.equal(live.read()?.messages.find(item => item.id === 'm30')?.body, 'editada na queda');
});

test('after missing more than a page, history without the hole is what stays', async (t) => {
  const live = await open(t, 60);
  live.status('CLOSED');
  for (let index = 0; index < 70; index += 1) live.server.rows.push(message(`gap${index}`, 100 + index));
  live.status('SUBSCRIBED');
  await live.settled();
  assert.equal(live.shown().length, THREAD_PAGE_SIZE);
  assert.equal(live.shown()[0], 'gap20');
  assert.equal(live.read()?.nextBefore, at(120));
});

test('events that arrive while the app is hidden wait and are read together on return', async (t) => {
  t.after(() => focusManager.setFocused(undefined));
  const live = await open(t);
  focusManager.setFocused(false);
  live.server.rows.push(message('n1', 10), message('n2', 11));
  live.emit(posted('n1'));
  live.emit(posted('n2'));
  await live.tick(60_000);
  assert.equal(live.server.idReads.length, 0);
  focusManager.setFocused(true);
  await live.tick();
  assert.deepEqual(live.server.idReads, [['n1', 'n2']]);
  await live.settled();
});

test('a read never undoes a reaction this person is still sending', async (t) => {
  const live = await open(t);
  live.server.hold = true;
  live.server.change('m1', { body: 'editada' });
  live.emit(changed('m1'));
  await live.tick();
  let save: () => void = () => undefined;
  writeQuery<ThreadState>(live.queryClient, threadKey, state => patchMessage(state!, 'm1', item => withReaction(item, '🔥', 'ana', true)));
  const saving = live.sync.whileWriting('m1', () => new Promise<void>((resolve) => { save = resolve; }));
  live.server.hold = false;
  await live.server.release();
  await live.tick();
  assert.equal(live.read()?.messages[0].reactions.length, 1);
  live.server.change('m1', { reactions: [{ emoji: '🔥', count: 1, mine: true, user_ids: ['ana'] }] });
  save();
  await saving;
  await live.settled();
  assert.equal(live.read()?.messages[0].body, 'editada');
});

test('a read that started before a write already saved is thrown away and made again', async (t) => {
  const live = await open(t);
  live.server.hold = true;
  live.emit(reacted('m1'));
  await live.tick();
  const reactions = [{ emoji: '🔥', count: 1, mine: true, user_ids: ['ana'] }];
  writeQuery<ThreadState>(live.queryClient, threadKey, state => patchMessage(state!, 'm1', item => withReaction(item, '🔥', 'ana', true)));
  await live.sync.whileWriting('m1', async () => live.server.change('m1', { reactions }));
  live.server.hold = false;
  await live.server.release();
  assert.equal(live.read()?.messages[0].reactions.length, 1);
  await live.settled();
  assert.equal(live.server.idReads.length, 2);
});

test('a failed read keeps what it owed for the next event, and an overloaded server gets a long pause', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('n1', 10), message('n2', 11));
  live.server.fail = new Error('503 overloaded');
  live.emit(posted('n1'));
  await live.tick();
  await live.tick(20_000);
  assert.equal(live.server.idReads.length, 1);
  live.server.fail = null;
  live.emit(posted('n2'));
  await live.tick();
  assert.deepEqual(live.shown(), ['m1', 'm2', 'm3', 'n1', 'n2']);
});

test('an event during a slow first load adds one more read once that load settles, never a second one beside it', async (t) => {
  const live = await open(t, 1, true);
  assert.equal(live.server.waiting.length, 1);
  live.server.rows.push(message('n1', 10));
  live.emit(posted('n1'));
  await live.tick();
  assert.equal(live.server.pageReads.length, 1);
  live.server.hold = false;
  await live.server.release();
  assert.deepEqual(live.shown(), ['m1', 'n1']);
  assert.equal(live.server.pageReads.length, 1);
  assert.deepEqual(live.server.idReads, [['n1']]);
  await live.settled();
});

test('any order and repetition of events ends equal to the server', async (t) => {
  let seed = 7;
  const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
  const live = await open(t, 20);
  for (let round = 0; round < 40; round += 1) {
    const events: ThreadChange[] = [];
    for (let step = 0; step < 6; step += 1) {
      const target = live.server.rows[random(live.server.rows.length)];
      const kind = random(4);
      if (kind === 0) {
        const id = `r${round}-${step}`;
        live.server.rows.push(message(id, 100 + round * 10 + step, { parent_id: random(2) ? target.id : null }));
        events.push(random(3) ? carried(live.server.item(id)) : posted(id));
      } else if (kind === 1) {
        live.server.change(target.id, { body: `v${round}-${step}`, edited_at: at(1000 + round) });
        events.push(changed(target.id));
      } else if (kind === 2) {
        live.server.change(target.id, { reactions: [{ emoji: '🔥', count: round + 1, mine: false, user_ids: ['bia'] }] });
        events.push(reacted(target.id));
      } else {
        const gone = new Set([target.id]);
        for (const row of live.server.rows) if (row.parent_id && gone.has(row.parent_id)) gone.add(row.id);
        if (live.server.rows.length - gone.size < 5) continue;
        live.server.rows = live.server.rows.filter(row => !gone.has(row.id));
        events.push(removed(target.id));
      }
    }
    for (const event of [...events, ...events].sort(() => random(3) - 1)) {
      live.emit(event);
      if (!random(4)) await live.tick();
    }
    await live.tick();
  }
  await live.settled();
});

test('a stream that connects after the page costs nothing until the next event, which then brings what was missed', async (t) => {
  const live = await open(t, 3, false, false);
  live.status('SUBSCRIBED');
  await live.tick(60_000);
  assert.equal(live.server.pageReads.length, 1);
  live.server.rows.push(message('missed', 10), message('new', 11));
  live.emit(posted('new'));
  await live.tick();
  assert.deepEqual([live.server.pageReads.length, live.server.idReads.length], [2, 0]);
  assert.deepEqual(live.shown(), ['m1', 'm2', 'm3', 'missed', 'new']);
  await live.settled();
});

test('a stream that takes long to connect brings what was missed without waiting for an event', async (t) => {
  const live = await open(t, 3, false, false);
  live.status('CHANNEL_ERROR');
  await live.tick(10_000);
  live.server.rows.push(message('missed', 10));
  live.status('SUBSCRIBED');
  await live.settled();
  assert.deepEqual(live.shown(), ['m1', 'm2', 'm3', 'missed']);
});

test('reconnecting after more than a page leaves no hole, even with a write still being sent', async (t) => {
  const live = await open(t, 60);
  let save: () => void = () => undefined;
  const saving = live.sync.whileWriting('m60', () => new Promise<void>((resolve) => { save = resolve; }));
  live.status('CLOSED');
  for (let index = 0; index < 70; index += 1) live.server.rows.push(message(`gap${index}`, 100 + index));
  live.status('SUBSCRIBED');
  live.server.rows.push(message('new', 300));
  live.emit(posted('new'));
  await live.tick();
  await live.tick();
  save();
  await saving;
  await live.settled();
  const oldest = live.shown()[0];
  assert.deepEqual(live.shown(), live.server.rows.map(row => row.id).slice(live.server.rows.findIndex(row => row.id === oldest)));
});

test('a page read while a write is being sent never leaves the older version behind', async (t) => {
  const live = await open(t);
  let save: () => void = () => undefined;
  writeQuery<ThreadState>(live.queryClient, threadKey, state => patchMessage(state!, 'm1', item => withReaction(item, '🔥', 'ana', true)));
  const saving = live.sync.whileWriting('m1', () => new Promise<void>((resolve) => { save = resolve; }));
  live.sync.reconcile();
  await live.tick();
  live.server.change('m1', { reactions: [{ emoji: '🔥', count: 1, mine: true, user_ids: ['ana'] }] });
  save();
  await saving;
  await live.settled();
});

test('a reconnection whose read fails tries again by itself', async (t) => {
  const live = await open(t);
  live.status('CLOSED');
  live.server.rows.push(message('missed', 10));
  live.server.fail = new Error('Failed to fetch: network');
  live.status('SUBSCRIBED');
  await live.tick();
  live.server.fail = null;
  await live.tick(70_000);
  assert.deepEqual(live.shown(), ['m1', 'm2', 'm3', 'missed']);
});

test('a deletion that reaches a loaded reply through one that is not loaded removes it', async (t) => {
  const live = await open(t, 60);
  live.server.change('m5', { parent_id: 'm2' });
  live.server.rows.push(message('leaf', 100, { parent_id: 'm5' }));
  live.emit(posted('leaf'));
  await live.tick();
  live.server.rows = live.server.rows.filter(row => !['m2', 'm5', 'leaf'].includes(row.id));
  live.emit(removed('m2'));
  await live.settled();
  assert.equal(live.shown().includes('leaf'), false);
});

test('blocking someone reads the open thread again', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('caio', 10, { user_id: 'caio' }));
  live.emit(posted('caio'));
  await live.tick();
  live.server.blocked.add('caio');
  rereadThreads(live.queryClient);
  await flush();
  assert.deepEqual(live.shown(), ['m1', 'm2', 'm3']);
});

test('two screens showing one thread share a single stream', () => {
  const queryClient = createQueryClient();
  let subscriptions = 0;
  const input = { queryClient, queryKey: threadKey, read: async () => [], subscribe: () => { subscriptions += 1; return () => { subscriptions -= 1; }; } };
  const [first, second] = [shareThreadSync(input), shareThreadSync(input)];
  assert.equal(first.sync, second.sync);
  assert.equal(subscriptions, 1);
  first.release();
  assert.equal(subscriptions, 1);
  second.release();
  assert.equal(subscriptions, 0);
});

test('messages that did not change keep their identity when others arrive or leave', async (t) => {
  const live = await open(t);
  const before = live.read()!.messages;
  live.server.rows.push(message('new', 10));
  live.emit(posted('new'));
  await live.tick();
  live.emit(removed('m1'));
  live.server.rows.shift();
  await live.queryClient.refetchQueries({ queryKey: threadKey });
  assert.equal(live.read()!.messages[0], before[1]);
  assert.equal(live.read()!.messages[1], before[2]);
});

test('a message that comes in its event is shown at once and reads nothing', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('new', 10, { parent_id: 'm2', mentioned_user_ids: ['ana'], spoiler: true, spoiler_hint: 'final' }));
  const event = carried(live.server.item('new'));
  live.emit(event);
  assert.deepEqual(live.read()?.messages.at(-1), live.server.item('new'));
  live.emit(event);
  await live.tick();
  assert.deepEqual([live.server.idReads.length, live.server.pageReads.length], [0, 1]);
  await live.settled();
});

test('a message that comes in its event takes the place of the copy still being sent', async (t) => {
  const live = await open(t);
  writeQuery<ThreadState>(live.queryClient, threadKey, state => ({ ...state!, messages: [...state!.messages, message('optimistic-1', 9, { body: 'oi' })] }));
  live.server.rows.push(message('new', 10, { body: 'oi' }));
  live.emit(carried(live.server.item('new')));
  assert.deepEqual(live.shown(), ['m1', 'm2', 'm3', 'new']);
  await live.settled();
});

test('a message that comes in its event while the app is hidden costs nothing on return', async (t) => {
  const live = await open(t);
  t.after(() => focusManager.setFocused(undefined));
  focusManager.setFocused(false);
  live.server.rows.push(message('new', 10));
  live.emit(carried(live.server.item('new')));
  focusManager.setFocused(true);
  await live.settled();
  assert.equal(live.server.idReads.length, 0);
});

for (const [name, more, event] of [
  ['a reaction', { reactions: [{ emoji: '🔥', count: 1, mine: false, user_ids: ['caio'] }] }, reacted],
  ['an edit', { body: 'corrigido', edited_at: at(11) }, changed],
] as const)
  test(`${name} that overtakes its message is not lost when the message brings its content`, async (t) => {
    const live = await open(t);
    live.server.rows.push(message('new', 10));
    const content = carried(live.server.item('new'));
    live.server.change('new', structuredClone(more) as Partial<ThreadMessage>);
    live.emit(event('new'));
    await live.tick();
    live.emit(content);
    await live.settled();
    assert.equal(live.server.pageReads.length, 1);
  });

test('a message whose event repeats keeps the reaction it got in between', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('new', 10));
  const event = carried(live.server.item('new'));
  live.emit(event);
  live.server.change('new', { reactions: [{ emoji: '🔥', count: 1, mine: false, user_ids: ['caio'] }] });
  live.emit(reacted('new'));
  await live.tick();
  live.emit(event);
  await live.settled();
});

test('a reaction that arrives while the page is read again still makes its late message be read', async (t) => {
  const live = await open(t);
  live.server.hold = true;
  live.sync.reconcile();
  await live.tick();
  live.server.rows.push(message('new', 10));
  const late = carried(live.server.item('new'));
  live.server.change('new', { reactions: [{ emoji: '🔥', count: 1, mine: false, user_ids: ['caio'] }] });
  live.emit(reacted('new'));
  live.server.hold = false;
  await live.server.release();
  await live.tick();
  live.emit(late);
  await live.settled();
});

test('a deletion that overtakes a message with its content wins', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('new', 10));
  const event = carried(live.server.item('new'));
  live.server.rows = live.server.rows.filter(row => row.id !== 'new');
  live.emit(removed('new'));
  live.emit(event);
  await live.settled();
  assert.deepEqual(live.shown(), ['m1', 'm2', 'm3']);
});

test('a reply is read when what it quotes changed or is not loaded, because its quote may be old', async (t) => {
  const live = await open(t);
  live.server.rows.push(message('reply', 10, { parent_id: 'm2' }));
  const event = carried(live.server.item('reply'));
  live.server.change('m2', { body: 'corrigido', edited_at: at(11) });
  live.emit(changed('m2'));
  await live.tick();
  live.emit(event);
  await live.settled();
  live.emit(carried(message('ghost', 12, { parent_id: 'unloaded', parent: { id: 'unloaded', user_id: 'bia', name: 'Bia', preview: 'x', deleted: false } })));
  await live.settled();
});

test('a message that comes in its event waits for a page being read or a missed stretch', async (t) => {
  const live = await open(t);
  live.server.hold = true;
  live.sync.reconcile();
  live.server.rows.push(message('n1', 10));
  live.emit(carried(live.server.item('n1')));
  assert.equal(live.shown().includes('n1'), false, 'a missed stretch is read first');
  await live.tick();
  live.server.rows.push(message('n2', 11));
  live.emit(carried(live.server.item('n2')));
  live.server.hold = false;
  await live.server.release();
  await live.settled();
});

test('a message that comes in its event during the first load is not lost', async (t) => {
  const first = await open(t, 3, true);
  first.server.rows.push(message('n1', 10));
  first.emit(carried(first.server.item('n1')));
  assert.equal(first.read(), undefined);
  first.server.hold = false;
  await first.server.release();
  await first.settled();
});
