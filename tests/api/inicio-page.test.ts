import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import type { ExploreHome, Game } from '@clube-do-jogo/domain';

const SCENE = 'https://img.clube.test/catalog/screenshots/featured.webp';
const game = (screenshots: string[]) => ({ id: 'featured', title: 'Featured', image_url: 'https://img.clube.test/catalog/covers/featured.webp', screenshot_urls: screenshots }) as unknown as Game;
const home = (featured: Game | null) => ({ featured, recent: [], upcoming: [], trending: [], posts: [], reviews: [], lists: [], people: [] }) as unknown as ExploreHome;

let seed: ExploreHome | null = null;
let preloads: unknown[][] = [];

mock.module('react-dom', { exports: { preload: (...args: unknown[]) => preloads.push(args) } });
mock.module('../../apps/web/src/lib/page-seed', { exports: { readHomeSeed: async () => seed } });
mock.module('../../apps/web/src/lib/share-preview/pages', { exports: { sitePageMetadata: () => ({}) } });
mock.module('../../apps/web/src/components/home/home-screen', { exports: { HomeScreen: () => null } });

const page = import('../../apps/web/src/app/inicio/page');

beforeEach(() => {
  preloads = [];
});

test('the HTML of Início asks for the featured scene, and only where the desktop layout shows it', async () => {
  seed = home(game([SCENE]));
  await (await page).default();
  assert.deepEqual(preloads, [[SCENE, { as: 'image', media: '(min-width: 900px)', fetchPriority: 'high' }]]);
});

test('Início without a scene or without games asks for no image', async () => {
  for (seed of [home(null), null]) await (await page).default();
  assert.deepEqual(preloads, []);
});
