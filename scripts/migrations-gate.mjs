#!/usr/bin/env node
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MIGRATIONS_DIR = 'supabase/migrations';
const MULTI_CLUB_RELEASE = [
  '20261124010000', '20261124020000', '20261124030000', '20261124040000', '20261124050000', '20261124060000',
  '20261124070000', '20261124080000', '20261124090000', '20261124100000', '20261124110000', '20261124120000',
  '20261124130000', '20261124140000', '20261124150000', '20261124160000', '20261124170000', '20261124180000',
  '20261124190000', '20261124200000', '20261124210000', '20261124220000', '20261124230000', '20261124240000',
  '20261124250000', '20261125010000', '20261125020000', '20261126010000', '20261126020000', '20261126030000',
  '20261126040000', '20261126050000', '20261126060000', '20261126070000', '20261126080000', '20261126090000',
  '20261126100000', '20261126110000', '20261127010000', '20261127020000', '20261127030000', '20261127040000',
  '20261127050000', '20261127060000', '20261128010000', '20261129010000', '20261129030000', '20261129040000',
  '20261129050000',
];
export const LATE_MIGRATIONS = new Set(['20260910143000', '20261027090000', ...MULTI_CLUB_RELEASE]);
export const APPROVAL_MARKER = /^[ \t]*--[ \t]*ci:[ \t]*destructive-approved[ \t]+(\S.*?)[ \t]*$/m;
const NEON_LAYER_MARKER = /^[ \t]*--[ \t]*ci:[ \t]*neon-layer-updated[ \t]+\S/m;
const CATALOG_MARKER = /^[ \t]*--[ \t]*ci:[ \t]*catalog-neon-updated[ \t]+\S/m;
const NEON_CUTOVER = '20261214050100';
const CATALOG_MIRRORED = '20261215120000';
const CATALOG_NAME = /(?<![\w.$])CGDB\s*\.|\bSCHEMA\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?CGDB\b|\bSEARCH_PATH\b[^;]*\bCGDB\b/;
const NEON_LAYER = ['002_detach_auth_users_fks.sql', '003_neon_profile_lifecycle.sql', '004_live_schema.sql'];
const BLOCK_START = '\u0001';
const BLOCK_END = '\u0002';
const DOLLAR_TAG = /\$(?:[A-Za-z_\u0080-\uFFFF][A-Za-z0-9_\u0080-\uFFFF]*)?\$/y;
const QUOTE_CONTINUATION = /(?:[ \t\r\f\v]|--[^\n]*)*\n(?:\s|--[^\n]*)*'/y;
const UESCAPE = /UESCAPE(?![\p{L}\p{N}_$])/iuy;
const E_ESCAPE = /''|\\(?:([0-7]{1,3})|x([0-9A-Fa-f]{1,2})|u([0-9A-Fa-f]{4})|U([0-9A-Fa-f]{8})|([\s\S]))/g;
const E_CONTROL = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const IDENT_CHAR = /[A-Za-z0-9_$\u0080-\uFFFF]/;
const FILE_NAME = /^(\d{14})_([a-z0-9_]+)\.sql$/;
const NAME = String.raw`(?:"Q\d+"|[\p{L}_][\p{L}\p{N}_$]*)`;
const QUALIFIED = String.raw`${NAME}(?:\s*\.\s*${NAME}){0,2}(?![\p{L}\p{N}_$])`;
const TABLE = String.raw`(?:ONLY\s+)?(${QUALIFIED})(?:\s*\*)?`;
const sqlPattern = (source, flags = '') => new RegExp(source, `u${flags}`);
const word = (name, flags) => sqlPattern(String.raw`(?<![\p{L}\p{N}_$])(?:${name})(?![\p{L}\p{N}_$])`, flags);

const DO_HEAD = /\bDO(?:\s+LANGUAGE\s+\S+)?\s*$/i;
const ROUTINE_HEAD = new RegExp(String.raw`\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE)\s+(${QUALIFIED})\s*\([\s\S]*\bAS\s*$`, 'iu');
const ROUTINE_CREATE = sqlPattern(String.raw`^CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE)\s+(${QUALIFIED})\s*\(`);
const ATOMIC_BODY = word(String.raw`BEGIN\s+ATOMIC`);
const RETURN_BODY = word('RETURN');
const ATOMIC_END = sqlPattern(String.raw`(?:^|;)\s*(END)(?![\p{L}\p{N}_$])`, 'd');
const CALL = sqlPattern(String.raw`(?<![\p{L}\p{N}_$])(${NAME})\s*\(`, 'g');
const ROUTINE_DDL = /^(?:CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE|(?:CONSTRAINT\s+)?TRIGGER|POLICY)|ALTER\s+(?:FUNCTION|PROCEDURE|ROUTINE|POLICY)|DROP|GRANT|REVOKE|COMMENT)\b/;
const UPDATE_HEAD = sqlPattern(String.raw`\bUPDATE\s+${TABLE}(?:\s+(?:AS\s+)?${NAME})?\s+SET\b`);
const ALTER_TABLE_HEAD = sqlPattern(String.raw`\bALTER\s+(?:FOREIGN\s+)?TABLE\s+(?:IF\s+EXISTS\s+)?${TABLE}\s*`);
const DROP_CONSTRAINT = sqlPattern(String.raw`^DROP\s+CONSTRAINT\s+(?:IF\s+EXISTS\s+)?(${NAME})`);
const ADD_CONSTRAINT = sqlPattern(String.raw`^ADD\s+CONSTRAINT\s+(${NAME})`);
const TOUCHED_TABLE = [
  sqlPattern(String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?${TABLE}`),
  UPDATE_HEAD,
  sqlPattern(String.raw`\bDELETE\s+FROM\s+${TABLE}`),
  sqlPattern(String.raw`\bTRUNCATE\s+(?:TABLE\s+)?${TABLE}`),
  sqlPattern(String.raw`\bINSERT\s+INTO\s+${TABLE}`),
  sqlPattern(String.raw`\bMERGE\s+INTO\s+${TABLE}`),
  sqlPattern(String.raw`\bCREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${TABLE}`),
  sqlPattern(String.raw`\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?${TABLE}`),
];
const DROPPED_OBJECTS = [
  'TABLE', 'FOREIGN TABLE', 'VIEW', 'MATERIALIZED VIEW', 'SCHEMA', 'FUNCTION', 'PROCEDURE', 'ROUTINE', 'AGGREGATE',
  'TYPE', 'DOMAIN', 'SEQUENCE', 'EXTENSION', 'OWNED BY', 'DATABASE', 'ROLE', 'USER', 'GROUP', 'SERVER', 'PUBLICATION', 'RULE',
];
const DROP_OBJECT = new RegExp(String.raw`\bDROP\s+(?:${DROPPED_OBJECTS.map(o => o.replace(' ', String.raw`\s+`)).join('|')})\b`);

export const DESTRUCTIVE_RULES = [
  {
    id: 'drop-object',
    reason: 'DROP of a table, view, schema, routine, type, sequence, extension, role, group, or everything a role owns',
    matches: ({ sql }) => DROP_OBJECT.test(sql),
  },
  {
    id: 'drop-column',
    reason: 'ALTER [FOREIGN] TABLE ... DROP COLUMN',
    matches: ({ actions }) => actions.some(action => /^DROP\s+/.test(action) && !/^DROP\s+CONSTRAINT\b/.test(action)),
  },
  {
    id: 'drop-constraint',
    reason: 'DROP CONSTRAINT with CASCADE, or not re-added under the same name on the same table later in the file',
    matches: ({ table, actions }, index, { statements, ctx }) =>
      actions.some((action, at) => {
        const dropped = action.match(DROP_CONSTRAINT)?.[1];
        if (!dropped) return false;
        if (/\bCASCADE\b/.test(action)) return true;
        const name = nameKey(dropped, ctx);
        const readds = later => later.some(a => {
          const added = a.match(ADD_CONSTRAINT)?.[1];
          return added !== undefined && nameKey(added, ctx) === name;
        });
        return !readds(actions.slice(at + 1)) && !statements.slice(index + 1).some(s => s.table === table && readds(s.actions));
      }),
  },
  {
    id: 'alter-column-type',
    reason: 'ALTER COLUMN ... TYPE rewrites the column',
    matches: ({ actions }) => actions.some(action => /^ALTER\s+(?:COLUMN\s+)?\S+\s+(?:SET\s+DATA\s+)?TYPE\b/.test(action)),
  },
  {
    id: 'unparsed-alter-table',
    reason: 'ALTER TABLE whose table name the gate cannot read',
    matches: ({ sql, table }) => table === null && /\bALTER\s+(?:FOREIGN\s+)?TABLE\b/.test(sql),
  },
  {
    id: 'rename',
    reason: 'RENAME breaks the code that is live',
    matches: ({ sql }) => /\bALTER\b/.test(sql) && /\bRENAME\b/.test(sql),
  },
  {
    id: 'set-schema',
    reason: 'SET SCHEMA moves the object away from the name the live code uses',
    matches: ({ sql }) => /\bALTER\b.*\bSET\s+SCHEMA\b/.test(sql),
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
      return Boolean(head) && !/\bWHERE\b/.test(maskParens(sql.slice(head.index + head[0].length)));
    },
  },
  {
    id: 'merge',
    reason: 'MERGE can update or delete every row it matches',
    matches: ({ sql }) => /\bMERGE\s+INTO\b/.test(sql),
  },
  {
    id: 'data-modifying-cte',
    reason: 'WITH ... (UPDATE/DELETE ...)',
    matches: ({ sql }) => /\bWITH\b/.test(sql) && /\(\s*(?:UPDATE|DELETE)\b/.test(sql),
  },
  {
    id: 'dynamic-sql',
    reason: 'EXECUTE of dynamic SQL inside a DO block or routine cannot be scanned',
    matches: ({ sql, inBlock }) => inBlock && /\bEXECUTE\b(?!\s+(?:FUNCTION|PROCEDURE)\b)/.test(sql),
  },
  {
    id: 'calls-destructive-routine',
    reason: 'calls a function or procedure that this file defines with a destructive body',
    matches: ({ sql, calls }, index, { destructiveRoutines }) => !ROUTINE_DDL.test(sql) && destructiveRoutines.some(name => calls.has(name)),
  },
  {
    id: 'transaction-control',
    reason: 'transaction control other than one leading BEGIN and one trailing COMMIT splits the transaction that records the version',
    approvable: false,
    matches: ({ sql, inBlock }, index, { statements }) =>
      !inBlock &&
      /^(?:BEGIN|START\s+TRANSACTION|COMMIT|END|ROLLBACK|ABORT|SAVEPOINT|RELEASE|PREPARE\s+TRANSACTION)\b/.test(sql) &&
      !(index === 0 && sql === 'BEGIN' && statements.at(-1).sql === 'COMMIT') &&
      !(index === statements.length - 1 && sql === 'COMMIT' && statements[0].sql === 'BEGIN'),
  },
];

const PSQL_META_COMMAND = {
  rule: 'psql-meta-command',
  reason: 'psql meta-command (\\c, \\i, \\gexec, \\set, \\!, \\copy ...) acts outside the SQL the gate scans',
  approvable: false,
};

function maskParens(sql) {
  let depth = 0;
  let out = '';
  for (const ch of sql) {
    if (ch === '(') depth += 1;
    out += depth === 0 ? ch : ' ';
    if (ch === ')') depth -= 1;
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

function commentEnd(sql, i) {
  if (sql.startsWith('--', i)) {
    const end = sql.indexOf('\n', i);
    return end === -1 ? sql.length : end;
  }
  if (!sql.startsWith('/*', i)) return i;
  let depth = 1;
  let at = i + 2;
  while (at < sql.length && depth > 0) {
    const pair = sql.slice(at, at + 2);
    depth += pair === '/*' ? 1 : pair === '*/' ? -1 : 0;
    at += pair === '/*' || pair === '*/' ? 2 : 1;
  }
  if (depth > 0) throw new Error(`unterminated /* comment starting at offset ${i}`);
  return at;
}

function skipBlank(sql, i) {
  for (;;) {
    while (/\s/.test(sql[i] ?? '')) i += 1;
    const end = commentEnd(sql, i);
    if (end === i) return i;
    i = end;
  }
}

function codePoint(hex) {
  const value = parseInt(hex, 16);
  return value <= 0x10ffff ? String.fromCodePoint(value) : '\ufffd';
}

function decode(raw, mode, quote, escape) {
  const doubled = new RegExp(quote + quote, 'g');
  if (mode === 'plain') return raw.replace(doubled, quote);
  if (mode === 'E') {
    return raw.replace(E_ESCAPE, (all, oct, hex, u4, u8, other) => {
      if (all === "''") return "'";
      if (oct) return String.fromCharCode(parseInt(oct, 8));
      if (hex) return String.fromCharCode(parseInt(hex, 16));
      if (u4 || u8) return codePoint(u4 ?? u8);
      return E_CONTROL[other] ?? other;
    });
  }
  const e = escape.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
  return raw.replace(new RegExp(`${quote}${quote}|${e}(?:${e}|\\+([0-9A-Fa-f]{6})|([0-9A-Fa-f]{4}))`, 'g'), (all, six, four) =>
    all === quote + quote ? quote : six || four ? codePoint(six ?? four) : escape,
  );
}

function uescape(sql, end) {
  const at = skipBlank(sql, end);
  UESCAPE.lastIndex = at;
  if (!UESCAPE.exec(sql)) return { escape: '\\', end };
  const literal = skipBlank(sql, UESCAPE.lastIndex);
  if (sql[literal] !== "'" || sql[literal + 1] === "'" || sql[literal + 2] !== "'") {
    throw new Error(`UESCAPE at offset ${at} is not followed by a one-character '...' literal`);
  }
  return { escape: sql[literal + 1], end: literal + 3 };
}

function readText(sql, start, quote, mode) {
  let end = readQuoted(sql, start, quote, mode === 'E');
  let raw = sql.slice(start + 1, end - 1);
  while (quote === "'") {
    QUOTE_CONTINUATION.lastIndex = end;
    if (!QUOTE_CONTINUATION.exec(sql)) break;
    const next = QUOTE_CONTINUATION.lastIndex - 1;
    end = readQuoted(sql, next, "'", mode === 'E');
    raw += sql.slice(next + 1, end - 1);
  }
  const clause = mode === 'U' ? uescape(sql, end) : { escape: '\\', end };
  return { text: decode(raw, mode, quote, clause.escape), end: clause.end };
}

function dollarTag(sql, at) {
  DOLLAR_TAG.lastIndex = at;
  return DOLLAR_TAG.exec(sql)?.[0];
}

const asciiUpper = sql => sql.replace(/[a-z]+/g, s => s.toUpperCase());

function nameKey(name, ctx) {
  const quoted = name.match(/^"Q(\d+)"$/);
  return quoted ? ctx.quoted[quoted[1]] : name.replace(/[A-Z]+/g, s => s.toLowerCase());
}

function canonicalTable(name, ctx) {
  const parts = name.replace(/\s+/g, '').split('.').map(part => nameKey(part, ctx));
  return parts.length === 1 ? `public.${parts[0]}` : parts.slice(-2).join('.');
}

function routineName(name, ctx) {
  return nameKey(name.replace(/\s+/g, '').split('.').at(-1), ctx);
}

function embedded(out, body, ctx, placeholder) {
  const head = out.slice(out.lastIndexOf(';') + 1);
  if (DO_HEAD.test(head)) return ` $$; ${BLOCK_START} ${normalize(body, ctx, false)} ; ${BLOCK_END} `;
  const routine = head.match(ROUTINE_HEAD);
  if (routine) ctx.routines.push({ name: routineName(routine[1], ctx), statements: splitStatements(normalize(body, ctx, false), true, ctx) });
  return placeholder;
}

function quotedName(name, ctx) {
  let index = ctx.quoted.indexOf(name);
  if (index === -1) index = ctx.quoted.push(name) - 1;
  return `"Q${index}"`;
}

function normalize(sql, ctx, psqlInput) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    const afterName = IDENT_CHAR.test(sql[i - 1] ?? '');
    const unicode = !afterName && (ch === 'U' || ch === 'u') && next === '&' ? sql[i + 2] : null;
    const literal =
      ch === "'" ? 'plain'
      : !afterName && (ch === 'E' || ch === 'e') && next === "'" ? 'E'
      : unicode === "'" ? 'U'
      : null;
    const comment = commentEnd(sql, i);
    if (comment > i) {
      out += ' ';
      i = comment;
    } else if (literal) {
      const { text, end } = readText(sql, i + { plain: 0, E: 1, U: 2 }[literal], "'", literal);
      out += embedded(out, text, ctx, " '' ");
      i = end;
    } else if (ch === '"' || unicode === '"') {
      const { text, end } = readText(sql, ch === '"' ? i : i + 2, '"', ch === '"' ? 'plain' : 'U');
      out += ` ${quotedName(text, ctx)} `;
      i = end;
    } else if (ch === '$' && !afterName && dollarTag(sql, i)) {
      const tag = dollarTag(sql, i);
      const end = sql.indexOf(tag, i + tag.length);
      if (end === -1) throw new Error(`unterminated ${tag} body starting at offset ${i}`);
      out += embedded(out, sql.slice(i + tag.length, end), ctx, ' $$ ');
      i = end + tag.length;
    } else if (ch === '\\' && psqlInput) {
      const end = sql.indexOf('\n', i);
      const stop = end === -1 ? sql.length : end;
      ctx.psqlCommands.push(sql.slice(i, stop).trim());
      out += ' ; ';
      i = stop;
    } else {
      out += ch === '*' ? ' * ' : ch;
      i += 1;
    }
  }
  return out;
}

function atomicBodyEnd(body) {
  return body.match(ATOMIC_END)?.indices[1][0] ?? -1;
}

function standardBody(clean, pieces, at, ctx) {
  const routine = clean.match(ROUTINE_CREATE);
  if (!routine) return { clean, at };
  const name = routineName(routine[1], ctx);
  const atomic = maskParens(clean).match(ATOMIC_BODY);
  if (atomic) {
    const head = clean.slice(0, atomic.index);
    let body = clean.slice(atomic.index + atomic[0].length);
    let end = atomicBodyEnd(body);
    while (end === -1) {
      at += 1;
      if (at >= pieces.length) throw new Error(`unterminated BEGIN ATOMIC body of ${name}`);
      body += `;${pieces[at]}`;
      end = atomicBodyEnd(body);
    }
    if (body.includes(BLOCK_START) || body.includes(BLOCK_END)) throw new Error(`DO block inside the BEGIN ATOMIC body of ${name}`);
    ctx.routines.push({ name, statements: splitStatements(body.slice(0, end), true, ctx) });
    return { clean: `${head}BEGIN ATOMIC $$ END${body.slice(end + 3)}`.replace(/\s+/g, ' ').trim(), at };
  }
  const expression = maskParens(clean).match(RETURN_BODY);
  if (expression) ctx.routines.push({ name, statements: splitStatements(`SELECT ${clean.slice(expression.index + 6)}`, true, ctx) });
  return { clean, at };
}

function splitStatements(normalized, nested, ctx) {
  const statements = [];
  const pieces = asciiUpper(normalized).split(';');
  let depth = 0;
  for (let at = 0; at < pieces.length; at += 1) {
    let text = pieces[at];
    while (text.includes(BLOCK_START) || text.includes(BLOCK_END)) {
      depth += text.includes(BLOCK_START) ? 1 : -1;
      text = text.replace(text.includes(BLOCK_START) ? BLOCK_START : BLOCK_END, ' ');
    }
    const body = standardBody(text.replace(/\s+/g, ' ').trim(), pieces, at, ctx);
    const clean = body.clean;
    at = body.at;
    if (!clean) continue;
    const alter = clean.match(ALTER_TABLE_HEAD);
    statements.push({
      sql: clean,
      inBlock: nested || depth > 0,
      table: alter ? canonicalTable(alter[1], ctx) : null,
      actions: alter ? splitTopLevel(clean.slice(alter.index + alter[0].length), ',') : [],
      calls: new Set([...clean.matchAll(CALL)].map(match => routineName(match[1], ctx))),
    });
  }
  return statements;
}

function parseSql(sql) {
  const ctx = { quoted: [], routines: [], psqlCommands: [] };
  const statements = splitStatements(normalize(sql, ctx, true), false, ctx);
  return { statements, routines: ctx.routines, ctx };
}

function matchingRules(statements, destructiveRoutines, ctx) {
  const file = { statements, destructiveRoutines, ctx };
  return statements.flatMap((statement, index) =>
    DESTRUCTIVE_RULES.filter(rule => rule.matches(statement, index, file)).map(rule => ({ rule, statement })),
  );
}

export function destructiveFindings(sql) {
  let parsed;
  try {
    parsed = parseSql(sql);
  } catch (error) {
    return [{ rule: 'unparsed', reason: 'the gate cannot parse this file, so it cannot check it', approvable: false, statement: error.message }];
  }
  const { statements, routines, ctx } = parsed;
  const destructiveRoutines = [];
  for (let grew = true; grew; ) {
    grew = false;
    for (const routine of routines) {
      if (destructiveRoutines.includes(routine.name) || matchingRules(routine.statements, destructiveRoutines, ctx).length === 0) continue;
      destructiveRoutines.push(routine.name);
      grew = true;
    }
  }
  const clip = text => (text.length > 160 ? `${text.slice(0, 157)}...` : text);
  return [
    ...ctx.psqlCommands.map(command => ({ ...PSQL_META_COMMAND, statement: clip(command) })),
    ...matchingRules(statements, destructiveRoutines, ctx).map(({ rule, statement }) => ({
      rule: rule.id,
      reason: rule.reason,
      approvable: rule.approvable !== false,
      statement: clip(statement.sql),
    })),
  ];
}

export function approvalReason(sql) {
  return sql.match(APPROVAL_MARKER)?.[1] ?? null;
}

export function touchedTables(sql) {
  const { statements, ctx } = parseSql(sql);
  const tables = new Set();
  for (const { sql: statement } of statements) {
    for (const pattern of TOUCHED_TABLE) {
      const name = statement.match(pattern)?.[1];
      if (name) tables.add(canonicalTable(name, ctx));
    }
  }
  return [...tables].sort();
}

export function readMigrations(dir) {
  return readdirSync(dir)
    .sort()
    .map(file => ({ file, path: join(dir, file), sql: readFileSync(join(dir, file), 'utf8') }));
}

const NO_HISTORY = [
  'Production has no recorded migration history, so CI cannot tell what is already applied.',
  'Baseline it once: run the Database migrations workflow by hand with the last version that is known to be live.',
  'The next apply runs every later file.',
].join('\n');

export function migrationBody(sql) {
  const wrapped = ({ statements }) => statements[0]?.sql === 'BEGIN' || statements.at(-1)?.sql === 'COMMIT';
  if (!wrapped(parseSql(sql))) return sql;
  const body = sql.replace(/^BEGIN;[ \t]*$/im, '').replace(/^COMMIT;[ \t]*$(?![\s\S]*^COMMIT;)/im, '');
  if (wrapped(parseSql(body))) throw new Error('write the leading BEGIN; and the trailing COMMIT; each alone on its line');
  return body;
}

export function baselineSql({ files, through }) {
  const { migrations, refusals } = parseFiles(files);
  if (!migrations.some(m => m.version === through)) refusals.push(`no migration has version ${through}`);
  if (refusals.length > 0) return { ok: false, refusals, notes: [], sql: '' };
  const rows = migrations.filter(m => m.version <= through).map(m => `  ('${m.version}', '${m.name}')`);
  const sql = [
    'CREATE SCHEMA app_migrations;',
    'REVOKE ALL ON SCHEMA app_migrations FROM PUBLIC;',
    'CREATE TABLE app_migrations.history (version text PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now());',
    'INSERT INTO app_migrations.history (version, name) VALUES',
    `${rows.join(',\n')};`,
  ].join('\n');
  return { ok: true, refusals, notes: [], sql };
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

function neonLayerPatterns() {
  const layer = NEON_LAYER.map(file => readFileSync(new URL(`../infra/neon-app/${file}`, import.meta.url), 'utf8')).join('\n');
  const names = pattern => [...new Set([...layer.matchAll(pattern)].map(m => m[1]))].join('|');
  const functions = names(/^CREATE OR REPLACE FUNCTION \w+\.(\w+)/gm);
  const objects = [
    ['INDEX', names(/\bINDEX IF NOT EXISTS (\w+)/g)],
    ['TRIGGER', names(/\bCREATE OR REPLACE TRIGGER (\w+)/g)],
    ['POLICY', names(/\bDROP POLICY IF EXISTS "?([^"\n]+?)"? ON\b/g)],
  ];
  const columns = [...layer.matchAll(/\bALTER TABLE \w+\.(\w+) ADD COLUMN IF NOT EXISTS (\w+)/g)];
  return [
    new RegExp(String.raw`\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:"?\w+"?\s*\.\s*)?"?(${functions})"?(?!\w)`, 'gi'),
    new RegExp(String.raw`\b(?:ALTER|DROP|ON)\s+(?:FUNCTION|ROUTINE)\b[^;]*?\b(${functions})\b`, 'gi'),
    ...objects.map(([kind, owned]) => new RegExp(String.raw`\b${kind}\s[^;]*?(?<!\w)"?(${owned})"?(?!\w)`, 'gi')),
    ...columns.map(([, table, column]) => new RegExp(
      String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:"?\w+"?\s*\.\s*)?"?${table}"?\s[^;]*?\b(?:DROP|ALTER|RENAME|ADD)\s+(?:COLUMN\s+)?(?:IF\s+(?:NOT\s+)?EXISTS\s+)?"?(${column})"?(?!\w)`, 'gi')),
  ];
}

function scanNeonLayer(migrations) {
  const patterns = neonLayerPatterns();
  return migrations.filter(m => m.version > NEON_CUTOVER && !NEON_LAYER_MARKER.test(m.sql)).flatMap(m => {
    const sql = m.sql.replace(/--[^\n]*/g, '');
    const owned = [...new Set(patterns.flatMap(pattern => [...sql.matchAll(pattern)].map(match => match[1])))];
    if (owned.length === 0) return [];
    return [
      [
        `${m.file} changes ${owned.join(', ')}, which infra/neon-app/002, 003 or 004 define.`,
        'CI reapplies those files after every migration, so production would keep their version.',
        'Make the same change there in this PR and add a line `-- ci: neon-layer-updated <what changed>` to the migration.',
      ].join('\n'),
    ];
  });
}

function namesCatalog(sql) {
  let parsed;
  try {
    parsed = parseSql(sql);
  } catch {
    return false;
  }
  const { statements, routines, ctx } = parsed;
  return [...statements, ...routines.flatMap(routine => routine.statements)]
    .some(statement => CATALOG_NAME.test(statement.sql.replace(/"Q(\d+)"/g, (_, index) => ctx.quoted[index].toUpperCase())));
}

function scanCatalogSchema(migrations) {
  return migrations
    .filter(m => m.version > CATALOG_MIRRORED && !CATALOG_MARKER.test(m.sql) && namesCatalog(m.sql))
    .map(m =>
      [
        `${m.file} names the cgdb schema, but CI applies migrations to clube-app only and the site reads the catalog from clube-cgdb.`,
        'Make the same change in infra/catalog-db/neon/, apply it there by hand (docs/deploy-runbook.md),',
        'and add a line `-- ci: catalog-neon-updated <what changed>` to the migration.',
      ].join('\n'),
    );
}

export function checkMigrations({ files, candidates }) {
  const parsed = parseFiles(files);
  const wanted = new Set(candidates);
  const checked = parsed.migrations.filter(m => wanted.has(m.file));
  const scan = scanDestructive(checked);
  const refusals = [...parsed.refusals, ...scan.refusals, ...scanNeonLayer(checked), ...scanCatalogSchema(checked)];
  return { ok: refusals.length === 0, refusals, notes: scan.notes };
}

export function planMigrations({ files, applied }) {
  const { migrations, refusals } = parseFiles(files);
  const notes = [];
  if (!applied || applied.length === 0) {
    return { ok: false, pending: [], refusals: [...refusals, NO_HISTORY], notes };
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
  for (const m of pending.filter(m => m.version < newest && LATE_MIGRATIONS.has(m.version))) {
    notes.push(`${m.file} is older than ${newest} but listed in LATE_MIGRATIONS, so it is applied late`);
  }
  const gap = pending.filter(m => m.version < newest && !LATE_MIGRATIONS.has(m.version));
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
  refusals.push(...scan.refusals, ...scanNeonLayer(pending), ...scanCatalogSchema(pending));
  notes.push(...scan.notes);
  return { ok: refusals.length === 0, pending: refusals.length === 0 ? pending : [], refusals, notes };
}

const USAGE = `Usage:
  migrations-gate.mjs plan [--dir DIR] (--applied VERSIONS_FILE | --no-history)
  migrations-gate.mjs check [--dir DIR] FILE...
  migrations-gate.mjs tables FILE...
  migrations-gate.mjs body FILE
  migrations-gate.mjs baseline [--dir DIR] --through VERSION`;

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = { command, dir: MIGRATIONS_DIR, applied: undefined, files: [] };
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--dir') options.dir = rest[++i];
    else if (rest[i] === '--through') options.through = rest[++i];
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
  if (options.command === 'body') {
    process.stdout.write(`${migrationBody(readFileSync(options.files[0], 'utf8'))}\n`);
    return 0;
  }
  if (options.command === 'baseline') {
    const result = baselineSql({ files: readMigrations(resolve(options.dir)), through: options.through });
    if (!report(result)) return 1;
    console.log(result.sql);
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
