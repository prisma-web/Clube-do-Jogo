#!/usr/bin/env node
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MIGRATIONS_DIR = 'supabase/migrations';
export const APPROVAL_MARKER = /^[ \t]*--[ \t]*ci:[ \t]*destructive-approved[ \t]+(\S.*?)[ \t]*$/m;
const BLOCK_START = '\u0001';
const BLOCK_END = '\u0002';
const DOLLAR_TAG = /\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/y;
const FILE_NAME = /^(\d{14})_([a-z0-9_]+)\.sql$/;
const NAME = String.raw`(?:"Q\d+"|[A-Z_][A-Z0-9_$]*)`;
const TABLE = String.raw`(?:ONLY\s+)?(${NAME}(?:\.${NAME})?)`;

const UPDATE_HEAD = new RegExp(String.raw`\bUPDATE\s+${TABLE}(?:\s+(?:AS\s+)?${NAME})?\s+SET\b`);
const ALTER_TABLE_HEAD = new RegExp(String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?${TABLE}\s*`);
const DROP_CONSTRAINT = new RegExp(String.raw`^DROP\s+CONSTRAINT\s+(?:IF\s+EXISTS\s+)?(${NAME})`);
const ADD_CONSTRAINT = new RegExp(String.raw`^ADD\s+CONSTRAINT\s+(${NAME})`);
const TOUCHED_TABLE = [
  ALTER_TABLE_HEAD,
  UPDATE_HEAD,
  new RegExp(String.raw`\bDELETE\s+FROM\s+${TABLE}`),
  new RegExp(String.raw`\bTRUNCATE\s+(?:TABLE\s+)?${TABLE}`),
  new RegExp(String.raw`\bINSERT\s+INTO\s+${TABLE}`),
];

export const DESTRUCTIVE_RULES = [
  {
    id: 'drop-object',
    reason: 'DROP of a table, schema, function, type, view, sequence, domain or extension',
    matches: ({ sql }) => /\bDROP\s+(?:TABLE|SCHEMA|FUNCTION|PROCEDURE|TYPE|DOMAIN|SEQUENCE|EXTENSION|(?:MATERIALIZED\s+)?VIEW)\b/.test(sql),
  },
  {
    id: 'drop-column',
    reason: 'ALTER TABLE ... DROP COLUMN',
    matches: ({ actions }) => actions.some(action => /^DROP\s+/.test(action) && !/^DROP\s+CONSTRAINT\b/.test(action)),
  },
  {
    id: 'drop-constraint',
    reason: 'DROP CONSTRAINT without a later ADD CONSTRAINT of the same name in the file',
    matches: ({ actions }, index, statements) =>
      actions.some(action => {
        const name = action.match(DROP_CONSTRAINT)?.[1];
        return name && !statements.slice(index + 1).some(later => later.actions.some(a => a.match(ADD_CONSTRAINT)?.[1] === name));
      }),
  },
  {
    id: 'alter-column-type',
    reason: 'ALTER COLUMN ... TYPE rewrites the column',
    matches: ({ actions }) => actions.some(action => /^ALTER\s+(?:COLUMN\s+)?\S+\s+(?:SET\s+DATA\s+)?TYPE\b/.test(action)),
  },
  {
    id: 'rename',
    reason: 'RENAME breaks the code that is live',
    matches: ({ sql }) => /\bALTER\b/.test(sql) && /\bRENAME\b/.test(sql),
  },
  {
    id: 'truncate',
    reason: 'TRUNCATE',
    matches: ({ sql }) => /\bTRUNCATE\b/.test(sql),
  },
  {
    id: 'delete',
    reason: 'DELETE',
    matches: ({ sql }) => /\bDELETE\s+FROM\b/.test(sql),
  },
  {
    id: 'update-without-where',
    reason: 'UPDATE without WHERE rewrites every row',
    matches: ({ sql }) => {
      const head = sql.match(UPDATE_HEAD);
      return Boolean(head) && !/\bWHERE\b/.test(topLevel(sql.slice(head.index + head[0].length)));
    },
  },
  {
    id: 'data-modifying-cte',
    reason: 'WITH ... UPDATE/DELETE',
    matches: ({ sql }) => /^WITH\b/.test(sql) && /\b(?:UPDATE|DELETE)\b/.test(sql),
  },
  {
    id: 'dynamic-sql',
    reason: 'EXECUTE of dynamic SQL inside a DO block cannot be scanned',
    matches: ({ sql, inBlock }) => inBlock && /\bEXECUTE\b(?!\s+(?:FUNCTION|PROCEDURE)\b)/.test(sql),
  },
  {
    id: 'transaction-control',
    reason: 'transaction control other than one leading BEGIN and one trailing COMMIT splits the transaction that records the version',
    approvable: false,
    matches: ({ sql, inBlock }, index, statements) =>
      !inBlock &&
      /^(?:BEGIN|START\s+TRANSACTION|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE)\b/.test(sql) &&
      !(index === 0 && sql === 'BEGIN' && statements.at(-1).sql === 'COMMIT') &&
      !(index === statements.length - 1 && sql === 'COMMIT' && statements[0].sql === 'BEGIN'),
  },
];

function topLevel(sql) {
  let depth = 0;
  let out = '';
  for (const ch of sql) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (depth === 0) out += ch;
  }
  return out;
}

function splitTopLevel(sql, separator) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < sql.length; i += 1) {
    if (sql[i] === '(') depth += 1;
    else if (sql[i] === ')') depth -= 1;
    else if (sql[i] === separator && depth === 0) {
      parts.push(sql.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(sql.slice(start));
  return parts.map(part => part.trim()).filter(Boolean);
}

function readQuoted(sql, start, quote, backslashEscapes) {
  let i = start + 1;
  while (i < sql.length) {
    if (backslashEscapes && sql[i] === '\\') i += 2;
    else if (sql[i] === quote && sql[i + 1] === quote) i += 2;
    else if (sql[i] === quote) return i + 1;
    else i += 1;
  }
  throw new Error(`unterminated ${quote} quote starting at offset ${start}`);
}

function dollarTag(sql, at) {
  DOLLAR_TAG.lastIndex = at;
  return DOLLAR_TAG.exec(sql)?.[0];
}

function normalize(sql, identifiers) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === '-' && next === '-') {
      const end = sql.indexOf('\n', i);
      i = end === -1 ? sql.length : end;
      out += ' ';
    } else if (ch === '/' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        const pair = sql.slice(i, i + 2);
        depth += pair === '/*' ? 1 : pair === '*/' ? -1 : 0;
        i += pair === '/*' || pair === '*/' ? 2 : 1;
      }
      out += ' ';
    } else if (ch === "'") {
      const escaped = /(?:^|[^A-Za-z0-9_$])[Ee]$/.test(sql.slice(Math.max(0, i - 2), i));
      i = readQuoted(sql, i, "'", escaped);
      out += "''";
    } else if (ch === '"') {
      const end = readQuoted(sql, i, '"', false);
      const name = sql.slice(i, end);
      if (!identifiers.has(name)) identifiers.set(name, `"Q${identifiers.size}"`);
      out += identifiers.get(name);
      i = end;
    } else if (ch === '$' && !/[A-Za-z0-9_$]/.test(sql[i - 1] ?? '') && dollarTag(sql, i)) {
      const tag = dollarTag(sql, i);
      const end = sql.indexOf(tag, i + tag.length);
      if (end === -1) throw new Error(`unterminated ${tag} body starting at offset ${i}`);
      const body = sql.slice(i + tag.length, end);
      out += /\bDO(?:\s+LANGUAGE\s+\S+)?\s*$/i.test(out) ? ` $$; ${BLOCK_START} ${normalize(body, identifiers)} ; ${BLOCK_END} ` : ' $$ ';
      i = end + tag.length;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

export function sqlStatements(sql) {
  const flat = normalize(sql, new Map()).toUpperCase();
  const statements = [];
  let inBlock = 0;
  for (const raw of flat.split(';')) {
    let text = raw;
    while (text.includes(BLOCK_START) || text.includes(BLOCK_END)) {
      inBlock += text.includes(BLOCK_START) ? 1 : -1;
      text = text.replace(text.includes(BLOCK_START) ? BLOCK_START : BLOCK_END, ' ');
    }
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const alter = clean.match(ALTER_TABLE_HEAD);
    const actions = alter ? splitTopLevel(clean.slice(alter.index + alter[0].length), ',') : [];
    statements.push({ sql: clean, inBlock: inBlock > 0, actions });
  }
  return statements;
}

export function destructiveFindings(sql) {
  const statements = sqlStatements(sql);
  return statements.flatMap((statement, index) =>
    DESTRUCTIVE_RULES.filter(rule => rule.matches(statement, index, statements)).map(rule => ({
      rule: rule.id,
      reason: rule.reason,
      approvable: rule.approvable !== false,
      statement: statement.sql.length > 160 ? `${statement.sql.slice(0, 157)}...` : statement.sql,
    })),
  );
}

export function approvalReason(sql) {
  return sql.match(APPROVAL_MARKER)?.[1] ?? null;
}

export function touchedTables(sql) {
  const tables = new Set();
  for (const { sql: statement } of sqlStatements(sql)) {
    for (const pattern of TOUCHED_TABLE) {
      const name = statement.match(pattern)?.[1];
      if (name && !name.startsWith('"')) tables.add(name.toLowerCase().includes('.') ? name.toLowerCase() : `public.${name.toLowerCase()}`);
    }
  }
  return [...tables].sort();
}

export function readMigrations(dir) {
  return readdirSync(dir)
    .sort()
    .map(file => ({ file, path: join(dir, file), sql: readFileSync(join(dir, file), 'utf8') }));
}

function baselineHelp(migrations) {
  const rows = migrations.map(m => `  ('${m.version}', '${m.name}')`).join(',\n');
  return [
    'Production has no recorded migration history, so CI cannot tell what is already applied.',
    'Baseline it once by hand: record every version that is already live, then rerun this workflow.',
    'Delete any row below whose migration is NOT yet applied in production; CI applies those after the baseline.',
    '',
    'CREATE SCHEMA IF NOT EXISTS supabase_migrations;',
    'CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text);',
    'INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES',
    `${rows}`,
    'ON CONFLICT (version) DO NOTHING;',
  ].join('\n');
}

function parseFiles(files) {
  const refusals = [];
  const migrations = [];
  for (const entry of files) {
    const match = entry.file.match(FILE_NAME);
    if (!match) refusals.push(`${entry.file}: name must be YYYYMMDDHHMMSS_lower_snake_description.sql`);
    else migrations.push({ ...entry, version: match[1], name: match[2] });
  }
  const versions = migrations.map(m => m.version);
  const duplicated = versions.filter((v, i) => versions.indexOf(v) !== i);
  for (const version of new Set(duplicated)) refusals.push(`version ${version} is used by more than one file`);
  migrations.sort((a, b) => a.version.localeCompare(b.version));
  return { migrations, refusals };
}

function scanDestructive(migrations) {
  const refusals = [];
  const notes = [];
  for (const migration of migrations) {
    const findings = destructiveFindings(migration.sql);
    if (findings.length === 0) continue;
    const reason = approvalReason(migration.sql);
    const blocking = findings.filter(f => !reason || !f.approvable);
    for (const f of findings.filter(f => !blocking.includes(f))) {
      notes.push(`${migration.file}: ${f.rule} approved (${reason}): ${f.statement}`);
    }
    if (blocking.length > 0) {
      refusals.push(
        [
          `${migration.file} has destructive or irreversible statements:`,
          ...blocking.map(f => `  [${f.rule}] ${f.reason}: ${f.statement}`),
          blocking.every(f => f.approvable)
            ? 'If this is intended and the data is backed up, add a line `-- ci: destructive-approved <reason>` to the file.'
            : 'This cannot be approved; remove the statement.',
        ].join('\n'),
      );
    }
  }
  return { refusals, notes };
}

export function checkMigrations({ files, candidates }) {
  const parsed = parseFiles(files);
  const wanted = new Set(candidates);
  const scan = scanDestructive(parsed.migrations.filter(m => wanted.has(m.file)));
  const refusals = [...parsed.refusals, ...scan.refusals];
  return { ok: refusals.length === 0, refusals, notes: scan.notes };
}

export function planMigrations({ files, applied }) {
  const { migrations, refusals } = parseFiles(files);
  const notes = [];
  if (!applied || applied.length === 0) {
    return { ok: false, pending: [], refusals: [...refusals, baselineHelp(migrations)], notes };
  }

  const recorded = new Set(applied);
  const local = new Set(migrations.map(m => m.version));
  const newest = [...recorded].sort().at(-1);
  const oldestLocal = migrations[0]?.version;
  for (const version of [...recorded].filter(v => !local.has(v)).sort()) {
    if (oldestLocal && version >= oldestLocal) {
      refusals.push(`production records ${version}, which is not in ${MIGRATIONS_DIR}; commit that migration or reconcile the history`);
    } else {
      notes.push(`ignoring recorded version ${version}, older than every file in ${MIGRATIONS_DIR}`);
    }
  }

  const pending = migrations.filter(m => !recorded.has(m.version));
  const gap = pending.filter(m => m.version < newest);
  if (gap.length > 0) {
    refusals.push(
      [
        `history gap: production already records ${newest}, but these older migrations are not recorded:`,
        ...gap.map(m => `  ${m.file}`),
        'A human must check whether each one is live and either record it (if applied) or rename it to a newer version.',
      ].join('\n'),
    );
  }

  const scan = scanDestructive(pending);
  refusals.push(...scan.refusals);
  notes.push(...scan.notes);
  return { ok: refusals.length === 0, pending: refusals.length === 0 ? pending : [], refusals, notes };
}

const USAGE = `Usage:
  migrations-gate.mjs plan [--dir DIR] (--applied VERSIONS_FILE | --no-history)
  migrations-gate.mjs check [--dir DIR] FILE...
  migrations-gate.mjs tables FILE...`;

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = { command, dir: MIGRATIONS_DIR, applied: undefined, files: [] };
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--dir') options.dir = rest[++i];
    else if (rest[i] === '--applied') options.applied = rest[++i];
    else if (rest[i] === '--no-history') options.applied = null;
    else options.files.push(rest[i]);
  }
  return options;
}

function report(result) {
  for (const note of result.notes) console.error(`note: ${note}`);
  if (!result.ok) console.error(`REFUSED (${result.refusals.length}):\n\n${result.refusals.join('\n\n')}`);
  return result.ok;
}

function main(argv) {
  const options = parseArgs(argv);
  if (options.command === 'tables') {
    for (const file of options.files) for (const table of touchedTables(readFileSync(file, 'utf8'))) console.log(table);
    return 0;
  }
  if (options.command === 'check') {
    const result = checkMigrations({ files: readMigrations(resolve(options.dir)), candidates: options.files.map(f => basename(f)) });
    if (!report(result)) return 1;
    console.error(`Checked ${options.files.length} file(s): no refusal.`);
    return 0;
  }
  if (options.command !== 'plan' || options.applied === undefined) {
    console.error(USAGE);
    return 2;
  }
  const applied = options.applied === null ? null : readFileSync(options.applied, 'utf8').split('\n').map(v => v.trim()).filter(Boolean);
  const result = planMigrations({ files: readMigrations(resolve(options.dir)), applied });
  if (!report(result)) return 1;
  console.error(result.pending.length === 0 ? 'Nothing pending.' : `Pending (${result.pending.length}):`);
  for (const migration of result.pending) console.log(join(options.dir, migration.file));
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.slice(2));
