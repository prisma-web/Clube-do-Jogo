import assert from 'node:assert/strict';
import type { CfDataPort, RealtimeSocket, RealtimeSocketFactory } from '@clube-do-jogo/data';

const CLUB = '33333333-3333-4333-8333-333333333333';

export async function assertSharedTopics(userId: string, refresh: () => Response, create: (fetch: typeof globalThis.fetch) => { port(id: string | null): CfDataPort }) {
  const tickets: string[] = [];
  const sockets: string[] = [];
  const Socket = class {
    onopen: RealtimeSocket['onopen'] = null;
    onmessage = null;
    onclose = null;
    onerror = null;
    constructor(url: string) {
      sockets.push(new URL(url).pathname);
      queueMicrotask(() => this.onopen?.({}));
    }
    send() {}
    close() {}
  } satisfies RealtimeSocketFactory;

  const backend = create(async (input, init) => {
    if (new URL(String(input)).pathname === '/v1/auth/refresh') return refresh();
    const body = JSON.parse(String(init?.body)) as { scope: string; clubId?: string; editionYear?: number };
    const topic = `/${body.scope}/${body.clubId ?? body.editionYear ?? userId}`;
    tickets.push(topic);
    return Response.json({ url: `wss://api.clube.test${topic}` });
  });

  const original = globalThis.WebSocket;
  Object.assign(globalThis, { WebSocket: Socket });
  const ports: CfDataPort[] = [];
  try {
    const subscriptions: Promise<void>[] = [];
    for (const id of [null, CLUB]) {
      const port = backend.port(id);
      ports.push(port);
      for (const [table, filter] of [['user_notifications', `user_id=eq.${userId}`], ['goty_events', 'edition_year=eq.2026'], ['club_comments', `club_id=eq.${CLUB}`]]) {
        subscriptions.push(new Promise<void>((resolve, reject) => {
          port.realtime.watch([{ event: '*', table, filter }], {
            onChange() {},
            onStatus: status => status === 'SUBSCRIBED' ? resolve() : reject(new Error(status)),
          });
        }));
      }
    }
    await Promise.all(subscriptions);
    const expected = [`/club/${CLUB}`, '/goty/2026', `/user/${userId}`];
    assert.deepEqual(tickets.sort(), expected);
    assert.deepEqual(sockets.sort(), expected);
  } finally {
    globalThis.WebSocket = original;
    for (const port of ports) port.close();
    ports[0]?.auth.close();
  }
}
