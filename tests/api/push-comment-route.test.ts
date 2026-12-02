import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const COMMENT = '6f1d2c8e-4b7a-4f0e-9c3d-2a1b0c9d8e7f';
const CLUB = '00000000-0000-4000-8000-000000000001';
const SPOILER = 'O Zagreus encontra a Perséfone.';

const outbox: unknown[] = [];
const native: Array<{ title: string; body: string }> = [];

function lookup(row: unknown) {
  const builder = { select: () => builder, eq: () => builder, is: () => builder, maybeSingle: async () => ({ data: row, error: null }) };
  return builder;
}

mock.module('../../apps/web/src/lib/supabase/server', {
  exports: { createClient: async () => ({ from: () => lookup({ id: COMMENT, club_id: CLUB, body: SPOILER, spoiler: true, spoiler_hint: null }) }) },
});
mock.module('../../apps/web/src/lib/request-user', { exports: { requestUserId: async () => 'author' } });
mock.module('../../apps/web/src/lib/supabase/admin', {
  exports: {
    createAdminClient: () => ({
      from: (table: string) => table === 'notification_outbox'
        ? { upsert: async (row: unknown) => { outbox.push(row); return { error: null }; } }
        : lookup({ slug: 'clube-do-jogo' }),
    }),
  },
});
mock.module('../../apps/web/src/lib/push', {
  exports: {
    clubPath: (club: { slug: string }, path: string) => `/c/${club.slug}${path}`,
    clubPushRecipients: async () => ['member'],
    clubEventKey: (clubId: string, key: string) => `${clubId}:${key}`,
    isNativePushConfigured: () => true,
  },
});
mock.module('../../apps/web/src/lib/push-native', {
  exports: {
    enqueueNativePushNotification: async (_admin: unknown, _key: string, payload: { title: string; body: string }) => {
      native.push(payload);
    },
  },
});

const route = import('../../apps/web/src/app/api/push/comment/route');

beforeEach(() => {
  outbox.length = 0;
  native.length = 0;
});

test('a comment notification never carries the comment text, spoiler or not', async () => {
  const { POST } = await route;
  const response = await POST(new Request('http://localhost/api/push/comment', { method: 'POST', body: JSON.stringify({ commentId: COMMENT }) }));
  assert.equal(response.status, 202);
  assert.deepEqual(outbox, [{ club_id: CLUB, event_key: `comment:${COMMENT}`, payload: { commentId: COMMENT } }]);
  assert.deepEqual(native, [{ title: 'Nova conversa no seu clube', body: 'Abra o clube para acompanhar.', url: '/c/clube-do-jogo/conversa', tag: `${CLUB}:comment:${COMMENT}` }]);
  assert.ok(!JSON.stringify([outbox, native]).includes('Perséfone'));
});
