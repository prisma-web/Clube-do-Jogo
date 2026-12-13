#!/usr/bin/env node
import { writeFileSync, readFileSync } from 'node:fs';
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
];
const SUPABASE_HOST = /(^|\.)(supabase\.(co|com|net|in)|pooler\.supabase\.com)$/i;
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
  --show-emails           print the identity list with emails to stdout
  --report <file>         write the JSON report to a file`;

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
  return {
    source,
    target,
    execute: Boolean(values.execute),
    truncate: Boolean(values['truncate-target']),
    skip: new Set([...EPHEMERAL_TABLES, ...(values['skip-push'] ? PUSH_TABLES : []), ...(values.skip ?? [])]),
    allowDrift: Boolean(values['allow-schema-drift']),
    identitiesOut: values['identities-out'],
    emailMap: values['email-map'],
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

async function connect(url, readOnly) {
  const client = new pg.Client({ connectionString: url, application_name: 'supabase-to-neon' });
  await client.connect();
  await client.query("SET statement_timeout = 0; SET TIME ZONE 'UTC'; SET intervalstyle = 'postgres'; SET bytea_output = 'hex'; SET extra_float_digits = 1");
  await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
  return client;
}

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
    `SELECT to_regclass('auth.users') IS NULL AS detached,
            to_regprocedure('public.ensure_profile(uuid,text,text)') IS NOT NULL AS lifecycle,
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
  const neonOnly = (key) => NEON_ONLY_FUNCTIONS.some((fn) => key.startsWith(fn.replace(/\(.*$/, '(')));
  const skipped = (key) => [...opts.skip].some((table) => key.startsWith(`${table}:`) || key.startsWith(`${table}.`));
  const drift = {};
  for (const kind of Object.keys(sourceObjects)) {
    const onlySource = difference(sourceObjects[kind], targetObjects[kind], skipped);
    const onlyTarget = difference(targetObjects[kind], sourceObjects[kind], (key) => neonOnly(key) || skipped(key));
    if (onlySource.length || onlyTarget.length) drift[kind] = { onlySource, onlyTarget };
  }
  return { problems, copies, drift, extraTargetTables: [...targetTables].filter((t) => !sourceTables.includes(t)) };
}

async function checksum(db, table, exclude) {
  const { rows: [row] } = await db.query(
    `SELECT count(*)::bigint AS rows, md5(coalesce(string_agg(h, '' ORDER BY h), '')) AS sum
     FROM (SELECT md5((to_jsonb(t) - $1::text[])::text) AS h FROM ONLY ${qualified(table)} t) x`, [exclude]);
  return { rows: Number(row.rows), sum: row.sum };
}

async function counts(db, list) {
  const result = {};
  for (const table of list) {
    result[table] = Number((await db.query(`SELECT count(*)::bigint AS n FROM ONLY ${qualified(table)}`)).rows[0].n);
  }
  return result;
}

async function copyTable(source, target, plan) {
  const cols = plan.insertColumns.map((col) => `"${col.replaceAll('"', '""')}"`).join(', ');
  const insert = `INSERT INTO ${qualified(plan.table)} (${cols}) ${plan.identity ? 'OVERRIDING SYSTEM VALUE ' : ''}
    SELECT ${cols} FROM jsonb_populate_recordset(NULL::${qualified(plan.table)}, $1::jsonb)`;
  await source.query(`DECLARE copy_rows NO SCROLL CURSOR FOR SELECT to_jsonb(t)::text AS r FROM ONLY ${qualified(plan.table)} t`);
  let copied = 0;
  for (;;) {
    const { rows } = await source.query(`FETCH ${BATCH_ROWS} FROM copy_rows`);
    if (!rows.length) break;
    await target.query(insert, [`[${rows.map((row) => row.r).join(',')}]`]);
    copied += rows.length;
  }
  await source.query('CLOSE copy_rows');
  return copied;
}

async function sequences(db) {
  const { rows } = await db.query(
    `SELECT schemaname || '.' || sequencename AS name, last_value::text AS last_value
     FROM pg_sequences WHERE schemaname = ANY ($1) ORDER BY 1`, [APP_SCHEMAS]);
  return rows;
}

async function orphans(db, list) {
  const { rows } = await db.query(
    `SELECT c.conname, c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent,
            array(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(n, o) JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.n ORDER BY k.o) AS child_cols,
            array(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(n, o) JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.n ORDER BY k.o) AS parent_cols
     FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE c.contype = 'f' AND n.nspname || '.' || t.relname = ANY ($1)`, [list]);
  const broken = [];
  for (const fk of rows) {
    const id = (name) => `"${name.replaceAll('"', '""')}"`;
    const present = fk.child_cols.map((col) => `c.${id(col)} IS NOT NULL`).join(' AND ');
    const match = fk.child_cols.map((col, i) => `p.${id(fk.parent_cols[i])} = c.${id(col)}`).join(' AND ');
    const { rows: [hit] } = await db.query(
      `SELECT count(*)::bigint AS n FROM ${fk.child} c WHERE ${present} AND NOT EXISTS (SELECT 1 FROM ${fk.parent} p WHERE ${match})`);
    if (Number(hit.n) > 0) broken.push(`${fk.child}.${fk.conname}: ${hit.n} rows`);
  }
  return broken;
}

const normalizeEmail = (email) => email.trim().toLowerCase();
const sqlText = (value) => (value === null || value === undefined ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`);

async function identities(source, opts) {
  const exists = (await source.query("SELECT to_regclass('auth.users') IS NOT NULL AS ok")).rows[0].ok;
  if (!exists) throw new Refusal('The source has no auth.users table to export identities from.');
  const { rows } = await source.query(
    `SELECT u.id::text AS user_id, u.email, to_char(u.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
            p.name AS display_name, p.avatar_url
     FROM auth.users u JOIN public.profiles p ON p.id = u.id
     WHERE (to_jsonb(u)->>'deleted_at') IS NULL AND coalesce((to_jsonb(u)->>'is_anonymous')::boolean, false) = false
     ORDER BY u.created_at, u.id`);
  const overrides = opts.emailMap ? JSON.parse(readFileSync(opts.emailMap, 'utf8')) : {};
  const mapped = new Map(Object.entries(overrides).map(([key, value]) => [key.includes('@') ? normalizeEmail(key) : key, value]));
  const list = [];
  const withoutEmail = [];
  for (const row of rows) {
    const chosen = mapped.get(row.user_id) ?? (row.email ? mapped.get(normalizeEmail(row.email)) : undefined) ?? row.email;
    if (!chosen) {
      withoutEmail.push(row.user_id);
      continue;
    }
    list.push({ ...row, email_norm: normalizeEmail(chosen), overridden: normalizeEmail(chosen) !== normalizeEmail(row.email ?? '') });
  }
  const seen = new Map();
  for (const identity of list) seen.set(identity.email_norm, [...(seen.get(identity.email_norm) ?? []), identity.user_id]);
  const duplicates = [...seen.values()].filter((ids) => ids.length > 1);
  if (duplicates.length) throw new Refusal(`Two accounts share one Google email: ${duplicates.map((ids) => ids.join(' & ')).join('; ')}`);
  return { list, withoutEmail };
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

async function run(opts) {
  const started = Date.now();
  refuseEndpoints(opts);
  const source = await connect(opts.source, true);
  const target = await connect(opts.target, !opts.execute);
  const report = { mode: opts.execute ? 'execute' : 'dry-run' };
  try {
    refuseTarget(await readiness(target));
    const sourceTables = await tables(source);
    const plan = await schemaPlan(source, target, sourceTables, opts);
    const copyList = plan.copies.map((entry) => entry.table);
    report.skipped = sourceTables.filter((table) => opts.skip.has(table));
    report.schema = { problems: plan.problems, drift: plan.drift, extraTargetTables: plan.extraTargetTables };
    report.sourceRows = await counts(source, copyList);
    const targetRows = await counts(target, copyList);
    report.nonEmptyTarget = Object.entries(targetRows).filter(([, n]) => n > 0).map(([table]) => table);
    if (opts.identitiesOut || opts.showEmails) {
      const { list, withoutEmail } = await identities(source, opts);
      report.identities = { exported: list.length, overridden: list.filter((i) => i.overridden).length, withoutEmail };
      if (opts.identitiesOut) writeFileSync(opts.identitiesOut, identitiesFile(list, opts.identitiesOut), { mode: 0o600 });
      if (opts.showEmails) for (const i of list) console.log(`${i.user_id}\t${i.email_norm}`);
    }
    if (plan.problems.length) throw new Refusal(`Schema mismatch:\n  ${plan.problems.join('\n  ')}`);
    if (Object.keys(plan.drift).length && !opts.allowDrift) {
      throw new Refusal(`Schema drift (pass --allow-schema-drift to accept):\n${JSON.stringify(plan.drift, null, 2)}`);
    }
    if (!opts.execute) return report;
    if (report.nonEmptyTarget.length && !opts.truncate) {
      throw new Refusal(`Target tables already hold rows (pass --truncate-target on a Neon rehearsal): ${report.nonEmptyTarget.join(', ')}`);
    }
    await target.query('SET LOCAL session_replication_role = replica');
    if (opts.truncate && copyList.length) await target.query(`TRUNCATE ${copyList.map(qualified).join(', ')} CASCADE`);
    report.copied = {};
    for (const entry of plan.copies) report.copied[entry.table] = await copyTable(source, target, entry);
    const sourceSequences = await sequences(source);
    const targetSequences = new Set((await sequences(target)).map((s) => s.name));
    for (const seq of sourceSequences) {
      if (!targetSequences.has(seq.name)) throw new Refusal(`Sequence ${seq.name} is missing in target`);
      if (seq.last_value === null) await target.query(`ALTER SEQUENCE ${qualified(seq.name)} RESTART`);
      else await target.query('SELECT setval($1::regclass, $2::bigint, true)', [qualified(seq.name), seq.last_value]);
    }
    await target.query('SET LOCAL session_replication_role = origin');
    const mismatches = [];
    report.checksums = {};
    for (const entry of plan.copies) {
      const [from, to] = await Promise.all([checksum(source, entry.table, []), checksum(target, entry.table, entry.targetOnly)]);
      report.checksums[entry.table] = { rows: from.rows, sum: from.sum };
      if (from.rows !== to.rows || from.sum !== to.sum) mismatches.push(`${entry.table}: ${from.rows}/${from.sum} -> ${to.rows}/${to.sum}`);
    }
    const afterSequences = new Map((await sequences(target)).map((s) => [s.name, s.last_value]));
    for (const seq of sourceSequences) {
      if (afterSequences.get(seq.name) !== seq.last_value) mismatches.push(`sequence ${seq.name}: ${seq.last_value} -> ${afterSequences.get(seq.name)}`);
    }
    report.sequences = sourceSequences.length;
    const broken = await orphans(target, copyList);
    if (mismatches.length || broken.length) {
      await target.query('ROLLBACK');
      report.mismatches = mismatches;
      report.orphans = broken;
      throw new Mismatch(`Verification failed, target rolled back:\n  ${[...mismatches, ...broken].join('\n  ')}`);
    }
    await target.query('COMMIT');
    report.committed = true;
    return report;
  } finally {
    report.elapsedMs = Date.now() - started;
    if (opts.report) writeFileSync(opts.report, `${JSON.stringify(report, null, 2)}\n`);
    await source.query('ROLLBACK').catch(() => undefined);
    await target.query('ROLLBACK').catch(() => undefined);
    await Promise.all([source.end(), target.end()]);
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
    committed: Boolean(report.committed),
    elapsedMs: report.elapsedMs,
  };
  console.log(JSON.stringify(summary, null, 2));
} catch (error) {
  console.error(error instanceof Refusal || error instanceof Mismatch ? error.message : error);
  process.exit(error instanceof Refusal ? 2 : 1);
}
