import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { createClient } from '@supabase/supabase-js';
import { createDataClient, createSupabaseDataPort, type NotificationEntry, type UnreadSummary } from '@clube-do-jogo/data';
import { ClientProvider, type ClientSession } from '../src/session';
import { keys } from '../src/keys';
import { createQueryClient } from '../src/query-cache';
import { addUnreadIds, isNewNotification, unattemptedUnread, useReadOnOpen } from '../src/notifications';

const USER = 'user-1';

function entry(id: string, readAt: string | null = null): NotificationEntry {
  return {
    id,
    user_id: USER,
    club_id: 'club-1',
    kind: 'message_new',
    actor_id: null,
    payload: { club_name: 'Clube' },
    href: '/c/clube',
    read_at: readAt,
    created_at: '2026-12-15T10:00:00.000Z',
  };
}

describe('notifications seen this visit', () => {
  it('remembers only unread items and keeps the same set when nothing is new', () => {
    const empty = new Set<string>();
    assert.equal(addUnreadIds(empty, []), empty);
    assert.equal(addUnreadIds(empty, [entry('a', '2026-12-14T00:00:00.000Z')]), empty);
    const seen = addUnreadIds(empty, [entry('a'), entry('b', '2026-12-14T00:00:00.000Z')]);
    assert.deepEqual([...seen], ['a']);
    assert.equal(addUnreadIds(seen, [entry('a', '2026-12-15T11:00:00.000Z')]), seen, 'read on the server, still remembered');
    assert.deepEqual([...addUnreadIds(seen, [entry('a'), entry('c')])], ['a', 'c']);
  });

  it('treats unread and remembered items as new', () => {
    const seen = new Set(['a']);
    assert.equal(isNewNotification(seen, entry('a', '2026-12-15T11:00:00.000Z')), true);
    assert.equal(isNewNotification(seen, entry('b')), true);
    assert.equal(isNewNotification(seen, entry('c', '2026-12-15T11:00:00.000Z')), false);
  });

  it('never selects items already read or already attempted', () => {
    assert.deepEqual(unattemptedUnread([], new Set()), []);
    assert.deepEqual(unattemptedUnread([entry('a', '2026-12-15T11:00:00.000Z')], new Set()), []);
    assert.deepEqual(unattemptedUnread([entry('a'), entry('b')], new Set(['a'])).map((item) => item.id), ['b']);
  });
});

describe('useReadOnOpen', () => {
  Object.assign(globalThis, { React, IS_REACT_ACT_ENVIRONMENT: true });
  const doc = { nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null };
  const newContainer = () => ({ nodeType: 1, tagName: 'DIV', ownerDocument: doc, addEventListener() {}, removeEventListener() {} }) as unknown as Element;
  Object.assign(globalThis, { window: { document: doc, HTMLIFrameElement: class {}, event: undefined } });

  async function mount(options: { isDemo?: boolean; fail?: boolean; initial: NotificationEntry[]; active?: boolean }) {
    const rpcs: string[] = [];
    const toasts: unknown[] = [];
    const supabase = createClient('http://localhost:54321', 'anon', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input) => {
          rpcs.push(new URL(input instanceof Request ? input.url : String(input)).pathname);
          return options.fail ? Response.json({ message: 'boom' }, { status: 500 }) : Response.json(1);
        },
      },
    });
    const port = createSupabaseDataPort(supabase);
    const session: ClientSession = {
      ready: true,
      userId: USER,
      isDemo: options.isDemo ?? false,
      sessionEpoch: 1,
      dataClient: createDataClient(),
      dataPort: () => port,
      newId: () => 'id',
      notify: { show: (toast) => void toasts.push(toast), dismiss: () => undefined },
    };
    const queryClient = createQueryClient();
    queryClient.setQueryData(keys.notificationList(session), options.initial);
    queryClient.setQueryData<UnreadSummary>(keys.notificationSummary(session), { total: options.initial.filter((item) => !item.read_at).length, clubs: { 'club-1': 1 } });
    let seen: ReadonlySet<string> = new Set();
    const Probe = ({ items, active }: { items: NotificationEntry[]; active: boolean }) => {
      seen = useReadOnOpen(items, active);
      return null;
    };
    const root = createRoot(newContainer());
    const render = (items: NotificationEntry[], active = options.active ?? true) =>
      act(async () => root.render(createElement(QueryClientProvider, { client: queryClient }, createElement(ClientProvider, { value: session }, createElement(Probe, { items, active })))));
    await render(options.initial);
    const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    return {
      rpcs,
      toasts,
      queryClient,
      session,
      render,
      settle,
      seen: () => seen,
      stop: async () => {
      await act(async () => root.unmount());
      queryClient.clear();
    },
  };
  }

  it('marks all unread once, clears the badge at once and keeps the items as new', async () => {
    const view = await mount({ initial: [entry('a'), entry('b'), entry('c', '2026-12-14T00:00:00.000Z')] });
    await view.settle();
    assert.deepEqual(view.rpcs, ['/rest/v1/rpc/mark_notifications_read']);
    assert.deepEqual(view.queryClient.getQueryData<UnreadSummary>(keys.notificationSummary(view.session)), { total: 0, clubs: {} });
    const list = view.queryClient.getQueryData<NotificationEntry[]>(keys.notificationList(view.session)) ?? [];
    assert.ok(list.every((item) => item.read_at));
    assert.deepEqual([...view.seen()].sort(), ['a', 'b']);
    await view.render(list);
    await view.settle();
    assert.equal(view.rpcs.length, 1, 'no loop after the patch');
    assert.equal(view.toasts.length, 0);
    await view.stop();
  });

  it('marks again, once, when a new notification arrives while open', async () => {
    const view = await mount({ initial: [entry('a')] });
    await view.settle();
    const list = view.queryClient.getQueryData<NotificationEntry[]>(keys.notificationList(view.session)) ?? [];
    const arrived = [entry('n'), ...list];
    view.queryClient.setQueryData(keys.notificationList(view.session), arrived);
    await view.render(arrived);
    await view.settle();
    assert.equal(view.rpcs.length, 2);
    assert.deepEqual([...view.seen()].sort(), ['a', 'n']);
    await view.stop();
  });

  it('does nothing for an empty list, an all-read list, a demo session or a hidden list', async () => {
    for (const options of [{ initial: [] }, { initial: [entry('a', '2026-12-14T00:00:00.000Z')] }, { initial: [entry('a')], isDemo: true }, { initial: [entry('a')], active: false }]) {
      const view = await mount(options);
      await view.settle();
      assert.deepEqual(view.rpcs, []);
      assert.equal(view.seen().size, 0);
      await view.stop();
    }
  });

  it('starts marking when a hidden list becomes visible, and forgets the visit when hidden again', async () => {
    const initial = [entry('a')];
    const view = await mount({ initial, active: false });
    await view.render(initial, true);
    await view.settle();
    assert.equal(view.rpcs.length, 1);
    assert.deepEqual([...view.seen()], ['a']);
    await view.render(view.queryClient.getQueryData<NotificationEntry[]>(keys.notificationList(view.session)) ?? [], false);
    assert.equal(view.seen().size, 0);
    await view.stop();
  });

  it('on failure restores unread without a toast or a retry loop, keeping the items new', async () => {
    const view = await mount({ initial: [entry('a')], fail: true });
    await view.settle();
    await view.settle();
    assert.equal(view.rpcs.filter((path) => path.endsWith('mark_notifications_read')).length, 1);
    assert.equal(view.toasts.length, 0);
    const list = view.queryClient.getQueryData<NotificationEntry[]>(keys.notificationList(view.session)) ?? [];
    assert.equal(list[0]?.read_at, null);
    assert.equal(view.queryClient.getQueryData<UnreadSummary>(keys.notificationSummary(view.session))?.total, 1);
    assert.deepEqual([...view.seen()], ['a']);
    await view.stop();
  });
});
