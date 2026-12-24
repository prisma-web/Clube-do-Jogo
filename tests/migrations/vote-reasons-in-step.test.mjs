import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const names = text => [...text.matchAll(/'(\w+)'/g)].map(match => match[1]).sort();

export function acceptedReasons(migrations) {
  const checks = migrations.flatMap(sql => [...sql.replace(/--.*$/gm, '').matchAll(/\bADD\s+CONSTRAINT\s+votes_reason_check\s+CHECK\s*\([\s\S]*?\breason\s+IN\s*\(([^)]*)\)/gi)]);
  return names(checks.at(-1)?.[1] ?? '');
}

test('the database accepts exactly the vote reasons the screens offer', () => {
  const migrations = readdirSync(new URL('../../supabase/migrations/', import.meta.url)).filter(file => file.endsWith('.sql')).sort().map(file => read(`supabase/migrations/${file}`));
  const offered = names(/export const voteReasonOrder\b[^=]*=\s*\[([^\]]*)\]/.exec(read('packages/domain/src/labels.ts'))[1]);
  assert.deepEqual(acceptedReasons(migrations), offered, 'Add a migration that re-creates votes_reason_check with the same reasons. Until it lands, the vote must still be saved.');
});

test('the last constraint wins and a comment does not count', () => {
  const check = list => `ALTER TABLE votes ADD CONSTRAINT votes_reason_check CHECK (reason IS NULL OR reason IN (${list}));`;
  assert.deepEqual(acceptedReasons([check("'a', 'b'"), `${check("'b', 'c', 'a'")}\n-- ${check("'z'")}`]), ['a', 'b', 'c']);
});
