import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const names = (path) => [...read(path).matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map((match) => match[1]);
const kit = (path) => [...read(path).matchAll(/^export \* from '\.\/([\w-]+)';$/gm)].flatMap((match) => names(`packages/domain/src/${match[1]}.ts`));

test('the Cloudflare build stubs every value the demo kit exports', () => {
  assert.deepEqual(names('apps/web/src/lib/demo-kit.cloudflare.ts').sort(), kit('packages/domain/src/demo-data.ts').sort());
});

test('the Cloudflare build stubs every value the legacy Supabase port exports', () => {
  assert.deepEqual(names('apps/web/src/lib/supabase/legacy-port.cloudflare.ts').sort(), names('apps/web/src/lib/supabase/legacy-port.ts').sort());
});
