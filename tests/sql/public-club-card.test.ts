import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { automaticClubArt } from '@clube-do-jogo/domain';
import { connect, helpers, setup, teardown, world } from './phase2-helpers';

const w = world(9411);
const db = connect();
const { as, asRoot, call, rows, step } = helpers(db, w);
const slug = `fase2-${w.CLUB.slice(19, 23)}`;
const otherSlug = `outro-${w.CLUB.slice(19, 23)}`;
const PICTURE = `https://clubedojogo-img.example.com/clubs/${w.CLUB}/${'a'.repeat(64)}.webp`;

interface Card {
  name: string;
  art: number;
  version: string;
  picture?: { url: string; crop: unknown } | null;
}

const card = (target: string, withPicture?: boolean) =>
  withPicture === undefined
    ? call<Card | null>('public.public_club_card($1)', [target])
    : call<Card | null>('public.public_club_card($1, $2)', [target, withPicture]);

before(async () => {
  await setup(db, w);
  await db.query("INSERT INTO public.club_pictures(club_id, image_url) VALUES ($1, $2)", [w.CLUB, PICTURE]);
});
after(() => teardown(db));

step('a visitor reads only the name, the art and a version, by slug', async () => {
  for (const key of [null, 'H'] as const) {
    await as(key);
    const found = await card(slug);
    assert.ok(found, String(key));
    assert.deepEqual(Object.keys(found).sort(), ['art', 'name', 'picture', 'version']);
    assert.equal(found.name, 'Clube Fase 2');
    assert.equal(found.picture, null);
    assert.match(found.version, /^[0-9a-f]{32}$/);
  }
});

step('the picture comes only when asked', async () => {
  await as(null);
  assert.deepEqual((await card(slug, true))?.picture, { url: PICTURE, crop: null });
  assert.equal((await card(otherSlug, true))?.picture, null);
});

step('the automatic art is the same the apps draw', async () => {
  await as(null);
  assert.equal((await card(slug))?.art, automaticClubArt(w.CLUB));
  assert.equal((await card(otherSlug))?.art, automaticClubArt(w.OTHER_CLUB));
  await asRoot();
  await db.query('UPDATE public.club_settings SET art = 3 WHERE club_id = $1', [w.CLUB]);
  await as(null);
  assert.equal((await card(slug))?.art, 3);
});

step('the version changes when the name, the art or the picture change', async () => {
  await as(null);
  const before = (await card(slug))?.version;
  await asRoot();
  await db.query("SELECT set_config('clube.picture_write', 'on', true)");
  await db.query("UPDATE public.club_settings SET picture_updated_at = now() + interval '1 minute' WHERE club_id = $1", [w.CLUB]);
  await as(null);
  const picture = (await card(slug))?.version;
  assert.notEqual(picture, before);
  await asRoot();
  await db.query("UPDATE public.clubs SET name = 'Clube renomeado' WHERE id = $1", [w.CLUB]);
  await as(null);
  assert.notEqual((await card(slug))?.version, picture);
});

step('an archived club, an unknown slug and an oversized slug answer the same nothing', async () => {
  await asRoot();
  await db.query('UPDATE public.clubs SET archived_at = now() WHERE id = $1', [w.CLUB]);
  await as(null);
  assert.equal(await card(slug, true), null);
  assert.equal(await card('nao-existe-nenhum'), null);
  assert.equal(await card(null as unknown as string), null);
  assert.equal(await card('a'.repeat(65)), null);
});

step('a definer function with an empty search_path that PUBLIC cannot call', async () => {
  await asRoot();
  const [definition] = await rows<{ definer: boolean; config: string[]; volatility: string }>(
    "SELECT prosecdef AS definer, proconfig AS config, provolatile AS volatility FROM pg_proc WHERE oid = 'public.public_club_card(text, boolean)'::regprocedure",
  );
  assert.deepEqual(definition, { definer: true, config: ['search_path=""'], volatility: 's' });
  const grants = await rows<{ grantee: string }>(
    "SELECT coalesce(r.rolname, 'PUBLIC') AS grantee FROM pg_proc p, aclexplode(p.proacl) a LEFT JOIN pg_roles r ON r.oid = a.grantee WHERE p.oid = 'public.public_club_card(text, boolean)'::regprocedure AND a.privilege_type = 'EXECUTE' ORDER BY 1",
  );
  assert.deepEqual(grants.map(({ grantee }) => grantee).filter((role) => role !== 'postgres'), ['anon', 'authenticated', 'service_role']);
});
