#!/usr/bin/env node
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import pg from 'pg';

const SCHEMA = 'cgdb';
const SCHEMA_DIR = new URL('../../infra/catalog-db/neon/', import.meta.url);
const SEARCH_INDEXES = [
  'catalog_title_search', 'catalog_index_title_words', 'catalog_index_title_initials', 'catalog_index_alias_words',
  'catalog_index_alias_overflow', 'catalog_index_priority', 'published_games_release', 'published_games_release_end',
  'published_games_rating', 'published_games_year', 'published_games_announced', 'published_games_upcoming',
];
const ANALYZE_FIRST = ['cgdb.published_games', 'cgdb.catalog_index'];
const SUPABASE_HOST = /(^|\.)(supabase\.(co|com|net|in)|pooler\.supabase\.com)$/i;
const SESSION = "SET statement_timeout = 0; SET search_path = pg_catalog; SET TIME ZONE 'UTC'; SET DateStyle = 'ISO, YMD'; SET IntervalStyle = 'postgres'; SET bytea_output = 'hex'; SET extra_float_digits = 1";
const BATCH_ROWS = 1000;

class Refusal extends Error {}
class Mismatch extends Error {}

const usage = `Usage: SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... node scripts/migration/cgdb-to-neon.mjs [options]

Copies the cgdb catalog schema from Supabase to the Neon clube-cgdb database.

  --dry-run          plan only (default); with --apply-schema the schema is applied and rolled back
  --execute          copy every cgdb table in one target transaction, verify, then commit and ANALYZE
  --apply-schema     apply infra/catalog-db/neon/*.sql (idempotent) in the same target transaction first
  --truncate-target  empty the target cgdb tables first (TRUNCATE without CASCADE)
  --report <file>    write the JSON report to a file`;

function options(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    options: {
      'dry-run': { type: 'boolean' },
      execute: { type: 'boolean' },
      'apply-schema': { type: 'boolean' },
      'truncate-target': { type: 'boolean' },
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
    applySchema: Boolean(values['apply-schema']),
    truncate: Boolean(values['truncate-target']),
    report: values.report,
  };
}

function endpoint(url, label) {
  if (!URL.canParse(url)) throw new Refusal(`${label} is not a database URL.`);
  const parsed = new URL(url);
  const host = (parsed.searchParams.get('host') ?? parsed.hostname).toLowerCase().replace(/\.+$/, '');
  if (!host) throw new Refusal(`${label} must name its host.`);
  return { host, port: parsed.port || '5432', database: decodeURIComponent(parsed.pathname.slice(1)) || 'postgres' };
}

function refuseEndpoints(opts) {
  const source = endpoint(opts.source, 'SOURCE_DATABASE_URL');
  const target = endpoint(opts.target, 'TARGET_DATABASE_URL');
  if (opts.source === opts.target || (source.host === target.host && source.port === target.port && source.database === target.database)) {
    throw new Refusal('Source and target are the same database.');
  }
  if (SUPABASE_HOST.test(target.host)) {
    throw new Refusal('The target looks like Supabase. This script only writes to the Neon clube-cgdb database.');
  }
}

const ident = (name) => `"${name.replaceAll('"', '""')}"`;
const qualified = (table) => table.split('.').map(ident).join('.');

async function connect(url, mode) {
  const client = new pg.Client({ connectionString: url, application_name: 'cgdb-to-neon' });
  await client.connect();
  await client.query(SESSION);
  await client.query(mode === 'snapshot' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : mode === 'read' ? 'BEGIN READ ONLY' : 'BEGIN');
  return client;
}

async function refuseSourceRole(source) {
  await source.query('SET LOCAL row_security = off');
  const { rows: [role] } = await source.query(
    'SELECT rolname AS name, rolsuper OR rolbypassrls AS bypass FROM pg_roles WHERE rolname = current_user');
  if (!role?.bypass) {
    throw new Refusal(`Source role ${role?.name ?? '(unknown)'} has neither SUPERUSER nor BYPASSRLS, so row level security could hide catalog rows.`);
  }
  return role.name;
}

async function refuseTarget(target) {
  const { rows: [state] } = await target.query(
    `SELECT to_regnamespace('supabase_migrations') IS NULL AND to_regnamespace('storage') IS NULL AND to_regclass('auth.users') IS NULL AS not_supabase,
            to_regclass('public.profiles') IS NULL AND to_regclass('public.club_memberships') IS NULL AS not_app`);
  if (!state.not_supabase) throw new Refusal('The target looks like Supabase. This script only writes to the Neon clube-cgdb database.');
  if (!state.not_app) throw new Refusal('The target holds the app schema. Point TARGET_DATABASE_URL at the Neon clube-cgdb database.');
}

function schemaFiles() {
  return readdirSync(SCHEMA_DIR).filter((name) => name.endsWith('.sql')).sort();
}

async function applySchema(target) {
  const applied = [];
  for (const name of schemaFiles()) {
    await target.query(readFileSync(new URL(name, SCHEMA_DIR), 'utf8'));
    applied.push(name);
  }
  return applied;
}

async function describe(db) {
  const { rows: columns } = await db.query(
    `SELECT n.nspname || '.' || c.relname AS tbl, a.attname AS col, format_type(a.atttypid, a.atttypmod) AS type,
            a.attnotnull AS not_null, pg_get_expr(d.adbin, d.adrelid) AS default_expr,
            a.attgenerated AS generated, a.attidentity AS identity
     FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
     LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
     WHERE n.nspname = $1 AND c.relkind IN ('r', 'p') AND NOT c.relispartition AND a.attnum > 0 AND NOT a.attisdropped
     ORDER BY 1, a.attnum`, [SCHEMA]);
  const tables = new Map();
  for (const column of columns) {
    if (!tables.has(column.tbl)) tables.set(column.tbl, new Map());
    tables.get(column.tbl).set(column.col, column);
  }
  const keys = async (sql) => new Set((await db.query(sql, [SCHEMA])).rows.map((row) => row.key));
  return {
    tables,
    constraints: await keys(
      `SELECT n.nspname || '.' || c.relname || ':' || con.conname || ':' || pg_get_constraintdef(con.oid) AS key
       FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = $1`),
    indexes: await keys(
      `SELECT pg_get_indexdef(i.indexrelid) AS key
       FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = $1`),
    grants: await keys(
      `SELECT n.nspname || '.' || c.relname || ':' || r.rolname || ':' || x.privilege_type AS key
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, aclexplode(c.relacl) x JOIN pg_roles r ON r.oid = x.grantee
       WHERE n.nspname = $1 AND r.rolname LIKE 'catalog\\_%'
       UNION ALL
       SELECT n.nspname || '.' || c.relname || '.' || a.attname || ':' || r.rolname || ':' || x.privilege_type
       FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace, aclexplode(a.attacl) x
       JOIN pg_roles r ON r.oid = x.grantee
       WHERE n.nspname = $1 AND r.rolname LIKE 'catalog\\_%'`),
    indexNames: await keys(
      `SELECT ic.relname AS key FROM pg_index i JOIN pg_class ic ON ic.oid = i.indexrelid JOIN pg_namespace n ON n.oid = ic.relnamespace
       WHERE n.nspname = $1`),
  };
}

function columnProblems(table, from, to) {
  const problems = [];
  for (const [name, column] of from) {
    const peer = to.get(name);
    if (!peer) {
      problems.push(`${table}.${name}: missing in target`);
      continue;
    }
    for (const field of ['type', 'not_null', 'default_expr', 'generated', 'identity']) {
      if (peer[field] !== column[field]) problems.push(`${table}.${name}: ${field} ${JSON.stringify(column[field])} in source, ${JSON.stringify(peer[field])} in target`);
    }
  }
  for (const column of to.values()) {
    if (!from.has(column.col) && column.not_null && column.default_expr === null && !column.generated && !column.identity) {
      problems.push(`${table}.${column.col}: required in target only`);
    }
  }
  return problems;
}

function copyOrder(tables, edges) {
  const pending = new Map(tables.map((table) => [table, new Set()]));
  for (const { child, parent } of edges) if (child !== parent && pending.has(child) && pending.has(parent)) pending.get(child).add(parent);
  const order = [];
  while (pending.size) {
    const ready = [...pending].filter(([, parents]) => [...parents].every((parent) => !pending.has(parent))).map(([table]) => table).sort();
    if (!ready.length) throw new Refusal(`Foreign keys form a cycle between: ${[...pending.keys()].join(', ')}`);
    for (const table of ready) {
      order.push(table);
      pending.delete(table);
    }
  }
  return order;
}

async function foreignKeys(db) {
  const { rows } = await db.query(
    `SELECT cn.nspname || '.' || c.relname AS child, pn.nspname || '.' || p.relname AS parent, con.conname AS name
     FROM pg_constraint con
     JOIN pg_class c ON c.oid = con.conrelid JOIN pg_namespace cn ON cn.oid = c.relnamespace
     JOIN pg_class p ON p.oid = con.confrelid JOIN pg_namespace pn ON pn.oid = p.relnamespace
     WHERE con.contype = 'f' AND (cn.nspname = $1 OR pn.nspname = $1)`, [SCHEMA]);
  return rows;
}

async function schemaPlan(source, target) {
  const [from, to] = await Promise.all([describe(source), describe(target)]);
  const problems = [];
  const copies = [];
  for (const [table, columns] of from.tables) {
    const peer = to.tables.get(table);
    if (!peer) {
      problems.push(`${table}: missing in target`);
      continue;
    }
    problems.push(...columnProblems(table, columns, peer));
    copies.push({
      table,
      columns: [...columns.values()].map((column) => ({ name: column.col, type: column.type, generated: Boolean(column.generated) })),
      identityAlways: [...peer.values()].some((column) => column.identity === 'a'),
    });
  }
  for (const key of from.constraints) if (!to.constraints.has(key)) problems.push(`constraint missing in target: ${key}`);
  for (const key of from.indexes) if (!to.indexes.has(key)) problems.push(`index missing in target: ${key}`);
  for (const key of from.grants) if (!to.grants.has(key)) problems.push(`grant missing in target: ${key}`);
  for (const name of SEARCH_INDEXES) if (!to.indexNames.has(name)) problems.push(`search index missing in target: ${SCHEMA}.${name}`);
  const order = copyOrder(copies.map((copy) => copy.table), await foreignKeys(source));
  return {
    problems,
    copies: order.map((table) => copies.find((copy) => copy.table === table)),
    extraTargetTables: [...to.tables.keys()].filter((table) => !from.tables.has(table)),
    extraTargetIndexes: [...to.indexes].filter((key) => !from.indexes.has(key)).sort(),
  };
}

const rowText = (copy) => `to_json(ARRAY[${copy.columns.map((column) => `t.${ident(column.name)}::text`).join(', ')}])::text`;

async function counts(db, tables) {
  const result = {};
  for (const table of tables) result[table] = Number((await db.query(`SELECT count(*)::bigint AS n FROM ONLY ${qualified(table)}`)).rows[0].n);
  return result;
}

async function checksum(db, copy) {
  const { rows: [row] } = await db.query(
    `SELECT count(*)::bigint AS rows, md5(coalesce(string_agg(h, '' ORDER BY h), '')) AS sum
     FROM (SELECT md5(${rowText(copy)}) AS h FROM ONLY ${qualified(copy.table)} t) x`);
  return { rows: Number(row.rows), sum: row.sum };
}

async function copyTable(source, target, copy) {
  const writable = copy.columns.map((column, index) => ({ ...column, index })).filter((column) => !column.generated);
  const insert = `INSERT INTO ${qualified(copy.table)} (${writable.map((column) => ident(column.name)).join(', ')})
    ${copy.identityAlways ? 'OVERRIDING SYSTEM VALUE ' : ''}SELECT ${writable.map((column) => `(r->>${column.index})::${column.type}`).join(', ')}
    FROM jsonb_array_elements($1::jsonb) r`;
  await source.query(`DECLARE copy_rows NO SCROLL CURSOR FOR SELECT ${rowText(copy)} AS r FROM ONLY ${qualified(copy.table)} t`);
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

async function ownedSequences(db) {
  const { rows } = await db.query(
    `SELECT sn.nspname || '.' || sc.relname AS name, tn.nspname || '.' || t.relname AS tbl, a.attname AS col,
            s.seqincrement::text AS increment, s.seqstart::text AS start
     FROM pg_sequence s
     JOIN pg_class sc ON sc.oid = s.seqrelid JOIN pg_namespace sn ON sn.oid = sc.relnamespace
     JOIN pg_depend d ON d.objid = s.seqrelid AND d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
     JOIN pg_class t ON t.oid = d.refobjid JOIN pg_namespace tn ON tn.oid = t.relnamespace
     JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
     WHERE tn.nspname = $1 ORDER BY 1`, [SCHEMA]);
  return rows;
}

async function sequenceState(db, name) {
  const { rows: [row] } = await db.query(`SELECT last_value::text AS last_value, is_called FROM ${qualified(name)}`);
  return row;
}

async function restartSequences(source, target) {
  const [from, to] = await Promise.all([ownedSequences(source), ownedSequences(target)]);
  const restarted = [];
  for (const seq of from) {
    const peer = to.find((candidate) => candidate.tbl === seq.tbl && candidate.col === seq.col);
    if (!peer) throw new Refusal(`Sequence for ${seq.tbl}.${seq.col} is missing in target`);
    if (BigInt(seq.increment) <= 0n || BigInt(peer.increment) <= 0n) throw new Refusal(`Sequence ${seq.name} does not ascend`);
    const state = await sequenceState(source, seq.name);
    const sourceNext = state.is_called ? BigInt(state.last_value) + BigInt(seq.increment) : BigInt(state.last_value);
    const { rows: [max] } = await target.query(`SELECT COALESCE(MAX(${ident(seq.col)}) + 1, 1)::text AS next FROM ONLY ${qualified(seq.tbl)}`);
    const next = sourceNext > BigInt(max.next) ? sourceNext : BigInt(max.next);
    await target.query(`ALTER SEQUENCE ${qualified(peer.name)} RESTART WITH ${next.toString()}`);
    restarted.push({ name: peer.name, next: next.toString() });
  }
  return restarted;
}

async function externalReferences(target, tables) {
  const keys = (await foreignKeys(target))
    .filter(({ child, parent }) => tables.includes(parent) && !tables.includes(child))
    .map((fk) => `${fk.child}.${fk.name} -> ${fk.parent}`);
  const { rows: heirs } = await target.query(
    `SELECT cn.nspname || '.' || c.relname AS child, pn.nspname || '.' || p.relname AS parent
     FROM pg_inherits i
     JOIN pg_class c ON c.oid = i.inhrelid JOIN pg_namespace cn ON cn.oid = c.relnamespace
     JOIN pg_class p ON p.oid = i.inhparent JOIN pg_namespace pn ON pn.oid = p.relnamespace
     WHERE pn.nspname = $1 ORDER BY 1`, [SCHEMA]);
  const inherited = heirs
    .filter(({ child, parent }) => tables.includes(parent) && !tables.includes(child))
    .map(({ child, parent }) => `${child} inherits ${parent}`);
  return [...keys, ...inherited];
}

async function run(opts) {
  const started = Date.now();
  refuseEndpoints(opts);
  const report = { mode: opts.execute ? 'execute' : 'dry-run', applySchema: opts.applySchema };
  const source = await connect(opts.source, 'snapshot');
  let target;
  try {
    target = await connect(opts.target, opts.execute || opts.applySchema ? 'write' : 'read');
    report.sourceRole = await refuseSourceRole(source);
    await refuseTarget(target);
    if (opts.applySchema) report.schemaFiles = await applySchema(target);
    const plan = await schemaPlan(source, target);
    const tables = plan.copies.map((copy) => copy.table);
    report.schema = { problems: plan.problems, extraTargetTables: plan.extraTargetTables, extraTargetIndexes: plan.extraTargetIndexes };
    report.copyOrder = tables;
    report.sourceRows = await counts(source, tables);
    const targetRows = await counts(target, tables);
    report.nonEmptyTarget = Object.entries(targetRows).filter(([, n]) => n > 0).map(([table]) => table);
    if (plan.problems.length) throw new Refusal(`Schema mismatch:\n  ${plan.problems.join('\n  ')}`);
    if (!opts.execute) return report;

    if (report.nonEmptyTarget.length) {
      if (!opts.truncate) throw new Refusal(`Target tables already hold rows (pass --truncate-target to replace them): ${report.nonEmptyTarget.join(', ')}`);
      const external = await externalReferences(target, tables);
      if (external.length) {
        throw new Refusal(`Tables outside cgdb reference or inherit the catalog, refusing to truncate: ${external.join(', ')}`);
      }
      await target.query(`TRUNCATE ${tables.map((table) => `ONLY ${qualified(table)}`).join(', ')}`);
      report.truncated = report.nonEmptyTarget;
    }
    report.copied = {};
    for (const copy of plan.copies) report.copied[copy.table] = await copyTable(source, target, copy);
    report.sequences = await restartSequences(source, target);

    const mismatches = [];
    report.checksums = {};
    for (const copy of plan.copies) {
      const [from, to] = await Promise.all([checksum(source, copy), checksum(target, copy)]);
      report.checksums[copy.table] = from;
      if (from.rows !== to.rows || from.sum !== to.sum) mismatches.push(`${copy.table}: ${from.rows}/${from.sum} -> ${to.rows}/${to.sum}`);
    }
    for (const seq of report.sequences) {
      const state = await sequenceState(target, seq.name);
      if (state.last_value !== seq.next || state.is_called) mismatches.push(`sequence ${seq.name}: expected next ${seq.next}`);
    }
    if (mismatches.length) {
      await target.query('ROLLBACK');
      report.mismatches = mismatches;
      throw new Mismatch(`Verification failed, target rolled back:\n  ${mismatches.join('\n  ')}`);
    }
    await target.query('COMMIT');
    report.committed = true;
    const analyzed = [...ANALYZE_FIRST.filter((table) => tables.includes(table)), ...tables.filter((table) => !ANALYZE_FIRST.includes(table))];
    await target.query(`ANALYZE ${analyzed.map(qualified).join(', ')}`);
    report.analyzed = analyzed;
    return report;
  } finally {
    report.elapsedMs = Date.now() - started;
    if (opts.report) writeFileSync(opts.report, `${JSON.stringify(report, null, 2)}\n`);
    await source.query('ROLLBACK').catch(() => undefined);
    await source.end();
    if (target) {
      await target.query('ROLLBACK').catch(() => undefined);
      await target.end();
    }
  }
}

try {
  const report = await run(options());
  console.log(JSON.stringify({
    mode: report.mode,
    applySchema: report.applySchema,
    sourceRole: report.sourceRole,
    tables: report.copyOrder.length,
    rows: Object.values(report.sourceRows).reduce((sum, n) => sum + n, 0),
    nonEmptyTarget: report.nonEmptyTarget,
    extraTargetTables: report.schema.extraTargetTables,
    committed: Boolean(report.committed),
    analyzed: report.analyzed ?? [],
    elapsedMs: report.elapsedMs,
  }, null, 2));
} catch (error) {
  console.error(error instanceof Refusal || error instanceof Mismatch ? error.message : error);
  process.exit(error instanceof Refusal ? 2 : 1);
}
