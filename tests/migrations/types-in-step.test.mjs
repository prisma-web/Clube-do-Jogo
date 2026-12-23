import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const MIGRATIONS = new URL('../../supabase/migrations/', import.meta.url);
const TYPES = new URL('../../packages/data/src/database.types.ts', import.meta.url);

const CREATED = [
  ['table', /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)/gi],
  ['column', /\badd\s+column\s+(?:if\s+not\s+exists\s+)?(\w+)/gi],
  ['function', /\bcreate\s+(?:or\s+replace\s+)?function\s+public\.(\w+)\s*\((?:(?!\breturns\b)[\s\S])*\breturns\s+(?!(?:event_)?trigger\b)/gi],
];

export function missingFromTypes(migrations, types) {
  const sql = migrations.map(({ text }) => text.replace(/--.*$/gm, ''));
  return migrations.flatMap(({ file }, index) =>
    CREATED.flatMap(([kind, pattern]) =>
      [...sql[index].matchAll(pattern)]
        .map(([, name]) => name)
        .filter((name) => !new RegExp(`\\b${name}\\b`).test(types))
        .filter((name) => !sql.slice(index).some((later) => new RegExp(`\\bdrop\\s+${kind}\\b[^;]*\\b${name}\\b`, 'i').test(later)))
        .map((name) => `${file}: ${kind} ${name}`),
    ),
  );
}

test('database.types.ts knows every table, column and function the migrations create', () => {
  const migrations = readdirSync(MIGRATIONS).filter((file) => file.endsWith('.sql')).sort()
    .map((file) => ({ file, text: readFileSync(new URL(file, MIGRATIONS), 'utf8') }));
  assert.deepEqual(missingFromTypes(migrations, readFileSync(TYPES, 'utf8')), [], 'Run npm run db:local and scripts/generate-database-types.sh.');
});

test('a new column, table or function without its type is reported, and a dropped one or a trigger is not', () => {
  const missing = (...texts) => missingFromTypes(texts.map((text, index) => ({ file: `${index}.sql`, text })), 'known: string');
  assert.deepEqual(missing('ALTER TABLE public.votes ADD COLUMN IF NOT EXISTS mood text;'), ['0.sql: column mood']);
  assert.deepEqual(missing('CREATE TABLE public.moods (id uuid);', 'DROP TABLE public.moods;'), []);
  assert.deepEqual(missing('CREATE OR REPLACE FUNCTION public.mood_of(target uuid) RETURNS text LANGUAGE sql AS $$ SELECT 1 $$;'), ['0.sql: function mood_of']);
  assert.deepEqual(missing('CREATE FUNCTION public.guard_mood() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN END $$;'), []);
  assert.deepEqual(missing('ALTER TABLE public.votes ADD COLUMN known text; -- ADD COLUMN ghost'), []);
});
