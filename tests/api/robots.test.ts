import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const rules = readFileSync(new URL('../../apps/web/public/robots.txt', import.meta.url), 'utf8')
  .split('\n')
  .map((line) => /^Disallow:\s*(\S+)/i.exec(line.trim())?.[1])
  .filter((path): path is string => !!path);
const crawled = (path: string) => !rules.some((rule) => path.startsWith(rule));
const ID = '00000000-0000-4000-8000-000000000001';

test('crawlers stay off the pages a visitor reads from the club database', () => {
  for (const path of [`/perfil/${ID}`, `/perfil/${ID}/listas`, `/perfil/${ID}/resenhas`, `/listas/${ID}`, '/convite/abc123', `/novidades/${ID}`])
    assert.equal(crawled(path), false, path);
});

test('the game catalog and the API its pages render from stay open to crawlers', () => {
  for (const path of ['/', '/jogos', `/jogos/${ID}`, `/jogos/${ID}/registros`, `/api/catalog/games/${ID}`, `/api/games/${ID}/mugshots`, '/api/search?q=hades', '/api/discover'])
    assert.equal(crawled(path), true, path);
});
