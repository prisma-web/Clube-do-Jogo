import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { fetchGameMarks, GAME_MARKS_LIMIT, marksWithFavorite, marksWithStatus } from './diary';
import type { Database, DataSupabaseClient } from './supabase';

test('marks are two narrow reads with no games join, capped, and come back as id pairs', async () => {
  const seen: URL[] = [];
  const network: typeof fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    seen.push(url);
    const body = url.pathname.endsWith('/game_statuses')
      ? [{ game_id: 'hades', status: 'finished' }, { game_id: 'gris', status: 'playing' }]
      : [{ game_id: 'gris' }];
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const supabase: DataSupabaseClient = createClient<Database>('https://project.supabase.co', 'anon-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: network },
  });
  const marks = await fetchGameMarks(supabase, 'user-1');
  assert.deepEqual(marks, { status: [['hades', 'finished'], ['gris', 'playing']], favorites: ['gris'] });
  assert.deepEqual(seen.map(url => [url.pathname, url.searchParams.get('select'), url.searchParams.get('user_id'), url.searchParams.get('limit')]), [
    ['/rest/v1/game_statuses', 'game_id,status', 'eq.user-1', String(GAME_MARKS_LIMIT)],
    ['/rest/v1/favorite_games', 'game_id', 'eq.user-1', String(GAME_MARKS_LIMIT)],
  ]);
});

test('status and favorite edits replace the entry for that game only', () => {
  const marks = { status: [['hades', 'finished'], ['gris', 'playing']] as Array<[string, 'finished' | 'playing']>, favorites: ['gris'] };
  assert.deepEqual(marksWithStatus(marks, 'hades', 'playing').status, [['gris', 'playing'], ['hades', 'playing']]);
  assert.deepEqual(marksWithStatus(marks, 'gris', null).status, [['hades', 'finished']]);
  assert.deepEqual(marksWithFavorite(marks, 'hades', true).favorites, ['gris', 'hades']);
  assert.deepEqual(marksWithFavorite(marks, 'gris', false).favorites, []);
});
