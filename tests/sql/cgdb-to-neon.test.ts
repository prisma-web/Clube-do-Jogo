import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { after, before, describe, test } from 'node:test';
import pg from 'pg';
import { catalogSearchSql } from '../../apps/web/src/lib/catalog-search-sql';
import { productionLinksSql } from '../../apps/web/src/lib/visitor-catalog';

const BASE = process.env.LOCAL_DB_URL ?? '';
const SCRIPT = new URL('../../scripts/migration/cgdb-to-neon.mjs', import.meta.url).pathname;
const SOURCE_DB = `cdj_cgdb_source_${process.pid}`;
const TARGET_DB = `cdj_cgdb_target_${process.pid}`;
const RLS_READER = `cdj_cgdb_rls_reader_${process.pid}`;
const FILLER = 8000;
const id = (group: number, n: number) => `00000000-0000-4000-97${String(group).padStart(2, '0')}-${String(n).padStart(12, '0')}`;
const ZELDA = id(1, 1);
const ZERO = id(1, 2);
const GRID = id(1, 3);
const ODD = id(1, 4);
const JOB = id(2, 1);
const CANDIDATE = id(3, 1);
const COMPANY = id(4, 1);
const MEMBER = id(5, 1);

function urlFor(database: string, user?: string) {
  const url = new URL(BASE);
  url.pathname = `/${database}`;
  if (user) url.username = user;
  return url.toString();
}

const SOURCE = urlFor(SOURCE_DB);
const TARGET = urlFor(TARGET_DB);

type Run = { status: number | null; stdout: string; stderr: string; summary: Record<string, unknown> };

function migrate(args: string[], env: Record<string, string> = {}): Run {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    env: { ...process.env, SOURCE_DATABASE_URL: SOURCE, TARGET_DATABASE_URL: TARGET, ...env },
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, summary: result.status === 0 ? JSON.parse(result.stdout) : {} };
}

const admin = new pg.Client({ connectionString: urlFor('template1') });
let source: pg.Client;
let target: pg.Client;

async function createSourceFromTemplate() {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await admin.query(`CREATE DATABASE ${SOURCE_DB} TEMPLATE postgres`);
      return;
    } catch (error) {
      if (attempt >= 20 || (error as { code?: string }).code !== '55006') throw error;
      await sleep(250);
    }
  }
}

async function seedSource(db: pg.Client) {
  await db.query(`
    INSERT INTO cgdb.catalog_index(id, title, aliases, popularity, demand, priority, created_at)
    SELECT ('00000000-0000-4000-9799-' || lpad(g::text, 12, '0'))::uuid, 'Catalog Filler Title ' || g,
           CASE WHEN g % 7 = 0 THEN ARRAY['Filler Alias ' || g] ELSE ARRAY[]::text[] END,
           (g % 13)::numeric / 7, g % 5, g % 100, timestamptz '2026-01-01 00:00:00.123456+00' + g * interval '1 minute'
    FROM generate_series(1, ${FILLER}) g`);
  await db.query(`
    INSERT INTO cgdb.catalog_index(id, title, aliases, priority) VALUES
      ($1, 'The Legend of Zelda: Breath of the Wild', ARRAY['BOTW', 'Zelda BOTW'], 95),
      ($2, 'Quest of Zero', '[0:1]={Zerobased Saga,Firstslot Saga}', 50),
      ($3, 'Grid Game', '{{Matrixalias One,Gridalias Two},{Tensoralias Three,Cubealias Four}}', 50),
      ($4, E'Señor "Quote" \\\\ Back\\nslash', ARRAY[E'tab\\there', 'NULL', ''], 10)`, [ZELDA, ZERO, GRID, ODD]);
  await db.query(`
    INSERT INTO cgdb.published_games(id, payload, revision, published_at, listed)
    SELECT id, jsonb_build_object('id', id, 'title', title,
             'average_rating', CASE WHEN priority > 50 THEN round(priority / 10.0, 2) END,
             'release_year', 2000 + (priority::int % 25),
             'release_date', CASE WHEN priority::int % 3 = 0 THEN (2000 + (priority::int % 25)) || '-05-01' END,
             'genres', jsonb_build_array('rpg', 'indie'), 'price', 1.10, 'nested', jsonb_build_object('nothing', NULL)),
           1 + priority::int % 3, created_at, priority::int % 11 <> 0
    FROM cgdb.catalog_index`);
  await db.query(`
    INSERT INTO cgdb.external_game_ids(game_id, provider, external_id, source_url) VALUES
      ($1, 'wikidata', 'Q1', 'https://www.wikidata.org/wiki/Q1'), ($2, 'steam', '123', NULL);
    INSERT INTO cgdb.catalog_jobs(id, game_id, state, attempts, available_at, last_error, updated_at)
      VALUES ($3, $1, 'published', 2, '2026-02-03 04:05:06.789012+00', 'boom', '2026-02-03 04:05:07+00');
    INSERT INTO cgdb.catalog_jobs(game_id) VALUES ($2);
    INSERT INTO cgdb.catalog_candidates(id, job_id, payload, review, human_decision, human_decided_at, human_decided_by)
      VALUES ($4, $3, '{"title":"Zelda","score":0.1}', '{"ok":true}', 'approved', now(), 'editor');
    INSERT INTO cgdb.catalog_versions(game_id, revision, payload, evidence, candidate_id) VALUES ($1, 1, '{"title":"Zelda"}', '[]', $4);
    INSERT INTO cgdb.media_manifests(object_key, game_id, sha256, bytes, mime, source_url, license, status, rights_url, attribution)
      VALUES ('covers/zelda.webp', $1, 'abc', 1234, 'image/webp', 'https://commons.wikimedia.org/x', 'CC0', 'active', NULL, 'Nintendo');
    INSERT INTO cgdb.media_assets(game_id, role, source_url, source_provider, independence_basis, rights_status, owned_object_key, width, height, focal_x, focal_y, metadata, preview_url)
      VALUES ($1, 'cover', 'https://commons.wikimedia.org/x', 'commons', 'own photo', 'allowed', 'covers/zelda.webp', 600, 900, 0.333333333333, 0.5, '{"a":[1,2]}', 'https://p.test/x');
    INSERT INTO cgdb.catalog_demand(game_id, requester) VALUES ($1, $5), ($2, $5);
    INSERT INTO cgdb.catalog_companies(id, name) VALUES ($6, 'Nintendo');
    INSERT INTO cgdb.game_company_roles(game_id, company_id, role) VALUES ($1, $6, 'developer'), ($1, $6, 'publisher');
    INSERT INTO cgdb.catalog_cohorts(id, label, active) VALUES ('launch', 'Launch', true);
    INSERT INTO cgdb.catalog_cohort_games(cohort_id, game_id, position) VALUES ('launch', $1, 1), ('launch', $2, 2);
    INSERT INTO cgdb.catalog_editorial_records(game_id, payload) VALUES ($1, '{"synopsis":"Link"}');
    INSERT INTO cgdb.game_names(game_id, name, locale, kind, is_preferred) VALUES ($1, 'Zelda', 'pt-BR', 'localized', true), ($1, 'BOTW', NULL, 'alias', false);
    INSERT INTO cgdb.game_releases(game_id, release_date, date_precision, platform, release_kind, release_status)
      VALUES ($1, '2017-03-03', 'day', 'Switch', 'full', 'released');
    INSERT INTO cgdb.game_relations(game_id, related_game_id, relation) VALUES ($2, $1, 'sequel_to');
    INSERT INTO cgdb.game_relations(game_id, related_external_ref, relation) VALUES ($1, 'wikidata:Q2', 'dlc');
    INSERT INTO cgdb.game_classifications(game_id, kind, value, qualifier) VALUES ($1, 'genre', 'adventure', '{"rank":1}');
    INSERT INTO cgdb.duration_estimates(game_id, category, hours, low_hours, high_hours, as_of, source_url, confidence)
      VALUES ($1, 'normal', 52.5, 40, 60.25, '2026-01-01', 'https://hltb.test/1', 0.9);
    INSERT INTO cgdb.field_assertions(game_id, field_path, value, source_url, source_name, source_license, retrieved_at, confidence, candidate_id)
      VALUES ($1, 'release_date', '"2017-03-03"', 'https://w.test', 'Wikidata', 'CC0', '2026-01-01 10:00:00.5+00', 0.75, $4);
    INSERT INTO cgdb.video_embeds(game_id, provider, external_id, source_url, kind, official, embeddable)
      VALUES ($1, 'youtube', 'abc123', 'https://youtube.test/abc123', 'official_trailer', true, true);
    INSERT INTO cgdb.catalog_events(kind, game_id, actor, payload) VALUES ('published', $1, 'publisher', '{}'), ('identity_added', NULL, 'studio', '{"n":1}');
    INSERT INTO cgdb.catalog_audit_events(action, game_id, payload) VALUES ('edit', $1, '{"field":"title"}');
    INSERT INTO cgdb.catalog_suggestions(title, requester) VALUES ('Hollow Knight', $5);
    INSERT INTO cgdb.production_game_links(catalog_id, game_id, previous_game) VALUES ($1, $2, '{"title":"Old"}');
  `.replaceAll('$1', `'${ZELDA}'`).replaceAll('$2', `'${ZERO}'`).replaceAll('$3', `'${JOB}'`).replaceAll('$4', `'${CANDIDATE}'`)
    .replaceAll('$5', `'${MEMBER}'`).replaceAll('$6', `'${COMPANY}'`));
  await db.query('ALTER TABLE cgdb.published_games ENABLE ROW LEVEL SECURITY');
}

async function contents(db: pg.Client) {
  const { rows: tables } = await db.query(
    "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'cgdb' AND c.relkind = 'r' ORDER BY 1");
  const result: Record<string, { rows: number; sum: string }> = {};
  for (const { relname } of tables) {
    const { rows: [row] } = await db.query(
      `SELECT count(*)::int AS rows, md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS sum FROM cgdb."${relname}" t`);
    result[relname] = row;
  }
  return result;
}

async function structure(db: pg.Client) {
  await db.query('SET search_path = pg_catalog');
  const list = async (sql: string) => (await db.query(sql)).rows.map((row) => row.key as string).sort();
  const result = {
    columns: await list(`SELECT c.relname || '.' || a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull || ':' ||
        coalesce(pg_get_expr(d.adbin, d.adrelid), '') || ':' || a.attgenerated::text || ':' || a.attidentity::text AS key
      FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE n.nspname = 'cgdb' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped`),
    constraints: await list(`SELECT c.relname || ':' || con.conname || ':' || pg_get_constraintdef(con.oid) AS key
      FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'cgdb'`),
    indexes: await list(`SELECT pg_get_indexdef(i.indexrelid) AS key FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'cgdb'`),
    grants: await list(`SELECT c.relname || ':' || r.rolname || ':' || x.privilege_type AS key
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, aclexplode(c.relacl) x JOIN pg_roles r ON r.oid = x.grantee
      WHERE n.nspname = 'cgdb' AND r.rolname LIKE 'catalog%'`),
  };
  await db.query('RESET search_path');
  return result;
}

before(async () => {
  assert.ok(BASE, 'LOCAL_DB_URL points at the throwaway Postgres');
  await admin.connect();
  await createSourceFromTemplate();
  await admin.query(`CREATE DATABASE ${TARGET_DB}`);
  await admin.query(`CREATE ROLE ${RLS_READER} LOGIN NOSUPERUSER NOBYPASSRLS IN ROLE catalog_reader`);
  source = new pg.Client({ connectionString: SOURCE });
  target = new pg.Client({ connectionString: TARGET });
  await source.connect();
  await target.connect();
  await seedSource(source);
});

after(async () => {
  await source?.end().catch(() => undefined);
  await target?.end().catch(() => undefined);
  await admin.query(`DROP DATABASE IF EXISTS ${SOURCE_DB} WITH (FORCE)`).catch(() => undefined);
  await admin.query(`DROP DATABASE IF EXISTS ${TARGET_DB} WITH (FORCE)`).catch(() => undefined);
  await admin.query(`DROP ROLE IF EXISTS ${RLS_READER}`).catch(() => undefined);
  await admin.end();
});

describe('cgdb-to-neon', () => {
  test('refuses a Supabase target and a target that is the source, before connecting', () => {
    for (const host of ['db.qyfksjbfyzgnwdgvacls.supabase.co', 'aws-0-ca-central-1.pooler.supabase.com', 'DB.EXAMPLE.SUPABASE.CO.']) {
      const run = migrate(['--execute'], { TARGET_DATABASE_URL: `postgresql://postgres:secret@${host}:5432/postgres` });
      assert.equal(run.status, 2, host);
      assert.match(run.stderr, /looks like Supabase/);
    }
    const same = migrate(['--execute'], { TARGET_DATABASE_URL: SOURCE });
    assert.equal(same.status, 2);
    assert.match(same.stderr, /same database/);
  });

  test('refuses a source role that row level security could filter', () => {
    const run = migrate(['--dry-run', '--apply-schema'], { SOURCE_DATABASE_URL: urlFor(SOURCE_DB, RLS_READER) });
    assert.equal(run.status, 2);
    assert.match(run.stderr, /neither SUPERUSER nor BYPASSRLS/);
  });

  test('refuses an unprepared target and rolls the schema back on a dry run', async () => {
    const bare = migrate([]);
    assert.equal(bare.status, 2);
    assert.match(bare.stderr, /Schema mismatch:[\s\S]*cgdb\.published_games: missing in target/);
    const dry = migrate(['--dry-run', '--apply-schema']);
    assert.equal(dry.status, 0, dry.stderr);
    assert.equal(dry.summary.mode, 'dry-run');
    assert.equal(dry.summary.committed, false);
    assert.equal(dry.summary.rows, Object.values(await contents(source)).reduce((sum, table) => sum + table.rows, 0));
    assert.equal((await target.query("SELECT to_regnamespace('cgdb') AS schema")).rows[0].schema, null);
  });

  test('applies the schema and copies every table 1:1 with matching checksums, then analyzes the search tables', async () => {
    const run = migrate(['--execute', '--apply-schema']);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.summary.committed, true);
    assert.deepEqual((run.summary.analyzed as string[]).slice(0, 2), ['cgdb.published_games', 'cgdb.catalog_index']);
    const [from, to] = await Promise.all([contents(source), contents(target)]);
    assert.deepEqual(to, from);
    assert.equal(from.catalog_index.rows, FILLER + 4);
    assert.deepEqual(Object.entries(from).filter(([, table]) => table.rows === 0).map(([name]) => name), [], 'every catalog table holds rows');
    for (const game of [ZERO, GRID, ODD]) {
      const query = 'SELECT title, aliases::text AS aliases, array_lower(aliases, 1) AS lower, array_ndims(aliases) AS dims FROM cgdb.catalog_index WHERE id = $1';
      assert.deepEqual((await target.query(query, [game])).rows, (await source.query(query, [game])).rows, game);
    }
    const { rows: stats } = await target.query(
      "SELECT relname, reltuples FROM pg_class WHERE oid IN ('cgdb.published_games'::regclass, 'cgdb.catalog_index'::regclass) ORDER BY 1");
    for (const row of stats) assert.ok(Number(row.reltuples) >= FILLER, `${row.relname} analyzed`);
  });

  test('builds the same tables, constraints, indexes and grants as the Supabase cgdb schema', async () => {
    const [from, to] = await Promise.all([structure(source), structure(target)]);
    assert.deepEqual(to, from);
    for (const index of ['catalog_index_title_words', 'catalog_index_alias_words', 'catalog_index_title_initials', 'published_games_rating', 'published_games_release_end'])
      assert.ok(to.indexes.some((definition) => definition.includes(` ${index} `)), index);
  });

  test('searches the copied catalog through the search indexes with the default planner', async () => {
    type Plan = { 'Node Type': string; 'Relation Name'?: string; 'Index Name'?: string; Plans?: Plan[] };
    const nodes = (plan: Plan): Plan[] => [plan, ...(plan.Plans ?? []).flatMap(nodes)];
    await target.query('BEGIN');
    try {
      await target.query('SET LOCAL search_path = cgdb, extensions');
      for (const query of ['zelda', 'gta', 'hades 2', 'zerobased']) {
        const { text, values } = catalogSearchSql(query, {});
        const plan = nodes((await target.query(`EXPLAIN (FORMAT JSON) ${text}`, values)).rows[0]['QUERY PLAN'][0].Plan);
        const scanned = plan.filter((node) => node['Node Type'] === 'Seq Scan').map((node) => node['Relation Name']);
        assert.deepEqual(scanned.filter((name) => name === 'catalog_index' || name === 'published_games'), [], query);
        assert.ok(plan.some((node) => node['Index Name']?.startsWith('catalog_index_')), `${query} reads a catalog_index search index`);
      }
      const { text, values } = catalogSearchSql('zerobased', {});
      assert.ok((await target.query(text, values)).rows.some((row) => row.payload.title === 'Quest of Zero'));
    } finally {
      await target.query('ROLLBACK');
    }
  });

  test('catalog_web logs in with the site settings and reads and writes only what the site needs', async () => {
    const tables = (await target.query(
      "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'cgdb' AND c.relkind = 'r' ORDER BY 1")).rows
      .map((row) => row.relname as string);
    const granted: string[] = [];
    for (const table of tables)
      for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'])
        if ((await target.query('SELECT has_table_privilege($1, $2, $3) AS ok', ['catalog_web', `cgdb.${table}`, privilege])).rows[0].ok)
          granted.push(`${table}:${privilege}`);
    assert.deepEqual(granted.sort(), [
      'catalog_demand:INSERT', 'catalog_demand:SELECT', 'catalog_index:SELECT', 'catalog_jobs:SELECT', 'external_game_ids:SELECT',
      'published_games:SELECT',
    ]);
    const { rows: columns } = await target.query(
      `SELECT c.relname || '.' || a.attname || ':' || p AS key
       FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace,
            unnest(ARRAY['INSERT', 'UPDATE', 'REFERENCES']) p
       WHERE n.nspname = 'cgdb' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
         AND has_column_privilege('catalog_web', c.oid, a.attnum, p) ORDER BY 1`);
    assert.deepEqual(columns.map((row) => row.key).filter((key) => !key.startsWith('catalog_demand.')),
      ['catalog_index.demand:UPDATE', 'catalog_jobs.game_id:INSERT']);
    const { rows: [schemas] } = await target.query(
      `SELECT has_schema_privilege('catalog_web', 'cgdb', 'CREATE') AS cgdb, has_schema_privilege('catalog_web', 'public', 'CREATE') AS public,
              pg_has_role('catalog_web', 'catalog_publisher', 'USAGE') AS publisher, pg_has_role('catalog_web', 'catalog_publisher', 'SET') AS publisher_set`);
    assert.deepEqual(schemas, { cgdb: false, public: false, publisher: false, publisher_set: false });

    await admin.query('ALTER ROLE catalog_web LOGIN');
    const web = new pg.Client({ connectionString: urlFor(TARGET_DB, 'catalog_web') });
    try {
      await web.connect();
      const { rows: [settings] } = await web.query(
        "SELECT current_user AS who, current_setting('search_path') AS path, current_setting('statement_timeout') AS timeout");
      assert.deepEqual(settings, { who: 'catalog_web', path: 'cgdb, extensions', timeout: '5s' });
      await web.query('BEGIN');
      const attempt = async (sql: string, values: unknown[] = []) => {
        await web.query('SAVEPOINT attempt');
        try {
          await web.query(sql, values);
          await web.query('RELEASE SAVEPOINT attempt');
          return 'ok';
        } catch (error) {
          await web.query('ROLLBACK TO SAVEPOINT attempt');
          return (error as { code?: string }).code;
        }
      };
      const fresh = '00000000-0000-4000-9799-000000000001';
      for (const [sql, values] of [
        ['SELECT payload FROM published_games WHERE id=$1', [ZELDA]],
        ['SELECT id,EXISTS(SELECT 1 FROM published_games p WHERE p.id=i.id) AS published FROM catalog_index i WHERE id=$1', [fresh]],
        ['SELECT provider, external_id FROM external_game_ids WHERE game_id=$1', [ZELDA]],
        ['INSERT INTO catalog_jobs(game_id) VALUES($1) ON CONFLICT(game_id) DO NOTHING', [fresh]],
        ['INSERT INTO catalog_demand(game_id,requester) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING 1', [fresh, MEMBER]],
        ['UPDATE catalog_index SET demand=LEAST(demand+1,1000000) WHERE id=$1', [fresh]],
        [catalogSearchSql('zelda', {}).text, catalogSearchSql('zelda', {}).values],
        [productionLinksSql, [[ZELDA]]],
      ] as Array<[string, unknown[]]>)
        assert.equal(await attempt(sql, values), 'ok', sql);
      for (const sql of [
        "INSERT INTO published_games(id, payload) VALUES ('00000000-0000-4000-9799-000000000002', '{}')",
        "UPDATE published_games SET payload = '{}'",
        'DELETE FROM published_games',
        "UPDATE catalog_index SET title = 'Hijacked'",
        'UPDATE catalog_index SET priority = 0',
        "INSERT INTO catalog_index(id, title) VALUES ('00000000-0000-4000-9799-999999999999', 'Injected')",
        'DELETE FROM catalog_index',
        'TRUNCATE catalog_index',
        'DELETE FROM catalog_jobs',
        "UPDATE catalog_jobs SET state = 'published'",
        "INSERT INTO catalog_jobs(game_id, state) VALUES ('00000000-0000-4000-9799-000000000003', 'published')",
        'DELETE FROM catalog_demand',
        "UPDATE external_game_ids SET source_url = 'https://evil.test'",
        "INSERT INTO external_game_ids(game_id, provider, external_id) VALUES ('00000000-0000-4000-9799-000000000001', 'steam', '9')",
        "INSERT INTO catalog_versions(game_id, revision, payload, evidence) VALUES ('00000000-0000-4000-9799-000000000001', 9, '{}', '[]')",
        "INSERT INTO catalog_events(kind, actor, payload) VALUES ('published', 'web', '{}')",
        'SELECT * FROM catalog_events',
        'SELECT * FROM catalog_editorial_records',
        'SELECT * FROM production_game_links',
        'SELECT linked_at FROM production_game_links',
        "UPDATE production_game_links SET reverted_at = now()",
        'SELECT * FROM catalog_candidates',
        'SELECT * FROM catalog_versions',
        'SELECT * FROM media_manifests',
        'SELECT * FROM catalog_suggestions',
        'CREATE TABLE cgdb.planted (x int)',
        'CREATE TABLE public.planted (x int)',
        'SET ROLE catalog_publisher',
      ])
        assert.equal(await attempt(sql), '42501', sql);
    } finally {
      await web.end().catch(() => undefined);
      await admin.query('ALTER ROLE catalog_web NOLOGIN');
    }
  });

  test('the schema file resets catalog_web and refuses one that could bypass its grants', async () => {
    const schema = readFileSync(new URL('../../infra/catalog-db/neon/001_cgdb_schema.sql', import.meta.url), 'utf8');
    const apply = async (setup: string) => {
      await target.query('BEGIN');
      try {
        await target.query(setup);
        await target.query(schema);
        return (await target.query(
          "SELECT rolcreatedb, rolcreaterole, rolinherit, rolconnlimit FROM pg_roles WHERE rolname = 'catalog_web'")).rows[0];
      } finally {
        await target.query('ROLLBACK');
      }
    };
    assert.deepEqual(await apply('ALTER ROLE catalog_web LOGIN CREATEDB CREATEROLE NOINHERIT CONNECTION LIMIT 500'),
      { rolcreatedb: false, rolcreaterole: false, rolinherit: true, rolconnlimit: 40 });
    for (const [setup, refusal] of [
      ['ALTER ROLE catalog_web SUPERUSER', /NOSUPERUSER NOREPLICATION NOBYPASSRLS/],
      ['ALTER ROLE catalog_web BYPASSRLS', /NOSUPERUSER NOREPLICATION NOBYPASSRLS/],
      ['ALTER ROLE catalog_web REPLICATION', /NOSUPERUSER NOREPLICATION NOBYPASSRLS/],
      ['GRANT pg_read_all_data, catalog_publisher TO catalog_web', /catalog_app only, it also belongs to: catalog_publisher, pg_read_all_data/],
    ] as Array<[string, RegExp]>)
      await assert.rejects(apply(setup), refusal, setup);
    const { rows: [web] } = await target.query(
      "SELECT rolsuper, rolbypassrls, rolreplication, rolcanlogin FROM pg_roles WHERE rolname = 'catalog_web'");
    assert.deepEqual(web, { rolsuper: false, rolbypassrls: false, rolreplication: false, rolcanlogin: false });
  });

  test('refuses to write into a target that already holds rows', async () => {
    const before = await contents(target);
    const run = migrate(['--execute']);
    assert.equal(run.status, 2);
    assert.match(run.stderr, /already hold rows/);
    assert.deepEqual(await contents(target), before);
  });

  test('refuses to truncate when a table outside cgdb references the catalog', async () => {
    await target.query('CREATE TABLE public.member_picks (game_id uuid REFERENCES cgdb.catalog_index(id))');
    try {
      const run = migrate(['--execute', '--truncate-target']);
      assert.equal(run.status, 2);
      assert.match(run.stderr, /public\.member_picks\.member_picks_game_id_fkey -> cgdb\.catalog_index/);
    } finally {
      await target.query('DROP TABLE public.member_picks');
    }
  });

  test('refuses to truncate when a table outside cgdb inherits a catalog table, and keeps its rows', async () => {
    await target.query('CREATE TABLE public.legacy_titles (note text) INHERITS (cgdb.catalog_index)');
    await target.query("INSERT INTO public.legacy_titles(id, title, note) VALUES ($1, 'Kept Outside', 'not catalog')", [id(6, 1)]);
    const before = await contents(target);
    try {
      const run = migrate(['--execute', '--truncate-target']);
      assert.equal(run.status, 2, run.stderr);
      assert.match(run.stderr, /public\.legacy_titles inherits cgdb\.catalog_index/);
      assert.deepEqual((await target.query('SELECT id, title, note FROM ONLY public.legacy_titles')).rows,
        [{ id: id(6, 1), title: 'Kept Outside', note: 'not catalog' }]);
      assert.deepEqual(await contents(target), before);
    } finally {
      await target.query('DROP TABLE public.legacy_titles');
    }
  });

  test('replaces the target with --truncate-target', async () => {
    await source.query("UPDATE cgdb.published_games SET payload = payload || '{\"refreshed\":true}' WHERE id = $1", [ZELDA]);
    await source.query("INSERT INTO cgdb.catalog_index(id, title) VALUES ($1, 'Late Arrival')", [id(1, 5)]);
    const run = migrate(['--execute', '--truncate-target']);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(await contents(target), await contents(source));
  });

  test('rolls the whole copy back, truncation included, when verification fails', async () => {
    const before = await contents(target);
    await target.query(`CREATE FUNCTION public.tamper() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN NEW.payload = NEW.payload || '{"tampered":true}'; RETURN NEW; END $$`);
    await target.query('CREATE TRIGGER tamper BEFORE INSERT ON cgdb.published_games FOR EACH ROW EXECUTE FUNCTION public.tamper()');
    await source.query("UPDATE cgdb.catalog_index SET title = 'Changed After' WHERE id = $1", [id(1, 5)]);
    try {
      const run = migrate(['--execute', '--truncate-target']);
      assert.equal(run.status, 1);
      assert.match(run.stderr, /Verification failed, target rolled back:[\s\S]*cgdb\.published_games/);
      assert.deepEqual(await contents(target), before);
    } finally {
      await target.query('DROP TRIGGER tamper ON cgdb.published_games');
      await target.query('DROP FUNCTION public.tamper()');
    }
  });

  test('restarts owned sequences past both the source position and the copied rows', async () => {
    const ddl = 'CREATE TABLE cgdb.catalog_counters (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, label text)';
    await source.query(ddl);
    await target.query(ddl);
    await source.query("INSERT INTO cgdb.catalog_counters(label) VALUES ('a'), ('b'), ('c')");
    await source.query("INSERT INTO cgdb.catalog_counters(id, label) OVERRIDING SYSTEM VALUE VALUES (500, 'manual')");
    await source.query("SELECT nextval(pg_get_serial_sequence('cgdb.catalog_counters', 'id')) FROM generate_series(1, 2)");
    const ahead = migrate(['--execute', '--truncate-target']);
    assert.equal(ahead.status, 0, ahead.stderr);
    assert.equal((await target.query("INSERT INTO cgdb.catalog_counters(label) VALUES ('next') RETURNING id")).rows[0].id, '501');
    await source.query("SELECT setval(pg_get_serial_sequence('cgdb.catalog_counters', 'id'), 900)");
    const behind = migrate(['--execute', '--truncate-target']);
    assert.equal(behind.status, 0, behind.stderr);
    assert.equal((await target.query("INSERT INTO cgdb.catalog_counters(label) VALUES ('next') RETURNING id")).rows[0].id, '901');
  });
});
