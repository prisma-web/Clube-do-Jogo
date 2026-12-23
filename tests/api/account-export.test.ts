import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

type Page = { data: unknown[] | null; error: { message: string } | null };

const reads: string[] = [];
const pages: string[] = [];
let page: (name: string, from: number, to: number) => Page = (name) => ({ data: [{ from: name }], error: null });
let open = 0;
let mostOpen = 0;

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
    range: async (from: number, to: number) => {
      pages.push(name);
      mostOpen = Math.max(mostOpen, ++open);
      await new Promise((resolve) => setTimeout(resolve, 2));
      open -= 1;
      return page(name, from, to);
    },
  };
  return query;
}

mock.module('../../apps/web/src/lib/supabase/server', { exports: { createClient: async () => ({}), getRequestClaims: async () => ({ sub: 'me', email: 'me@local.test' }) } });
mock.module('../../apps/web/src/lib/supabase/admin', { exports: { createAdminClient: () => ({ from: table }) } });

const exported = async () => (await import('../../apps/web/src/app/api/account/export/route')).GET();

beforeEach(() => {
  reads.length = 0;
  pages.length = 0;
  mostOpen = 0;
  page = (name) => ({ data: [{ from: name }], error: null });
});

test('the export carries what the person registered, only theirs', async () => {
  const body = await (await exported()).json() as Record<string, unknown>;
  for (const name of ['game_logs', 'game_statuses', 'game_lists', 'game_list_items']) assert.deepEqual(body[name], [{ from: name }]);
  assert.ok(reads.includes('game_list_items *,game_lists!inner() game_lists.owner_id=me'));
  assert.ok(reads.every((read) => read.endsWith('=me')));
  assert.deepEqual(Object.keys(body).slice(0, 5), ['exportedAt', 'account', 'scope', 'profiles', 'backlogs'], 'the file keeps its order');
  assert.equal(Object.keys(body).at(-1), 'account_deletion_requests');
});

test('the export reads several tables at once, never all of them', async () => {
  await exported();
  assert.ok(mostOpen > 1 && mostOpen <= 6, `${mostOpen} reads at once`);
});

test('the export carries every row of a long table, in order', async () => {
  const votes = Array.from({ length: 230 }, (_, id) => ({ id }));
  page = (name, from, to) => ({ data: name === 'votes' ? votes.slice(from, to + 1) : [], error: null });
  const body = await (await exported()).json() as Record<string, unknown>;
  assert.deepEqual(body.votes, votes);
});

test('a table that cannot be read fails the whole export and stops the other reads', async () => {
  page = (name) => (name === 'profiles' ? { data: null, error: { message: 'down' } } : { data: [], error: null });
  const response = await exported();
  assert.equal(response.status, 503);
  assert.ok(pages.length < 23, `${pages.length} tables were read`);
});

test('an export over 20 MB is refused even when no single table is that big', async () => {
  const heavy = 'x'.repeat(4_000_000);
  page = () => ({ data: [{ heavy }], error: null });
  assert.equal((await exported()).status, 413);
  assert.ok(pages.length < 23, `${pages.length} tables were read`);
});
