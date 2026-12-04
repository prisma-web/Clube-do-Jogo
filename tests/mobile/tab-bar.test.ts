import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TAB_BAR_HEIGHT, TAB_BAR_PADDING, tabBarBottom, tabBarSpace } from '../../apps/mobile/src/components/tab-bar-core';

test('the tab bar sits 8 px from the edge, or 8 px into a larger safe area', () => {
  assert.equal(tabBarBottom(0), 8);
  assert.equal(tabBarBottom(12), 8);
  assert.equal(tabBarBottom(24), 16);
  assert.equal(tabBarBottom(34), 26);
});

test('the tab bar never covers the three Android system buttons', () => {
  assert.equal(tabBarBottom(48), 56);
});

test('each tab keeps a 44 px touch target and content clears the whole bar', () => {
  assert.ok(TAB_BAR_HEIGHT - TAB_BAR_PADDING * 2 >= 44);
  assert.equal(tabBarSpace(24), 68);
});
