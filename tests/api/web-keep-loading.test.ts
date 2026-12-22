import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepLoading } from '../../apps/web/src/lib/keep-loading';

const lost = () => Object.assign(new Error('Failed to load chunk'), { name: 'ChunkLoadError' });

test('a layer lost to the network loads once the connection returns', async () => {
  let tries = 0;
  const load = keepLoading(async () => {
    tries += 1;
    if (tries < 3) throw lost();
    return 'layer';
  }, 0);
  assert.equal(await load(), 'layer');
  assert.equal(tries, 3);
});

test('a layer that is broken fails instead of loading forever', async () => {
  let tries = 0;
  const load = keepLoading(async () => {
    tries += 1;
    throw new TypeError('broken module');
  }, 0);
  await assert.rejects(load(), /broken module/);
  assert.equal(tries, 1);
});
