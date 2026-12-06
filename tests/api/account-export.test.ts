import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

const reads: string[] = [];
function table(name: string) {
  const query = {
    select: (columns: string) => {
      reads.push(`${name} ${columns}`);
      return query;
    },
    eq: (column: string, value: string) => {
      reads[reads.length - 1] += ` ${column}=${value}`;
      return query;
    },
    order: () => query,
    range: async () => ({ data: [{ from: name }], error: null }),
  };
  return query;
}

mock.module('../../apps/web/src/lib/supabase/server', { exports: { createClient: async () => ({}), getRequestClaims: async () => ({ sub: 'me', email: 'me@local.test' }) } });
mock.module('../../apps/web/src/lib/supabase/admin', { exports: { createAdminClient: () => ({ from: table }) } });

test('the export carries what the person registered, only theirs', async () => {
  const { GET } = await import('../../apps/web/src/app/api/account/export/route');
  const body = await (await GET()).json() as Record<string, unknown>;
  for (const name of ['game_logs', 'game_statuses', 'game_lists', 'game_list_items']) assert.deepEqual(body[name], [{ from: name }]);
  assert.ok(reads.includes('game_list_items *,game_lists!inner() game_lists.owner_id=me'));
  assert.ok(reads.every((read) => read.endsWith('=me')));
});
