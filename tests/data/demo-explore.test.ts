import assert from 'node:assert/strict';
import test from 'node:test';
import { everyoneSections, friendSections } from '@clube-do-jogo/domain';
import { DemoStore } from '../../packages/data/src/demo';

test('the demo Início shows catalogue shelves and no community content', () => {
  const sections = everyoneSections(new DemoStore().readExploreHome(), true);
  assert.deepEqual(sections.map((section) => section.key), ['recent', 'trending']);
  for (const section of sections) assert.ok(section.kind === 'games' && section.games.length >= 4, section.key);
});

test('the demo friends tab starts empty', () => {
  assert.deepEqual(friendSections(new DemoStore().readExploreFriends()), []);
});
