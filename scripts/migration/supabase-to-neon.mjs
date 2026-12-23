#!/usr/bin/env node
import { closeSync, fchmodSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { parseArgs } from 'node:util';
import pg from 'pg';

const APP_SCHEMAS = ['public', 'private'];
const APP_ROLES = ['anon', 'authenticated', 'service_role', 'PUBLIC'];
const EPHEMERAL_TABLES = ['public.request_limits', 'public.anonymous_request_limits', 'private.explore_cache'];
const PUSH_TABLES = [
  'public.push_subscriptions', 'public.push_notification_deliveries', 'public.push_notification_states',
  'public.native_push_installations', 'public.native_push_deliveries', 'public.native_push_attempts',
  'public.notification_outbox', 'public.notification_deliveries', 'public.meeting_reminders',
];
const NEON_ONLY_FUNCTIONS = [
  'public.ensure_profile(uuid,text,text)', 'public.delete_user_account_data(uuid)', 'private.api_caller()',
  'private.deleted_account_ids()', 'private.guard_deleted_profile()', 'private.assert_live_actor()', 'private.assured_uid()',
];
const NEON_ONLY_POLICY = ':hide_deleted_accounts:';
const NEON_ONLY_TRIGGERS = [':neon_live_actor', ':neon_guard_deleted_profile'];
const TARGET_MANAGED_TABLES = ['private.deleted_accounts'];
const SUPABASE_HOST = /(^|\.)(supabase\.(co|com|net|in)|pooler\.supabase\.com)$/i;
const GOOGLE_MAIL_DOMAINS = ['gmail.com', 'googlemail.com'];
const USER_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PLAUSIBLE_EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const JSON_STRING = /"(?:[^"\\]|\\.)*"/g;
const BATCH_ROWS = 1000;

class Refusal extends Error {}
class Mismatch extends Error {}

const usage = `Usage: SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... node scripts/migration/supabase-to-neon.mjs [options]

  --dry-run               plan only (default)
  --execute               copy the data in one target transaction, verify, then commit
  --truncate-target       empty the target tables first (never allowed against Supabase)
  --skip-push             leave the Postgres push queue and subscription tables behind
  --skip <schema.table>   leave a table behind (repeatable)
  --allow-schema-drift    proceed when functions, policies, triggers or grants differ
  --identities-out <file> write the D1 ops auth_identities seed (.sql or .json)
  --email-map <file>      JSON object: user id or current email -> Google email
                          (every key must match exactly one exported account,
                          and every value must be an email)
  --push-out <file>       write the D1 ops seed (.sql) of web push subscriptions and phones;
                          needs EXPO_PROJECT_ID, the Worker's own value
  --show-emails           print the identity list with emails to stdout
  --report <file>         write the JSON report to a file`;

const normalizeEmail = (email) => email.trim().toLowerCase();

function blamedKeys(keys) {
  const userIds = keys.filter((key) => USER_ID.test(key));
  return `${userIds.length ? `\n  user ids: ${userIds.join(', ')}` : ''}${
    userIds.length < keys.length ? `\n  other keys (not printed): ${keys.length - userIds.length}` : ''}`;
}

function readEmailMap(path) {
  if (!path) throw new Refusal('--email-map needs a file path.');
  const text = readFileSync(path, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  const entries = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.entries(parsed) : null;
  if (!entries?.every(([, email]) => typeof email === 'string')) {
    throw new Refusal('--email-map must be a JSON object of strings: user id or current email -> Google email.');
  }
  if ((text.match(JSON_STRING) ?? []).length !== entries.length * 2) throw new Refusal('--email-map repeats a key.');
  const invalid = entries.filter(([, email]) => !PLAUSIBLE_EMAIL.test(email.trim())).map(([key]) => key);
  if (invalid.length) throw new Refusal(`Invalid Google email in --email-map entries: ${invalid.length}.${blamedKeys(invalid)}`);
  const emailMap = new Map(entries.map(([key, email]) => [key.includes('@') ? normalizeEmail(key) : key, email]));
  if (emailMap.size !== entries.length) throw new Refusal('--email-map repeats a current email with different case or spaces.');
  return emailMap;
}

function options() {
  const { values } = parseArgs({
    options: {
      'dry-run': { type: 'boolean' },
      execute: { type: 'boolean' },
      'truncate-target': { type: 'boolean' },
      'skip-push': { type: 'boolean' },
      skip: { type: 'string', multiple: true },
      'allow-schema-drift': { type: 'boolean' },
      'identities-out': { type: 'string' },
      'push-out': { type: 'string' },
      'email-map': { type: 'string' },
      'show-emails': { type: 'boolean' },
      report: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(usage);
    process.exit(0);
  }
  if (values.execute && values['dry-run']) throw new Refusal('Choose --dry-run or --execute, not both.');
  const source = process.env.SOURCE_DATABASE_URL;
  const target = process.env.TARGET_DATABASE_URL;
  if (!source || !target) throw new Refusal('SOURCE_DATABASE_URL and TARGET_DATABASE_URL are required.');
  const expoProject = process.env.EXPO_PROJECT_ID;
  if (values['push-out'] && !expoProject) throw new Refusal('--push-out needs EXPO_PROJECT_ID: Expo refuses a batch that mixes projects.');
  return {
    source,
    target,
    execute: Boolean(values.execute),
    truncate: Boolean(values['truncate-target']),
    skip: new Set([...EPHEMERAL_TABLES, ...(values['skip-push'] ? PUSH_TABLES : []), ...(values.skip ?? [])]),
    allowDrift: Boolean(values['allow-schema-drift']),
    identitiesOut: values['identities-out'],
    pushOut: values['push-out'],
    expoProject,
    emailMap: values['email-map'] === undefined ? new Map() : readEmailMap(values['email-map']),
    showEmails: Boolean(values['show-emails']),
    report: values.report,
  };
}

function endpoint(url) {
  const parsed = new URL(url);
  return {
    host: (parsed.searchParams.get('host') ?? parsed.hostname).toLowerCase(),
    port: parsed.port || '5432',
    database: decodeURIComponent(parsed.pathname.slice(1)) || 'postgres',
  };
}

async function connect(url, prepare) {
  const client = new pg.Client({ connectionString: url, application_name: 'supabase-to-neon' });
  await client.connect();
  try {
    await client.query("SET statement_timeout = 0; SET TIME ZONE 'UTC'; SET intervalstyle = 'postgres'; SET bytea_output = 'hex'; SET extra_float_digits = 1");
    await prepare(client);
    return client;
  } catch (error) {
    await client.end().catch(() => undefined);
    throw error;
  }
}

const openSource = (url) => connect(url, async (client) => {
  const { rows: [role] } = await client.query(
    'SELECT current_user::text AS name, rolsuper OR rolbypassrls AS bypass FROM pg_roles WHERE rolname = current_user');
  if (!role?.bypass) {
    throw new Refusal(`The source role ${role?.name ?? 'unknown'} is subject to row-level security: connect as a superuser or a BYPASSRLS role so every row is read.`);
  }
  await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await client.query('SET LOCAL row_security = off');
});

const openTarget = (url, write) => connect(url, (client) => client.query(write ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'));

const qualified = (table) => table.split('.').map((part) => `"${part.replaceAll('"', '""')}"`).join('.');

async function tables(db) {
  const { rows } = await db.query(
    `SELECT n.nspname || '.' || c.relname AS name
     FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r', 'p') AND n.nspname = ANY ($1) AND NOT c.relispartition
     ORDER BY 1`, [APP_SCHEMAS]);
  return rows.map((row) => row.name);
}

async function columns(db) {
  const { rows } = await db.query(
    `SELECT n.nspname || '.' || c.relname AS tbl, a.attname AS col, format_type(a.atttypid, a.atttypmod) AS type,
            a.attgenerated <> '' AS generated, a.attidentity = 'a' AS identity_always,
            a.attnotnull AND NOT a.atthasdef AS required
     FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r', 'p') AND n.nspname = ANY ($1) AND a.attnum > 0 AND NOT a.attisdropped
     ORDER BY 1, a.attnum`, [APP_SCHEMAS]);
  const byTable = new Map();
  for (const row of rows) {
    if (!byTable.has(row.tbl)) byTable.set(row.tbl, new Map());
    byTable.get(row.tbl).set(row.col, row);
  }
  return byTable;
}

async function objects(db) {
  const query = async (sql, params = [APP_SCHEMAS]) => new Set((await db.query(sql, params)).rows.map((row) => row.key));
  return {
    functions: await query(
      `SELECT n.nspname || '.' || p.proname || '(' || coalesce((SELECT string_agg(format_type(t, NULL), ',' ORDER BY o)
         FROM unnest(p.proargtypes::oid[]) WITH ORDINALITY u(t, o)), '') || ')' AS key
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = ANY ($1)
         AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')`),
    policies: await query(
      `SELECT schemaname || '.' || tablename || ':' || policyname || ':' || cmd || ':' || permissive AS key
       FROM pg_policies WHERE schemaname = ANY ($1)`),
    triggers: await query(
      `SELECT n.nspname || '.' || c.relname || ':' || t.tgname AS key
       FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE NOT t.tgisinternal AND n.nspname = ANY ($1)`),
    grants: await query(
      `SELECT n.nspname || '.' || c.relname || ':' || coalesce(r.rolname, 'PUBLIC') || ':' || x.privilege_type AS key
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, aclexplode(c.relacl) x
       LEFT JOIN pg_roles r ON r.oid = x.grantee
       WHERE c.relkind IN ('r', 'p', 'v', 'm', 'S') AND n.nspname = ANY ($1) AND coalesce(r.rolname, 'PUBLIC') = ANY ($2)
       UNION ALL
       SELECT n.nspname || '.' || c.relname || '.' || a.attname || ':' || coalesce(r.rolname, 'PUBLIC') || ':' || x.privilege_type
       FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace, aclexplode(a.attacl) x
       LEFT JOIN pg_roles r ON r.oid = x.grantee
       WHERE n.nspname = ANY ($1) AND coalesce(r.rolname, 'PUBLIC') = ANY ($2)
       UNION ALL
       SELECT n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' || coalesce(r.rolname, 'PUBLIC') || ':EXECUTE'
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace,
            aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
       LEFT JOIN pg_roles r ON r.oid = x.grantee
       WHERE n.nspname = ANY ($1) AND coalesce(r.rolname, 'PUBLIC') = ANY ($2)`, [APP_SCHEMAS, APP_ROLES]),
  };
}

function difference(left, right, ignore = () => false) {
  return [...left].filter((key) => !right.has(key) && !ignore(key)).sort();
}

async function readiness(target) {
  const { rows: [state] } = await target.query(
    `SELECT to_regclass('auth.users') IS NULL AND to_regclass('auth_compat.users') IS NULL AS detached,
            to_regprocedure('public.ensure_profile(uuid,text,text)') IS NOT NULL
              AND to_regclass('private.deleted_accounts') IS NOT NULL AS lifecycle,
            to_regnamespace('supabase_migrations') IS NULL AND to_regclass('storage.objects') IS NULL AS not_supabase`);
  return state;
}

function refuseEndpoints(opts) {
  const source = endpoint(opts.source);
  const target = endpoint(opts.target);
  if (source.host === target.host && source.port === target.port && source.database === target.database) {
    throw new Refusal('Source and target are the same database.');
  }
  if (SUPABASE_HOST.test(target.host)) {
    throw new Refusal('The target looks like Supabase. This script only writes to a Neon clube-app database.');
  }
}

function refuseTarget(state) {
  if (!state.not_supabase) {
    throw new Refusal('The target looks like Supabase. This script only writes to a Neon clube-app database.');
  }
  if (!state.detached || !state.lifecycle) {
    throw new Refusal('The target is not prepared: apply infra/neon-app/001..003 around the app schema first.');
  }
}

async function schemaPlan(source, target, sourceTables, opts) {
  const [sourceColumns, targetColumns] = await Promise.all([columns(source), columns(target)]);
  const targetTables = new Set(targetColumns.keys());
  const problems = [];
  const copies = [];
  for (const table of sourceTables) {
    if (opts.skip.has(table)) continue;
    if (!targetTables.has(table)) {
      problems.push(`${table}: missing in target`);
      continue;
    }
    const from = sourceColumns.get(table);
    const to = targetColumns.get(table);
    for (const [name, column] of from) {
      const peer = to.get(name);
      if (!peer) problems.push(`${table}.${name}: missing in target`);
      else if (peer.type !== column.type) problems.push(`${table}.${name}: ${column.type} in source, ${peer.type} in target`);
      else if (peer.generated !== column.generated) problems.push(`${table}.${name}: generated differs`);
    }
    const extra = [...to.values()].filter((column) => !from.has(column.col));
    for (const column of extra.filter((column) => column.required)) problems.push(`${table}.${column.col}: required in target only`);
    copies.push({
      table,
      insertColumns: [...from.values()].filter((column) => !column.generated).map((column) => column.col),
      identity: [...to.values()].some((column) => column.identity_always),
      targetOnly: extra.map((column) => column.col),
    });
  }
  const [sourceObjects, targetObjects] = await Promise.all([objects(source), objects(target)]);
  const neonOnly = (key) => NEON_ONLY_FUNCTIONS.some((fn) => key.startsWith(fn.replace(/\(.*$/, '(')))
    || key.includes(NEON_ONLY_POLICY) || NEON_ONLY_TRIGGERS.some((name) => key.endsWith(name));
  const skipped = (key) => [...opts.skip].some((table) => key.startsWith(`${table}:`) || key.startsWith(`${table}.`));
  const drift = {};
  for (const kind of Object.keys(sourceObjects)) {
    const onlySource = difference(sourceObjects[kind], targetObjects[kind], skipped);
    const onlyTarget = difference(targetObjects[kind], sourceObjects[kind], (key) => neonOnly(key) || skipped(key));
    if (onlySource.length || onlyTarget.length) drift[kind] = { onlySource, onlyTarget };
  }
  return { problems, copies, drift, extraTargetTables: [...targetTables].filter((t) => !sourceTables.includes(t)) };
}

async function perItem(db, list, select, values) {
  if (!list.length) return [];
  const { rows } = await db.query(list.map((item, i) => `SELECT ${i} AS i, ${select(item, i)}`).join('\nUNION ALL\n'), values);
  const byIndex = new Map(rows.map((row) => [row.i, row]));
  return list.map((_, i) => byIndex.get(i));
}

async function checksums(db, list) {
  const rows = await perItem(db, list, ({ table }, i) => `count(*)::bigint AS rows, md5(coalesce(string_agg(h, '' ORDER BY h), '')) AS sum
    FROM (SELECT md5((to_jsonb(t) - $${i + 1}::text[])::text) AS h FROM ONLY ${qualified(table)} t) x`, list.map(({ exclude }) => exclude));
  return rows.map((row) => ({ rows: Number(row.rows), sum: row.sum }));
}

async function counts(db, list) {
  const rows = await perItem(db, list, (table) => `count(*)::bigint AS n FROM ONLY ${qualified(table)}`);
  return Object.fromEntries(list.map((table, i) => [table, Number(rows[i].n)]));
}

async function copyTable(source, target, plan, expected) {
  const cols = plan.insertColumns.map((col) => `"${col.replaceAll('"', '""')}"`).join(', ');
  const insert = `INSERT INTO ${qualified(plan.table)} (${cols}) ${plan.identity ? 'OVERRIDING SYSTEM VALUE ' : ''}
    SELECT ${cols} FROM jsonb_populate_recordset(NULL::${qualified(plan.table)}, $1::jsonb)`;
  let copied = 0;
  while (copied < expected) {
    const read = [
      copied === 0 && `DECLARE copy_rows NO SCROLL CURSOR FOR SELECT to_jsonb(t)::text AS r FROM ONLY ${qualified(plan.table)} t`,
      `FETCH ${BATCH_ROWS} FROM copy_rows`,
      copied + BATCH_ROWS >= expected && 'CLOSE copy_rows',
    ].filter(Boolean).join(';\n');
    const { rows } = [await source.query(read)].flat().find((result) => result.command === 'FETCH');
    if (!rows.length) break;
    await target.query(insert, [`[${rows.map((row) => row.r).join(',')}]`]);
    copied += rows.length;
  }
  return copied;
}

async function sequences(db) {
  const { rows } = await db.query(
    `SELECT n.nspname || '.' || c.relname AS name, s.seqincrement::text AS increment,
            (SELECT tn.nspname || '.' || t.relname FROM pg_depend d JOIN pg_class t ON t.oid = d.refobjid
               JOIN pg_namespace tn ON tn.oid = t.relnamespace
             WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.refclassid = 'pg_class'::regclass
               AND d.deptype IN ('a', 'i') LIMIT 1) AS owner_table,
            (SELECT a.attname::text FROM pg_depend d JOIN pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid
             WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.refclassid = 'pg_class'::regclass
               AND d.deptype IN ('a', 'i') LIMIT 1) AS owner_column
     FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_sequence s ON s.seqrelid = c.oid
     WHERE c.relkind = 'S' AND n.nspname = ANY ($1) ORDER BY 1`, [APP_SCHEMAS]);
  return rows;
}

async function sequenceState(db, name) {
  const { rows: [row] } = await db.query(`SELECT last_value::text AS last_value, is_called FROM ${qualified(name)}`);
  return { last: BigInt(row.last_value), called: row.is_called };
}

async function restartSequences(source, target, list) {
  const restarted = [];
  for (const seq of list) {
    const state = await sequenceState(source, seq.name);
    const increment = BigInt(seq.increment);
    let next = state.called ? state.last + increment : state.last;
    let ceiling = null;
    if (seq.owner_table) {
      const { rows: [row] } = await target.query(
        `SELECT max(${qualified(seq.owner_column)})::text AS top FROM ONLY ${qualified(seq.owner_table)}`);
      ceiling = row.top === null ? null : BigInt(row.top);
      if (ceiling !== null && increment > 0n && ceiling + 1n > next) next = ceiling + 1n;
    }
    await target.query(`ALTER SEQUENCE ${qualified(seq.name)} RESTART WITH ${next}`);
    restarted.push({ ...seq, next, ceiling, increment });
  }
  return restarted;
}

async function sequenceMismatches(target, restarted) {
  const mismatches = [];
  for (const seq of restarted) {
    const state = await sequenceState(target, seq.name);
    if (state.last !== seq.next || state.called) mismatches.push(`sequence ${seq.name}: expected next ${seq.next}, found ${state.last}${state.called ? ' (called)' : ''}`);
    if (seq.ceiling !== null && seq.increment > 0n && seq.next <= seq.ceiling) {
      mismatches.push(`sequence ${seq.name}: next ${seq.next} collides with ${seq.owner_table}.${seq.owner_column} = ${seq.ceiling}`);
    }
  }
  return mismatches;
}

async function externalReferences(target, list) {
  const { rows } = await target.query(
    `SELECT DISTINCT cn.nspname || '.' || ct.relname AS child, pn.nspname || '.' || pt.relname AS parent
     FROM pg_constraint c
     JOIN pg_class ct ON ct.oid = c.conrelid JOIN pg_namespace cn ON cn.oid = ct.relnamespace
     JOIN pg_class pt ON pt.oid = c.confrelid JOIN pg_namespace pn ON pn.oid = pt.relnamespace
     WHERE c.contype = 'f' AND pn.nspname || '.' || pt.relname = ANY ($1) AND NOT (cn.nspname || '.' || ct.relname = ANY ($1))
     ORDER BY 1, 2`, [list]);
  const { rows: heirs } = await target.query(
    `SELECT DISTINCT cn.nspname || '.' || ct.relname AS child, pn.nspname || '.' || pt.relname AS parent
     FROM pg_inherits i
     JOIN pg_class ct ON ct.oid = i.inhrelid JOIN pg_namespace cn ON cn.oid = ct.relnamespace
     JOIN pg_class pt ON pt.oid = i.inhparent JOIN pg_namespace pn ON pn.oid = pt.relnamespace
     WHERE pn.nspname || '.' || pt.relname = ANY ($1) AND NOT (cn.nspname || '.' || ct.relname = ANY ($1))
     ORDER BY 1, 2`, [list]);
  return [...rows.map((row) => `${row.child} -> ${row.parent}`), ...heirs.map((row) => `${row.child} inherits ${row.parent}`)];
}

async function integrityGuards(db, list) {
  const { rows } = await db.query(
    `WITH tbl AS (
       SELECT c.oid, n.nspname, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname || '.' || c.relname = ANY ($1)),
     fk AS (
       SELECT co.oid, t.nspname, t.relname, co.conname, co.condeferrable, co.condeferred
       FROM pg_constraint co JOIN tbl t ON t.oid = co.conrelid WHERE co.contype = 'f' AND co.conparentid = 0)
     SELECT 'foreignKeys' AS kind, format('constraint %I.%I.%I', nspname, relname, conname) AS key,
            concat_ws(' ', condeferrable, condeferred) AS state,
            CASE WHEN NOT condeferred THEN format('ALTER TABLE %I.%I ALTER CONSTRAINT %I DEFERRABLE INITIALLY DEFERRED', nspname, relname, conname) END AS suspend,
            CASE WHEN NOT condeferred THEN format('ALTER TABLE %I.%I ALTER CONSTRAINT %I %s', nspname, relname, conname,
              CASE WHEN condeferrable THEN 'DEFERRABLE INITIALLY IMMEDIATE' ELSE 'NOT DEFERRABLE' END) END AS restore
     FROM fk
     UNION ALL
     SELECT 'triggers', format('trigger %I.%I.%I', n.nspname, c.relname, tg.tgname),
            concat_ws(' ', tg.tgenabled, tg.tgdeferrable, tg.tginitdeferred),
            CASE WHEN tg.tgenabled = 'O' AND NOT tg.tgisinternal AND tg.tgrelid IN (SELECT oid FROM tbl)
              THEN format('ALTER TABLE %I.%I DISABLE TRIGGER %I', n.nspname, c.relname, tg.tgname) END,
            CASE WHEN tg.tgenabled = 'O' AND NOT tg.tgisinternal AND tg.tgrelid IN (SELECT oid FROM tbl)
              THEN format('ALTER TABLE %I.%I ENABLE TRIGGER %I', n.nspname, c.relname, tg.tgname) END
     FROM pg_trigger tg JOIN pg_class c ON c.oid = tg.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE tg.tgparentid = 0 AND (tg.tgrelid IN (SELECT oid FROM tbl) OR tg.tgconstraint IN (SELECT oid FROM fk))
     ORDER BY 2`, [list]);
  return rows;
}

const script = (guards, step) => guards.map((guard) => guard[step]).filter(Boolean).join(';\n');

function guardDrift(before, after) {
  const now = new Map(after.map((guard) => [guard.key, guard.state]));
  const drift = before.filter((guard) => now.get(guard.key) !== guard.state)
    .map((guard) => `${guard.key}: ${guard.state} before the copy, ${now.get(guard.key) ?? 'missing'} after`);
  const known = new Set(before.map((guard) => guard.key));
  return [...drift, ...after.filter((guard) => !known.has(guard.key)).map((guard) => `${guard.key}: appeared during the copy`)];
}

async function softDeletedUsers(source) {
  const exists = (await source.query("SELECT to_regclass('auth.users') IS NOT NULL AS ok")).rows[0].ok;
  if (!exists) return [];
  const { rows } = await source.query(
    `SELECT u.id::text AS id, (to_jsonb(u)->>'deleted_at') AS deleted_at
     FROM auth.users u JOIN public.profiles p ON p.id = u.id
     WHERE (to_jsonb(u)->>'deleted_at') IS NOT NULL ORDER BY u.id::text`);
  return rows;
}

async function markSoftDeleted(target, list) {
  if (!list.length) return;
  const payload = JSON.stringify(list);
  await target.query(
    `UPDATE public.profiles p SET deleted_at = d.deleted_at
     FROM jsonb_to_recordset($1::jsonb) d(id uuid, deleted_at timestamptz) WHERE p.id = d.id`, [payload]);
  await target.query(
    `INSERT INTO private.deleted_accounts (user_id, deleted_at)
     SELECT d.id, d.deleted_at FROM jsonb_to_recordset($1::jsonb) d(id uuid, deleted_at timestamptz)
     ON CONFLICT (user_id) DO NOTHING`, [payload]);
}

async function softDeleteMismatches(target, list) {
  const { rows: [state] } = await target.query(
    `SELECT coalesce((SELECT array_agg(p.id::text ORDER BY p.id::text) FROM public.profiles p WHERE p.deleted_at IS NOT NULL), '{}') AS profiles,
            coalesce((SELECT array_agg(d.user_id::text ORDER BY d.user_id::text) FROM private.deleted_accounts d), '{}') AS tombstones,
            (SELECT count(*)::int FROM public.profiles p JOIN jsonb_to_recordset($1::jsonb) d(id uuid, deleted_at timestamptz)
               ON d.id = p.id AND d.deleted_at = p.deleted_at) AS matching`, [JSON.stringify(list)]);
  const expected = list.map((row) => row.id).sort();
  const mismatches = [];
  if (JSON.stringify(state.profiles) !== JSON.stringify(expected) || state.matching !== list.length) {
    mismatches.push(`profiles.deleted_at: expected ${expected.length} soft-deleted accounts, found ${state.profiles.length} (${state.matching} matching)`);
  }
  if (JSON.stringify(state.tombstones) !== JSON.stringify(expected)) {
    mismatches.push(`private.deleted_accounts: expected ${expected.length} accounts, found ${state.tombstones.length}`);
  }
  return mismatches;
}

async function orphans(db, list) {
  const { rows } = await db.query(
    `SELECT c.conname, c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent,
            array(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(n, o) JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.n ORDER BY k.o) AS child_cols,
            array(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(n, o) JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.n ORDER BY k.o) AS parent_cols
     FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE c.contype = 'f' AND n.nspname || '.' || t.relname = ANY ($1)`, [list]);
  const id = (name) => `"${name.replaceAll('"', '""')}"`;
  const hits = await perItem(db, rows, (fk) => {
    const present = fk.child_cols.map((col) => `c.${id(col)} IS NOT NULL`).join(' AND ');
    const match = fk.child_cols.map((col, i) => `p.${id(fk.parent_cols[i])} = c.${id(col)}`).join(' AND ');
    return `count(*)::bigint AS n FROM ${fk.child} c WHERE ${present} AND NOT EXISTS (SELECT 1 FROM ${fk.parent} p WHERE ${match})`;
  });
  return rows.flatMap((fk, i) => (Number(hits[i].n) > 0 ? [`${fk.child}.${fk.conname}: ${hits[i].n} rows`] : []));
}

const sqlText = (value) => (value === null || value === undefined ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`);

function linksAsExported(email) {
  const [local, domain] = email.split('@');
  return GOOGLE_MAIL_DOMAINS.includes(domain) && !local.includes('+');
}

function googleEmailsByUser(accounts, emailMap) {
  const entries = [...emailMap].map(([key, email]) => ({
    key,
    email,
    matches: accounts.filter((account) => key === account.user_id || (key.includes('@') && key === normalizeEmail(account.email ?? ''))),
  }));
  const unmatched = entries.filter(({ matches }) => matches.length !== 1).map(({ key }) => key);
  if (unmatched.length) {
    throw new Refusal(`Unmatched --email-map keys: ${unmatched.length}. Every key must match exactly one exported account.${blamedKeys(unmatched)}`);
  }
  const byUser = new Map();
  for (const { email, matches: [{ user_id: userId }] } of entries) {
    if (byUser.has(userId)) throw new Refusal(`Two --email-map keys name the same account: ${userId}`);
    byUser.set(userId, email);
  }
  return byUser;
}

async function identities(source, opts) {
  const exists = (await source.query("SELECT to_regclass('auth.users') IS NOT NULL AS ok")).rows[0].ok;
  if (!exists) throw new Refusal('The source has no auth.users table to export identities from.');
  const { rows } = await source.query(
    `SELECT u.id::text AS user_id, u.email, to_char(u.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
            p.name AS display_name, p.avatar_url
     FROM auth.users u JOIN public.profiles p ON p.id = u.id
     WHERE (to_jsonb(u)->>'deleted_at') IS NULL AND coalesce((to_jsonb(u)->>'is_anonymous')::boolean, false) = false
     ORDER BY u.created_at, u.id`);
  const googleEmails = googleEmailsByUser(rows, opts.emailMap);
  const list = [];
  const withoutEmail = [];
  for (const row of rows) {
    const current = normalizeEmail(row.email ?? '');
    const chosen = normalizeEmail(googleEmails.get(row.user_id) ?? current);
    if (!chosen) {
      withoutEmail.push(row.user_id);
      continue;
    }
    list.push({ ...row, email_norm: chosen, overridden: chosen !== current });
  }
  const seen = new Map();
  for (const identity of list) seen.set(identity.email_norm, [...(seen.get(identity.email_norm) ?? []), identity.user_id]);
  const duplicates = [...seen.values()].filter((ids) => ids.length > 1);
  if (duplicates.length) throw new Refusal(`Two accounts share one Google email: ${duplicates.map((ids) => ids.join(' & ')).join('; ')}`);
  const needsGoogleEmail = list.filter((identity) => !linksAsExported(identity.email_norm)).map((identity) => identity.user_id);
  return { list, withoutEmail, needsGoogleEmail };
}

function identitiesFile(list, path) {
  const records = list.map((identity) => ({
    user_id: identity.user_id,
    google_sub: null,
    email_norm: identity.email_norm,
    display_name: identity.display_name,
    avatar_url: identity.avatar_url,
    created_at: identity.created_at,
    linked_at: null,
    legacy_link_allowed: 1,
  }));
  if (path.endsWith('.json')) return `${JSON.stringify(records, null, 2)}\n`;
  return records.map((r) =>
    `INSERT OR IGNORE INTO auth_identities (user_id, google_sub, email_norm, display_name, avatar_url, created_at, linked_at, legacy_link_allowed) VALUES (${[
      sqlText(r.user_id), 'NULL', sqlText(r.email_norm), sqlText(r.display_name), sqlText(r.avatar_url), sqlText(r.created_at), 'NULL', '1',
    ].join(', ')});`).join('\n') + '\n';
}

function writePrivate(path, text) {
  const fd = openSync(path, 'w', 0o600);
  try {
    fchmodSync(fd, 0o600);
    writeSync(fd, text);
  } finally {
    closeSync(fd);
  }
}

const epochMs = (column) => `floor(extract(epoch FROM ${column}) * 1000)::bigint::text`;

async function pushTargets(source, expoProject) {
  const live = "JOIN auth.users u ON u.id = t.user_id AND (to_jsonb(u)->>'deleted_at') IS NULL";
  const subscriptions = await source.query(
    `SELECT t.id::text, t.user_id::text, t.endpoint, t.p256dh, t.auth, ${epochMs('t.created_at')} AS created_at, ${epochMs('t.updated_at')} AS updated_at
     FROM public.push_subscriptions t ${live} ORDER BY t.created_at, t.id`);
  const phones = await source.query(
    `SELECT t.id::text, t.user_id::text, t.installation_id, t.expo_push_token, t.platform, t.project_id = $1 AS ours,
            ${epochMs('t.created_at')} AS created_at, ${epochMs('t.updated_at')} AS updated_at
     FROM public.native_push_installations t ${live} WHERE t.active ORDER BY t.created_at, t.id`, [expoProject]);
  const installations = phones.rows.filter((row) => row.ours);
  return { subscriptions: subscriptions.rows, installations, otherProjects: phones.rows.length - installations.length };
}

function pushFile({ subscriptions, installations }) {
  const insert = (table, names, row) =>
    `INSERT OR IGNORE INTO ${table} (${[...names, 'created_at', 'updated_at'].join(', ')}) VALUES (${[...names.map((name) => sqlText(row[name])), row.created_at, row.updated_at].join(', ')});\n`;
  return [
    ...subscriptions.map((row) => insert('push_subscriptions', ['id', 'user_id', 'endpoint', 'p256dh', 'auth'], row)),
    ...installations.map((row) => insert('native_push_installations', ['id', 'user_id', 'installation_id', 'expo_push_token', 'platform'], row)),
  ].join('');
}

function publish(exported, push, opts) {
  if (push) writePrivate(opts.pushOut, pushFile(push));
  if (!exported) return;
  if (opts.identitiesOut) writePrivate(opts.identitiesOut, identitiesFile(exported.list, opts.identitiesOut));
  if (opts.showEmails) for (const i of exported.list) console.log(`${i.user_id}\t${i.email_norm}`);
}

async function run(opts) {
  const started = Date.now();
  refuseEndpoints(opts);
  const report = { mode: opts.execute ? 'execute' : 'dry-run' };
  const source = await openSource(opts.source);
  let target = null;
  try {
    target = await openTarget(opts.target, opts.execute);
    refuseTarget(await readiness(target));
    const sourceTables = await tables(source);
    const plan = await schemaPlan(source, target, sourceTables, opts);
    const copyList = plan.copies.map((entry) => entry.table);
    const truncateList = [...copyList, ...TARGET_MANAGED_TABLES];
    report.skipped = sourceTables.filter((table) => opts.skip.has(table));
    report.schema = { problems: plan.problems, drift: plan.drift, extraTargetTables: plan.extraTargetTables };
    report.sourceRows = await counts(source, copyList);
    const targetRows = await counts(target, truncateList);
    report.nonEmptyTarget = Object.entries(targetRows).filter(([, n]) => n > 0).map(([table]) => table);
    const softDeleted = copyList.includes('public.profiles') ? await softDeletedUsers(source) : [];
    report.softDeleted = softDeleted.length;
    const sourceSequences = (await sequences(source)).filter((seq) => !seq.owner_table || copyList.includes(seq.owner_table));
    const targetSequences = new Set((await sequences(target)).map((seq) => seq.name));
    const exported = opts.identitiesOut || opts.showEmails || opts.emailMap.size ? await identities(source, opts) : null;
    if (exported) {
      report.identities = {
        exported: exported.list.length,
        overridden: exported.list.filter((i) => i.overridden).length,
        withoutEmail: exported.withoutEmail,
        needsGoogleEmail: exported.needsGoogleEmail,
      };
    }
    const push = opts.pushOut ? await pushTargets(source, opts.expoProject) : null;
    if (push) report.push = { subscriptions: push.subscriptions.length, installations: push.installations.length, otherProjects: push.otherProjects };
    const missingSequences = sourceSequences.filter((seq) => !targetSequences.has(seq.name)).map((seq) => `${seq.name}: missing in target`);
    if (plan.problems.length || missingSequences.length) throw new Refusal(`Schema mismatch:\n  ${[...plan.problems, ...missingSequences].join('\n  ')}`);
    if (Object.keys(plan.drift).length && !opts.allowDrift) {
      throw new Refusal(`Schema drift (pass --allow-schema-drift to accept):\n${JSON.stringify(plan.drift, null, 2)}`);
    }
    if (opts.truncate) {
      const { rows: [live] } = await target.query(`SELECT EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'app_migrations' AND c.relname = 'history') AS live`);
      if (live.live) throw new Refusal('The target records migrations in app_migrations.history, so it is the live database: --truncate-target would delete what members wrote since the cut.');
      const outside = await externalReferences(target, truncateList);
      if (outside.length) {
        throw new Refusal(`Tables outside the copy reference or inherit tables --truncate-target would empty (copy them too or empty them first):\n  ${outside.join('\n  ')}`);
      }
    }
    if (!opts.execute) {
      publish(exported, push, opts);
      return report;
    }
    if (report.nonEmptyTarget.length && !opts.truncate) {
      throw new Refusal(`Target tables already hold rows (pass --truncate-target on a Neon rehearsal): ${report.nonEmptyTarget.join(', ')}`);
    }
    const guards = await integrityGuards(target, truncateList);
    const suspend = script(guards, 'suspend');
    if (suspend) await target.query(suspend);
    report.suspended = { triggers: 0, foreignKeys: 0 };
    for (const guard of guards) if (guard.suspend) report.suspended[guard.kind] += 1;
    if (opts.truncate) await target.query(`TRUNCATE ${truncateList.map((table) => `ONLY ${qualified(table)}`).join(', ')}`);
    report.copied = {};
    for (const entry of plan.copies) report.copied[entry.table] = await copyTable(source, target, entry, report.sourceRows[entry.table]);
    await markSoftDeleted(target, softDeleted);
    const restarted = await restartSequences(source, target, sourceSequences);
    const mismatches = [];
    report.checksums = {};
    const [sourceSums, targetSums] = await Promise.all([
      checksums(source, plan.copies.map((entry) => ({ table: entry.table, exclude: [] }))),
      checksums(target, plan.copies.map((entry) => ({ table: entry.table, exclude: entry.targetOnly }))),
    ]);
    plan.copies.forEach((entry, i) => {
      const [from, to] = [sourceSums[i], targetSums[i]];
      report.checksums[entry.table] = { rows: from.rows, sum: from.sum };
      if (from.rows !== to.rows || from.sum !== to.sum) mismatches.push(`${entry.table}: ${from.rows}/${from.sum} -> ${to.rows}/${to.sum}`);
    });
    mismatches.push(...await sequenceMismatches(target, restarted), ...await softDeleteMismatches(target, softDeleted));
    report.sequences = restarted.length;
    const broken = await orphans(target, copyList);
    if (mismatches.length || broken.length) {
      await target.query('ROLLBACK');
      report.mismatches = mismatches;
      report.orphans = broken;
      throw new Mismatch(`Verification failed, target rolled back:\n  ${[...mismatches, ...broken].join('\n  ')}`);
    }
    await target.query(['SET CONSTRAINTS ALL IMMEDIATE', script(guards, 'restore')].filter(Boolean).join(';\n'));
    const unrestored = guardDrift(guards, await integrityGuards(target, truncateList));
    if (unrestored.length) {
      await target.query('ROLLBACK');
      report.mismatches = unrestored;
      throw new Mismatch(`Triggers or foreign keys did not return to their original state, target rolled back:\n  ${unrestored.join('\n  ')}`);
    }
    await target.query('COMMIT');
    report.committed = true;
    publish(exported, push, opts);
    return report;
  } finally {
    report.elapsedMs = Date.now() - started;
    if (opts.report) writeFileSync(opts.report, `${JSON.stringify(report, null, 2)}\n`);
    await source.query('ROLLBACK').catch(() => undefined);
    await target?.query('ROLLBACK').catch(() => undefined);
    await Promise.all([source.end(), target?.end()]);
  }
}
try {
  const opts = options();
  const report = await run(opts);
  const summary = {
    mode: report.mode,
    tables: Object.keys(report.sourceRows).length,
    rows: Object.values(report.sourceRows).reduce((sum, n) => sum + n, 0),
    skipped: report.skipped,
    nonEmptyTarget: report.nonEmptyTarget,
    identities: report.identities,
    push: report.push,
    committed: Boolean(report.committed),
    elapsedMs: report.elapsedMs,
  };
  console.log(JSON.stringify(summary, null, 2));
} catch (error) {
  console.error(error instanceof Refusal || error instanceof Mismatch ? error.message : error);
  process.exit(error instanceof Refusal ? 2 : 1);
}
