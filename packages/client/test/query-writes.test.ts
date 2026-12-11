import assert from 'node:assert/strict';
import test from 'node:test';
import { createQueryClient, patchQuery, writeQuery } from '../src/query-cache';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

test('a local write wins over a fetch that started before it', async () => {
  const client = createQueryClient();
  const key = ['diary', 1, 'user-1', 'shelves'];
  client.setQueryData(key, ['old']);
  const server = deferred<string[]>();
  const fetching = client.fetchQuery({ queryKey: key, queryFn: () => server.promise, staleTime: 0 });
  writeQuery<string[]>(client, key, (current) => [...(current ?? []), 'mine']);
  server.resolve(['server before the write']);
  await fetching.catch(() => undefined);
  assert.deepEqual(client.getQueryData(key), ['old', 'mine']);
  client.clear();
});

test('a fetch started after the write lands normally', async () => {
  const client = createQueryClient();
  const key = ['diary', 1, 'user-1', 'shelves'];
  writeQuery(client, key, ['mine']);
  await client.fetchQuery({ queryKey: key, queryFn: () => Promise.resolve(['server']), staleTime: 0 });
  assert.deepEqual(client.getQueryData(key), ['server']);
  client.clear();
});

test('patchQuery only changes data that is already cached', () => {
  const client = createQueryClient();
  const key = ['diary', 1, 'user-1', 'logs'];
  assert.equal(patchQuery<string[]>(client, key, (current) => [...current, 'x']), false);
  assert.equal(client.getQueryData(key), undefined);
  client.setQueryData(key, ['a']);
  assert.equal(patchQuery<string[]>(client, key, (current) => [...current, 'b']), true);
  assert.deepEqual(client.getQueryData(key), ['a', 'b']);
  client.clear();
});
