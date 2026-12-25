import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { connect } from './phase2-helpers';

const id = (n: number) => `00000000-0000-4000-9805-${String(n).padStart(12, '0')}`;
const OWNER = id(1);
const RIVAL = id(2);
const people = [OWNER, RIVAL];
const lists = [id(11), id(12), id(13), id(14)];

const c1 = connect();
const c2 = connect();

async function cleanUp() {
  await c1.query('DELETE FROM public.game_lists WHERE id = ANY($1)', [lists]);
  await c1.query('DELETE FROM public.profiles WHERE id = ANY($1)', [people]);
  await c1.query('DELETE FROM auth.users WHERE id = ANY($1)', [people]);
}

before(async () => {
  await c1.connect();
  await c2.connect();
  await cleanUp();
  for (const [n, person] of people.entries()) {
    await c1.query("INSERT INTO auth.users(id, email, aud, role) VALUES ($1, $2, 'authenticated', 'authenticated')", [person, `corrida${n}@slug.test`]);
    await c1.query('INSERT INTO public.profiles(id, name) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET name = excluded.name', [person, `Corredor ${n}`]);
  }
});

after(async () => {
  await cleanUp().catch(() => undefined);
  await Promise.all([c1.end(), c2.end()]);
});

async function race(first: string, firstParams: unknown[], second: string, secondParams: unknown[]) {
  await c1.query('BEGIN');
  await c2.query('BEGIN');
  try {
    await c1.query(first, firstParams);
    const waiting = c2.query(second, secondParams);
    await new Promise((resolve) => setTimeout(resolve, 80));
    await c1.query('COMMIT');
    await waiting;
    await c2.query('COMMIT');
  } catch (error) {
    await c1.query('ROLLBACK').catch(() => undefined);
    await c2.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

const slugs = async (table: string, ids: string[]) =>
  (await c1.query<{ slug: string }>(`SELECT slug FROM public.${table} WHERE id = ANY($1) ORDER BY slug`, [ids])).rows.map(({ slug }) => slug);

test('two lists created at the same time with the same title get the clean slug and the next number', async () => {
  const insert = 'INSERT INTO public.game_lists(id, owner_id, title, visibility) VALUES ($1, $2, $3, $4)';
  await race(insert, [lists[0], OWNER, 'Corrida de slug', 'public'], insert, [lists[1], RIVAL, 'Corrida  de slug!', 'public']);
  assert.deepEqual(await slugs('game_lists', [lists[0], lists[1]]), ['corrida-de-slug', 'corrida-de-slug-2']);
});

test('two lists renamed to the same title at the same time do not collide', async () => {
  await c1.query("INSERT INTO public.game_lists(id, owner_id, title, visibility) VALUES ($1, $2, 'Lista um', 'public'), ($3, $4, 'Lista dois', 'public')",
    [lists[2], OWNER, lists[3], RIVAL]);
  const rename = "UPDATE public.game_lists SET title = 'Mesmo nome' WHERE id = $1";
  await race(rename, [lists[2]], rename, [lists[3]]);
  assert.deepEqual(await slugs('game_lists', [lists[2], lists[3]]), ['mesmo-nome', 'mesmo-nome-2']);
});

test('two people renamed to the same name at the same time do not collide', async () => {
  const rename = "UPDATE public.profiles SET name = 'Nome disputado' WHERE id = $1";
  await race(rename, [OWNER], rename, [RIVAL]);
  assert.deepEqual(await slugs('profiles', people), ['nome-disputado', 'nome-disputado-2']);
});
