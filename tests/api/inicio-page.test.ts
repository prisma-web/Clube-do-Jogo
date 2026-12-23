import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { preload } from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ExploreHome, Game } from '@clube-do-jogo/domain';

const SCENE = 'https://img.clube.test/catalog/screenshots/featured.webp';
const game = (screenshots: string[]) => ({ id: 'featured', title: 'Featured', image_url: 'https://img.clube.test/catalog/covers/featured.webp', screenshot_urls: screenshots }) as unknown as Game;
const home = (featured: Game | null) => ({ featured, recent: [], upcoming: [], trending: [], posts: [], reviews: [], lists: [], people: [] }) as unknown as ExploreHome;

let seed: ExploreHome | null = null;
const asked = mock.fn(preload);

mock.module('react-dom', { exports: { preload: asked } });
mock.module('../../apps/web/src/lib/page-seed', { exports: { readHomeSeed: async () => seed } });
mock.module('../../apps/web/src/lib/share-preview/pages', { exports: { sitePageMetadata: () => ({}) } });
mock.module('../../apps/web/src/components/home/home-screen', { exports: { HomeScreen: () => null } });

const page = import('../../apps/web/src/app/inicio/page');

test('the HTML of Início asks for the featured scene, and only where the desktop layout shows it', async () => {
  seed = home(game([SCENE]));
  const element = await (await page).default();
  assert.equal(asked.mock.callCount(), 0, 'a preload made by the server page also runs when another page prefetches Início');
  const html = renderToStaticMarkup(element);
  assert.match(html, /<link rel="preload"[^>]*>/);
  assert.ok(html.includes(`href="${SCENE}"`));
  assert.ok(html.includes('media="(min-width: 900px)"'));
  assert.ok(html.includes('fetchPriority="high"'));
});

test('Início without a scene or without games asks for no image', async () => {
  for (seed of [home(null), null]) assert.doesNotMatch(renderToStaticMarkup(await (await page).default()), /preload/);
});
