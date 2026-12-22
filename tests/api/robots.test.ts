import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

interface Group {
  agents: string[];
  allow: string[];
  disallow: string[];
}

const groups = readFileSync(new URL('../../apps/web/public/robots.txt', import.meta.url), 'utf8')
  .split('\n')
  .map((line) => /^([A-Za-z-]+):\s*(\S*)/.exec(line.trim()))
  .reduce<Group[]>((all, match) => {
    if (!match) return all;
    const [, field, value] = match;
    const key = field.toLowerCase();
    const last = all.at(-1);
    if (key === 'user-agent') {
      if (last && !last.allow.length && !last.disallow.length) last.agents.push(value.toLowerCase());
      else all.push({ agents: [value.toLowerCase()], allow: [], disallow: [] });
    } else if (last && (key === 'allow' || key === 'disallow') && value) last[key].push(value);
    return all;
  }, []);

function crawled(path: string, agent = 'Googlebot') {
  const group = groups.find(({ agents }) => agents.includes(agent.toLowerCase())) ?? groups.find(({ agents }) => agents.includes('*'));
  assert.ok(group, agent);
  const longest = (rules: string[]) => Math.max(-1, ...rules.filter((rule) => path.startsWith(rule)).map((rule) => rule.length));
  return longest(group.allow) >= longest(group.disallow);
}

const ID = '00000000-0000-4000-8000-000000000001';
const PREVIEW_BOTS = ['Twitterbot', 'facebookexternalhit', 'LinkedInBot', 'Discordbot', 'Slackbot', 'TelegramBot'];

test('crawlers stay off the pages a visitor reads from the club database', () => {
  for (const path of [`/perfil/${ID}`, `/perfil/${ID}/listas`, `/perfil/${ID}/resenhas`, `/listas/${ID}`, '/convite/abc123', `/novidades/${ID}`])
    assert.equal(crawled(path), false, path);
});

test('the game catalog and the API its pages render from stay open to crawlers', () => {
  for (const path of ['/', '/jogos', `/jogos/${ID}`, `/jogos/${ID}/registros`, `/api/catalog/games/${ID}`, `/api/games/${ID}/mugshots`, '/api/search?q=hades', '/api/discover'])
    assert.equal(crawled(path), true, path);
});

test('link preview bots may read the shared pages and their images, never the release notes', () => {
  for (const bot of PREVIEW_BOTS) {
    for (const path of ['/inicio', '/jogos', `/jogos/${ID}`, `/perfil/${ID}`, `/listas/${ID}`, '/convite/abc123', '/c/clube-indie', `/api/og/perfil/${ID}/1abc.jpg`])
      assert.equal(crawled(path, bot), true, `${bot} ${path}`);
    assert.equal(crawled(`/novidades/${ID}`, bot), false, bot);
  }
});
