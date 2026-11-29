import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

type CommentRow = { id: string; user_id: string; game_id: string; club_month: string; body: string; spoiler: boolean; spoiler_hint: string | null };

let comment: CommentRow;
const sent: Array<{ body: string }> = [];

function table(row: unknown) {
  const builder = { select: () => builder, eq: () => builder, maybeSingle: async () => ({ data: row, error: null }) };
  return builder;
}

mock.module('../../src/lib/supabase/server', {
  exports: { createRequestContext: async () => ({ supabase: { from: () => table(comment) }, userId: 'author' }) },
});
mock.module('../../src/lib/supabase/admin', {
  exports: {
    createAdminClient: () => ({ from: (name: string) => table(name === 'games' ? { title: 'Hades' } : { name: 'Marina' }) }),
  },
});
mock.module('../../src/lib/push', {
  exports: {
    dispatchPushNotification: async (_admin: unknown, _key: string, payload: { body: string }) => {
      sent.push(payload);
      return { sent: 1, configured: true };
    },
  },
});

const route = import('../../src/app/api/push/comment/route');

beforeEach(() => {
  comment = { id: 'c1', user_id: 'author', game_id: 'hades', club_month: '2026-11', body: 'O Zagreus encontra a Perséfone.', spoiler: false, spoiler_hint: null };
});

async function notify() {
  sent.length = 0;
  const { POST } = await route;
  const response = await POST(new Request('http://localhost/api/push/comment', { method: 'POST', body: JSON.stringify({ commentId: 'c1' }) }));
  assert.equal(response.status, 200);
  return sent.map(payload => payload.body);
}

test('a plain comment is previewed in the notification', async () => {
  assert.deepEqual(await notify(), ['Marina: O Zagreus encontra a Perséfone.']);
});

test('a spoiler comment never reaches the notification, only its hint', async () => {
  comment = { ...comment, spoiler: true, spoiler_hint: 'depois do primeiro final' };
  assert.deepEqual(await notify(), ['Marina: Comentário com spoiler · depois do primeiro final']);
  comment = { ...comment, spoiler_hint: null };
  assert.deepEqual(await notify(), ['Marina: Comentário com spoiler']);
});
