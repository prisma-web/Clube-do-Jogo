import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9212);
const db = connect();
const { as, asRoot, call, failure, rows, step } = helpers(db, w);

type Plan = { max_members: number; max_votes_per_member: number; in_grace: boolean; premium: boolean };

before(() => setup(db, w));
after(() => teardown(db));

async function order(product: 'theme' | 'premium', amount: number, months: number | null = null) {
  const [row] = await rows<{ id: string }>(
    'INSERT INTO checkout_orders(club_id, buyer_id, product, theme_id, months, amount_cents) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [w.CLUB, w.U.C, product, product === 'theme' ? 'deluxe' : null, months, amount],
  );
  return row.id;
}
const fulfill = (event: string, id: string, type: string, amount: number) => db.query('SELECT fulfill_order($1, $2, $3, $4)', [event, id, type, amount]);
async function plan() {
  await as('A');
  const value = await call<Plan>('club_capabilities($1)', [w.CLUB]);
  await asRoot();
  return value;
}
const status = async (id: string) => (await rows<{ status: string }>('SELECT status FROM checkout_orders WHERE id = $1', [id]))[0].status;

step('a repeated payment event grants one boost, and a late payment never undoes a refund', async () => {
  await asRoot();
  const id = await order('premium', 1000, 1);
  await fulfill('billing-paid', id, 'paid', 1000);
  await fulfill('billing-paid', id, 'paid', 1000);
  assert.equal((await rows('SELECT 1 FROM club_boosts WHERE order_id = $1', [id])).length, 1);
  assert.equal((await plan()).premium, true);

  await fulfill('billing-refund', id, 'refunded', 1000);
  await fulfill('billing-late', id, 'paid', 1000);
  assert.equal(await status(id), 'refunded');
  assert.equal((await plan()).premium, false);
});

step('a wrong amount is refused', async () => {
  await asRoot();
  const id = await order('theme', 300);
  assert.match((await failure("fulfill_order('billing-wrong', $1, 'paid', 299)", [id])) || '', /Order mismatch/);
  assert.equal(await status(id), 'pending');
});

step('a gifted theme stays with the club when the buyer leaves and is removed by a dispute', async () => {
  await asRoot();
  const id = await order('theme', 300);
  await fulfill('gift-paid', id, 'paid', 300);
  await db.query("UPDATE club_memberships SET status = 'left' WHERE club_id = $1 AND user_id = $2", [w.CLUB, w.U.C]);
  assert.equal((await rows('SELECT 1 FROM club_theme_licenses WHERE club_id = $1 AND revoked_at IS NULL', [w.CLUB])).length, 1);

  await db.query("UPDATE club_settings SET active_theme = 'deluxe' WHERE club_id = $1", [w.CLUB]);
  await fulfill('gift-disputed', id, 'disputed', 300);
  assert.deepEqual(await rows('SELECT active_theme FROM club_settings WHERE club_id = $1', [w.CLUB]), [{ active_theme: 'original' }]);
});

step('a second purchase starts when the first ends', async () => {
  await asRoot();
  const first = await order('premium', 1000, 1);
  const second = await order('premium', 2500, 3);
  await fulfill('extension-first', first, 'paid', 1000);
  await fulfill('extension-second', second, 'paid', 2500);
  const [boost] = await rows<{ follows: boolean }>(
    'SELECT b.starts_at = a.ends_at AS follows FROM club_boosts a, club_boosts b WHERE a.order_id = $1 AND b.order_id = $2',
    [first, second],
  );
  assert.equal(boost.follows, true);
});

step('an expired plan keeps its limits only during the grace period', async () => {
  await asRoot();
  const free = await plan();
  const id = await order('premium', 1000, 1);
  await fulfill('grace-paid', id, 'paid', 1000);
  const paid = await plan();
  assert.ok(paid.max_members > free.max_members);
  assert.ok(paid.max_votes_per_member > free.max_votes_per_member);

  await db.query("UPDATE club_boosts SET starts_at = now() - interval '2 months', ends_at = now() - interval '1 day' WHERE order_id = $1", [id]);
  await db.query('UPDATE platform_settings SET premium_grace_days = 7');
  const grace = await plan();
  assert.equal(grace.in_grace, true);
  assert.equal(grace.max_members, paid.max_members);

  await db.query('UPDATE platform_settings SET premium_grace_days = 0');
  const ended = await plan();
  assert.equal(ended.max_members, free.max_members);
  assert.equal(ended.max_votes_per_member, free.max_votes_per_member);
});
