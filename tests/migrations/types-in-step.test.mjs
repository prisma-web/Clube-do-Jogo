import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const MIGRATIONS = new URL('../../supabase/migrations/', import.meta.url);
const TYPES = new URL('../../packages/data/src/database.types.ts', import.meta.url);

const PUBLIC = String.raw`(?:"?public"?\s*\.\s*)?"?((?!if\b)\w+)\b"?(?!\s*\.)`;
const TABLE = new RegExp(String.raw`\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?${PUBLIC}`, 'gi');
const DROP_TABLE = new RegExp(String.raw`(?:^|;)\s*drop\s+table\s+(?:if\s+exists\s+)?${PUBLIC}`, 'gi');
const ALTER = new RegExp(String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${PUBLIC}([^;]*)`, 'gi');
const FUNCTION = new RegExp(String.raw`\bcreate\s+(?:or\s+replace\s+)?function\s+${PUBLIC}\s*\((?:(?!\breturns\b)[\s\S])*\breturns\s+(\w+)`, 'gi');
const DROP_FUNCTION = new RegExp(String.raw`\bdrop\s+function\s+(?:if\s+exists\s+)?${PUBLIC}`, 'gi');
const COLUMN = /\b(add|drop)\s+column\s+(?:if\s+(?:not\s+)?exists\s+)?"?(\w+)"?/gi;

export function publicTypes(source) {
  const body = source.slice(source.indexOf('  public: {'));
  const section = (name, next) => body.slice(body.indexOf(`    ${name}: {`), body.indexOf(`    ${next}: {`));
  const tables = new Map([...section('Tables', 'Views').matchAll(/^ {6}(\w+): \{\n {8}Row: \{\n([\s\S]*?)^ {8}\}/gm)]
    .map(([, name, row]) => [name, new Set([...row.matchAll(/^ {10}(\w+):/gm)].map(([, column]) => column))]));
  return { tables, functions: new Set([...section('Functions', 'Enums').matchAll(/^ {6}(\w+):/gm)].map(([, name]) => name)) };
}

export function outOfStep(migrations, types) {
  const tables = new Map();
  const columns = new Map();
  const functions = new Map();
  for (const { file, text } of migrations) {
    const sql = text.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, name] of sql.matchAll(DROP_TABLE)) tables.set(name, { file, exists: false });
    for (const [, name] of sql.matchAll(TABLE)) tables.set(name, { file, exists: true });
    for (const [, table, actions] of sql.matchAll(ALTER))
      for (const [, action, column] of actions.matchAll(COLUMN)) columns.set(`${table}.${column}`, { file, table, column, exists: action.toLowerCase() === 'add' });
    for (const [, name] of sql.matchAll(DROP_FUNCTION)) functions.set(name, { file, exists: false });
    for (const [, name, returns] of sql.matchAll(FUNCTION)) if (!/^(event_)?trigger$/i.test(returns)) functions.set(name, { file, exists: true });
  }
  const wrong = (kind, name, { file, exists }) => `${file}: ${kind} ${name} ${exists ? 'is missing from' : 'is still in'} the types`;
  return [
    ...[...tables].filter(([name, state]) => state.exists !== types.tables.has(name)).map(([name, state]) => wrong('table', name, state)),
    ...[...columns].filter(([, { table, column, exists }]) => tables.get(table)?.exists !== false && types.tables.has(table) && exists !== types.tables.get(table).has(column)).map(([name, state]) => wrong('column', name, state)),
    ...[...functions].filter(([name, state]) => state.exists !== types.functions.has(name)).map(([name, state]) => wrong('function', name, state)),
  ];
}

test('database.types.ts has the public tables, columns and functions the migrations leave behind', () => {
  const migrations = readdirSync(MIGRATIONS).filter((file) => file.endsWith('.sql')).sort()
    .map((file) => ({ file, text: readFileSync(new URL(file, MIGRATIONS), 'utf8') }));
  assert.deepEqual(outOfStep(migrations, publicTypes(readFileSync(TYPES, 'utf8'))), [], 'Run npm run db:local and scripts/generate-database-types.sh.');
});

test('what a migration adds or drops in public must match its own table, and other schemas have no types', () => {
  const types = { tables: new Map([['votes', new Set(['id', 'reason'])], ['games', new Set(['id', 'title'])]]), functions: new Set(['cast_vote']) };
  const check = (...texts) => outOfStep(texts.map((text, index) => ({ file: `${index}.sql`, text })), types);
  assert.deepEqual(check('ALTER TABLE public.votes ADD COLUMN title text;'), ['0.sql: column votes.title is missing from the types']);
  assert.deepEqual(check('ALTER TABLE votes ADD COLUMN IF NOT EXISTS reason text, DROP COLUMN id;'), ['0.sql: column votes.id is still in the types']);
  assert.deepEqual(check('CREATE TABLE public.moods (id uuid);'), ['0.sql: table moods is missing from the types']);
  assert.deepEqual(check('CREATE TABLE public.moods (id uuid);', 'DROP TABLE public.moods;'), []);
  assert.deepEqual(check('CREATE FUNCTION public.mood_of(t uuid) RETURNS text AS $$ SELECT 1 $$;'), ['0.sql: function mood_of is missing from the types']);
  assert.deepEqual(check('CREATE FUNCTION public.guard() RETURNS trigger AS $$ BEGIN END $$;'), []);
  assert.deepEqual(check('ALTER TABLE cgdb.games ADD COLUMN mood text; ALTER TABLE private.explore_cache ADD COLUMN hidden text; CREATE TABLE IF NOT EXISTS private.x (id int); ALTER PUBLICATION supabase_realtime DROP TABLE public.votes;'), []);
  assert.deepEqual(check('ALTER TABLE public.votes ADD COLUMN reason text; -- ADD COLUMN ghost'), []);
});
