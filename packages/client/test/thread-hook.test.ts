import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import type { DataClient, ThreadChange } from '@clube-do-jogo/data';
import type { ThreadMessage } from '@clube-do-jogo/domain';
import { ClientProvider, type ClientSession } from '../src/session';
import { createQueryClient } from '../src/query-cache';
import { useThread } from '../src/threads';

Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
const doc = { nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null };
const newContainer = () => ({ nodeType: 1, tagName: 'DIV', ownerDocument: doc, addEventListener() {}, removeEventListener() {} }) as unknown as Element;
Object.assign(globalThis, { window: { document: doc, HTMLIFrameElement: class {}, event: undefined } });

const AUTHOR = { id: 'ana', name: 'Ana', avatar_url: null };

function message(id: string, second: number, more: Partial<ThreadMessage> = {}): ThreadMessage {
  return {
    id, thread_kind: 'cycle', thread_id: 't1', club_id: 'k1', user_id: 'bia', parent_id: null, body: `texto ${id}`, mentioned_user_ids: [],
    created_at: new Date(Date.UTC(2026, 11, 22, 12, 0, second)).toISOString(), edited_at: null, deleted_at: null, spoiler: false, spoiler_hint: null,
    author: { id: 'bia', name: 'Bia', avatar_url: null }, parent: null, reactions: [], ...more,
  };
}

async function mount(t: TestContext, firstPage?: () => Promise<void>) {
  const rows = [message('m1', 1), message('m2', 2)];
  const calls: string[] = [];
  let emit: (change: ThreadChange) => void = () => undefined;
  let status: (status: string) => void = () => undefined;
  let answer: (() => Promise<void>) | undefined;
  let pageAnswer = firstPage;
  const reply = async <T,>(value: () => T): Promise<T> => {
    await answer?.();
    return value();
  };
  const dataClient = {
    clubId: 'k1',
    readThreadPage: async () => {
      calls.push('page');
      await pageAnswer?.();
      return { items: structuredClone(rows).reverse(), next_before: null, club_id: 'k1', notification_level: 'replies', notification_level_custom: false, club_default_level: 'replies' };
    },
    readThreadMessages: async (_kind: string, _thread: string, ids: readonly string[]) => {
      calls.push(`ids ${ids.join(' ')}`);
      return structuredClone(rows.filter((row) => ids.includes(row.id)));
    },
    postThreadMessage: async (_kind: string, _thread: string, body: string) => {
      const saved = message(`s${rows.length}`, 10 + rows.length, { user_id: 'ana', author: AUTHOR, body });
      rows.push(saved);
      return reply(() => structuredClone(saved));
    },
    editThreadMessage: async (_kind: string, id: string, body: string) => {
      return reply(() => ({ ...structuredClone(rows.find((row) => row.id === id)!), body }));
    },
    deleteThreadMessage: async () => reply(() => undefined),
    setThreadReaction: async () => reply(() => undefined),
    subscribeThread: (_kind: string, _thread: string, onChange: typeof emit, onStatus: typeof status) => {
      emit = onChange;
      status = onStatus;
      onStatus('SUBSCRIBED');
      return () => undefined;
    },
  } as unknown as DataClient;
  const toasts: string[] = [];
  let ids = 0;
  const session = {
    ready: true, userId: 'ana', isDemo: false, sessionEpoch: 1, dataClient, dataPort: () => { throw new Error('unused'); }, newId: () => `local-${(ids += 1)}`,
    notify: { show: (toast: { message: string }) => void toasts.push(toast.message), dismiss: () => undefined },
  } as unknown as ClientSession;
  const queryClient = createQueryClient();
  let thread!: ReturnType<typeof useThread>;
  const Probe = () => {
    thread = useThread('cycle', 't1', AUTHOR);
    return null;
  };
  const root = createRoot(newContainer());
  await act(async () => root.render(createElement(QueryClientProvider, { client: queryClient }, createElement(ClientProvider, { value: session }, createElement(Probe)))));
  const wait = (ms = 20) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  await wait();
  pageAnswer = undefined;
  t.after(async () => {
    await act(async () => root.unmount());
    queryClient.clear();
  });
  return {
    rows, calls, toasts, wait,
    get thread() { return thread; },
    bodies: () => thread.state?.messages.map((item) => item.body) ?? [],
    emit: (change: ThreadChange) => emit(change),
    status: (value: string) => status(value),
    answerWith: (next: (() => Promise<void>) | undefined) => { answer = next; },
    run: async (task: () => Promise<unknown>) => {
      await act(async () => void (await task()));
      await wait(5);
    },
  };
}

const posted = (id: string): ThreadChange => ({ eventType: 'INSERT', table: 'club_comments', new: { id }, old: {} });
const lost = async () => { throw new Error('Failed to fetch'); };

test('a sent message costs its sender no read, even when the event comes just before the answer', async (t) => {
  const view = await mount(t);
  await view.run(() => view.thread.send('resposta antes', [], null));
  view.emit(posted('s2'));
  await view.wait(600);
  view.answerWith(async () => {
    view.emit(posted('s3'));
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
  await view.run(() => view.thread.send('evento antes', [], null));
  await view.wait(600);
  assert.deepEqual(view.bodies(), ['texto m1', 'texto m2', 'resposta antes', 'evento antes']);
  assert.deepEqual(view.calls, ['page']);
});

test('a message saved while the connection dropped shows once after reconnecting', async (t) => {
  const view = await mount(t);
  view.status('CHANNEL_ERROR');
  view.answerWith(lost);
  await view.run(() => view.thread.send('salva sem resposta', [], null));
  assert.deepEqual(view.bodies(), ['texto m1', 'texto m2']);
  assert.equal(view.toasts.length, 1);
  view.answerWith(undefined);
  view.status('SUBSCRIBED');
  await view.wait(600);
  assert.deepEqual(view.bodies(), ['texto m1', 'texto m2', 'salva sem resposta']);
});

test('writing while the page is still loading does not leave the thread without its history', async (t) => {
  const view = await mount(t, () => new Promise((resolve) => setTimeout(resolve, 200)));
  await view.run(() => view.thread.send('cedo', [], null));
  await view.wait(700);
  assert.deepEqual(view.bodies(), ['texto m1', 'texto m2', 'cedo']);
});

test('a deletion the server refused brings the message back', async (t) => {
  const view = await mount(t);
  view.answerWith(lost);
  await view.run(() => view.thread.remove(view.thread.state!.messages[0]));
  await view.wait(600);
  assert.deepEqual(view.bodies(), ['texto m1', 'texto m2']);
  assert.equal(view.toasts.length, 1);
});

test('an edit keeps showing the saved text and a refused one goes back', async (t) => {
  const view = await mount(t);
  await view.run(() => view.thread.edit(view.thread.state!.messages[0], 'nova', []));
  assert.equal(view.bodies()[0], 'nova');
  view.answerWith(lost);
  await view.run(() => view.thread.edit(view.thread.state!.messages[1], 'recusada', []));
  assert.equal(view.bodies()[1], 'texto m2');
});

test('a refused edit keeps what others did to the message while the editor was open', async (t) => {
  const view = await mount(t);
  const [first, second] = view.thread.state!.messages;
  view.rows[0] = { ...view.rows[0], body: '', deleted_at: '2026-12-22T12:05:00.000Z' };
  view.rows[1] = { ...view.rows[1], reactions: [{ emoji: '🔥', count: 1, mine: false, user_ids: ['bia'] }] };
  for (const id of ['m1', 'm2']) view.emit({ eventType: 'UPDATE', table: 'club_messages', new: { id }, old: {} });
  await view.wait(50);
  view.answerWith(lost);
  await view.run(() => view.thread.edit(first, 'tarde demais', []));
  await view.run(() => view.thread.edit(second, 'recusada', []));
  const [deleted, kept] = view.thread.state!.messages;
  assert.deepEqual([deleted.body, deleted.deleted_at], ['', '2026-12-22T12:05:00.000Z']);
  assert.deepEqual([kept.body, kept.reactions.length], ['texto m2', 1]);
});

test('reacting keeps the same function across renders and leaves other messages untouched', async (t) => {
  const view = await mount(t);
  const { react, state } = view.thread;
  await view.run(() => react(state!.messages[0], '🔥'));
  assert.equal(view.thread.react, react);
  assert.equal(view.thread.state!.messages[0].reactions[0].mine, true);
  assert.equal(view.thread.state!.messages[1], state!.messages[1]);
  await view.run(() => react(view.thread.state!.messages[0], '🔥'));
  assert.deepEqual(view.thread.state!.messages[0].reactions, []);
});
