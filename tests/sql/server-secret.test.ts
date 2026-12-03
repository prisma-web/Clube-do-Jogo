import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9211);
const db = connect();
const { as, asRoot, asService, call, failure, step } = helpers(db, w);

before(async () => {
  await setup(db, w);
  await db.query("DELETE FROM vault.secrets WHERE name IN ('web_cron_secret', 'web_other')");
  await db.query("SELECT vault.create_secret('segredo-do-worker', 'web_cron_secret'), vault.create_secret('outro', 'web_other')");
});
after(() => teardown(db));

step('the service role reads the named secrets and nothing else', async () => {
  await asService();
  assert.equal(await call('server_secret($1)', ['cron_secret']), 'segredo-do-worker');
  assert.equal(await call('server_secret($1)', ['other']), null);
  assert.equal(await call('server_secret(NULL)'), null);
});

step('members and visitors cannot call it', async () => {
  for (const key of ['A', null] as const) {
    await as(key);
    assert.match((await failure('server_secret($1)', ['cron_secret'])) || '', /permission denied/);
  }
  await asRoot();
});
