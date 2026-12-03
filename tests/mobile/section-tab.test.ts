import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leftTabSection } from '../../apps/mobile/src/hooks/section-tab-core';

const routes = [{ key: 'clube' }, { key: 'perfil' }];

test('choosing another item of the tab bar leaves the section', () => {
  assert.equal(leftTabSection({ type: 'tab', index: 1, routes }, 'clube'), true);
});

test('opening a detail above the section keeps its place', () => {
  assert.equal(leftTabSection({ type: 'tab', index: 0, routes }, 'clube'), false);
});

test('a navigator that is not the tab bar never resets a section', () => {
  assert.equal(leftTabSection({ type: 'stack', index: 1, routes }, 'clube'), false);
  assert.equal(leftTabSection({ type: 'tab', routes }, 'clube'), false);
  assert.equal(leftTabSection(undefined, 'clube'), false);
});
