import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isNecessaryComment, scanSqlComments } from '../../eslint/no-unnecessary-comments.mjs';
import { approvalReason, baselineSql, checkMigrations, destructiveFindings, LATE_MIGRATIONS, migrationBody, planMigrations, readMigrations, touchedTables } from '../../scripts/migrations-gate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const gate = join(root, 'scripts', 'migrations-gate.mjs');
const dirs = [];
after(() => dirs.forEach(dir => rmSync(dir, { recursive: true, force: true })));

const rules = sql => destructiveFindings(sql).map(f => f.rule);
const file = (version, sql = 'SELECT 1;', name = 'change') => ({ file: `${version}_${name}.sql`, path: `x/${version}_${name}.sql`, sql });

const PINNED_VERDICTS = {
  '20260801150000_rating_scale_preferences.sql': ['drop-constraint'],
};

test('every migration in the repo passes the gate as if it were pending, except the pinned legacy verdicts', () => {
  const migrations = readMigrations(join(root, 'supabase', 'migrations'));
  assert.ok(migrations.length >= 8);
  for (const migration of migrations) {
    const blocking = approvalReason(migration.sql) ? destructiveFindings(migration.sql).filter(f => !f.approvable) : destructiveFindings(migration.sql);
    assert.deepEqual(blocking.map(f => f.rule), PINNED_VERDICTS[migration.file] ?? [], migration.file);
  }
});

test('only pending versions newer than production history are planned, in version order', () => {
  const files = [file('20260101000000'), file('20260301000000'), file('20260201000000')];
  const plan = planMigrations({ files, applied: ['20260101000000'] });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.pending.map(m => m.version), ['20260201000000', '20260301000000']);
  assert.deepEqual(planMigrations({ files, applied: ['20260101000000', '20260201000000', '20260301000000'] }).pending, []);
});

test('missing or empty history is refused and points at the baseline run', () => {
  const files = [file('20260101000000'), file('20260201000000')];
  for (const applied of [null, []]) {
    const plan = planMigrations({ files, applied });
    assert.equal(plan.ok, false);
    assert.deepEqual(plan.pending, []);
    assert.match(plan.refusals.join('\n'), /Baseline it once: run the Database migrations workflow by hand/);
  }
});

test('the baseline records every version up to the given one and refuses an unknown version', () => {
  const files = [file('20260101000000', 'SELECT 1;', 'first'), file('20260201000000', 'SELECT 1;', 'second'), file('20260301000000', 'SELECT 1;', 'third')];
  const baseline = baselineSql({ files, through: '20260201000000' });
  assert.equal(baseline.ok, true);
  assert.match(baseline.sql, /\('20260101000000', 'first'\),\n {2}\('20260201000000', 'second'\);$/);
  assert.doesNotMatch(baseline.sql, /third/);
  assert.equal(baselineSql({ files, through: '20260115000000' }).ok, false);
});

test('a migration loses only its own BEGIN and COMMIT, and one that hides them is refused', () => {
  const inner = "CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql AS $$\nBEGIN\n PERFORM 1;\nEND $$;\n";
  assert.equal(migrationBody(`BEGIN;\n${inner}COMMIT;\n`).trim(), inner.trim());
  assert.equal(migrationBody(`-- note\nbegin;\n${inner}commit;`).replace('-- note', '').trim(), inner.trim());
  assert.equal(migrationBody(inner), inner);
  assert.throws(() => migrationBody(`BEGIN; ${inner}COMMIT;`), /alone on its line/);
  assert.throws(() => migrationBody(`BEGIN;\n${inner} COMMIT; -- done`), /alone on its line/);
});

test('a pending migration older than the newest recorded version is a history gap', () => {
  const files = [file('20260101000000'), file('20260201000000', 'SELECT 1;', 'forgotten'), file('20260301000000'), file('20260401000000')];
  const plan = planMigrations({ files, applied: ['20260101000000', '20260301000000'] });
  assert.equal(plan.ok, false);
  assert.deepEqual(plan.pending, []);
  assert.match(plan.refusals[0], /history gap: production already records 20260301000000/);
  assert.match(plan.refusals[0], /20260201000000_forgotten\.sql/);
  assert.doesNotMatch(plan.refusals[0], /20260401000000/);
});

test('migrations listed in LATE_MIGRATIONS apply after newer recorded ones, in version order', () => {
  const files = [file('20260801150000'), file('20260910143000'), file('20261027090000'), file('20261123200000'), file('20261129120000')];
  const plan = planMigrations({ files, applied: ['20260801150000', '20261123200000'] });
  assert.equal(plan.ok, true, plan.refusals.join('\n'));
  assert.deepEqual(plan.pending.map(m => m.version), ['20260910143000', '20261027090000', '20261129120000']);
  assert.ok(plan.notes.some(note => /applied late/.test(note)));

  const destructive = planMigrations({ files: [file('20260910143000', 'DROP TABLE public.games;'), file('20261123200000')], applied: ['20261123200000'] });
  assert.equal(destructive.ok, false);
  assert.deepEqual(destructive.pending, []);
  assert.match(destructive.refusals.join('\n'), /drop-object/);

  const mixed = planMigrations({ files: [file('20260910143000'), file('20261001000000', 'SELECT 1;', 'forgotten'), file('20261123200000')], applied: ['20261123200000'] });
  assert.equal(mixed.ok, false);
  assert.deepEqual(mixed.pending, []);
  assert.match(mixed.refusals[0], /20261001000000_forgotten\.sql/);
  assert.doesNotMatch(mixed.refusals[0], /20260910143000/);
});

test('the multi-club release applies late, after the versions production recorded on 2 Dec 2026', () => {
  const migrations = readMigrations(join(root, 'supabase', 'migrations'));
  const versions = new Set(migrations.map(m => m.file.slice(0, 14)));
  for (const version of LATE_MIGRATIONS) assert.ok(versions.has(version), `LATE_MIGRATIONS names ${version}, which has no file`);

  const production = [
    '20260801150000', '20260829160000', '20260829164500', '20260910143000', '20261027090000',
    '20261123120000', '20261123180000', '20261123200000', '20261128120000', '20261129120000',
  ];
  const plan = planMigrations({ files: migrations, applied: production });
  assert.equal(plan.ok, true, plan.refusals.join('\n'));
  const pending = plan.pending.map(m => m.version);
  assert.deepEqual(pending, [...pending].sort());
  assert.ok(pending.includes('20261124010000') && pending.includes('20261130090000'));
  assert.ok(pending.every(version => !production.includes(version)));
  assert.ok(pending.filter(version => version < '20261129120000').every(version => LATE_MIGRATIONS.has(version)));
});

test('recorded versions missing from the repo refuse inside its range and are only noted before it', () => {
  const files = [file('20260201000000'), file('20260401000000')];
  const inside = planMigrations({ files, applied: ['20260201000000', '20260301000000'] });
  assert.equal(inside.ok, false);
  assert.match(inside.refusals[0], /production records 20260301000000/);

  const before = planMigrations({ files, applied: ['20250101000000', '20260201000000'] });
  assert.equal(before.ok, true);
  assert.deepEqual(before.pending.map(m => m.version), ['20260401000000']);
  assert.match(before.notes[0], /ignoring recorded version 20250101000000/);
});

test('destructive pending files need the approval marker; transaction control never passes', () => {
  const applied = ['20260101000000'];
  const destructive = 'ALTER TABLE public.votes DROP COLUMN reason;';
  const refused = planMigrations({ files: [file('20260101000000'), file('20260201000000', destructive)], applied });
  assert.equal(refused.ok, false);
  assert.match(refused.refusals[0], /\[drop-column\]/);
  assert.match(refused.refusals[0], /-- ci: destructive-approved <reason>/);

  const approved = planMigrations({
    files: [file('20260101000000'), file('20260201000000', `-- ci: destructive-approved coluna sem uso desde 2026-09\n${destructive}`)],
    applied,
  });
  assert.equal(approved.ok, true);
  assert.match(approved.notes[0], /drop-column approved \(coluna sem uso desde 2026-09\)/);

  const split = planMigrations({
    files: [file('20260101000000'), file('20260201000000', '-- ci: destructive-approved sim\nSELECT 1;\nCOMMIT;\nSELECT 2;')],
    applied,
  });
  assert.equal(split.ok, false);
  assert.match(split.refusals[0], /\[transaction-control\][\s\S]*cannot be approved/);
});

test('already-recorded destructive files do not block later migrations', () => {
  const files = [file('20260101000000', 'TRUNCATE public.games;'), file('20260201000000')];
  const plan = planMigrations({ files, applied: ['20260101000000'] });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.pending.map(m => m.version), ['20260201000000']);
});

test('badly named and duplicated versions are refused', () => {
  const plan = planMigrations({
    files: [file('20260101000000'), { file: '2026_bad.sql', path: 'x', sql: '' }, file('20260201000000', 'SELECT 1;', 'a'), file('20260201000000', 'SELECT 1;', 'b')],
    applied: ['20260101000000'],
  });
  assert.equal(plan.ok, false);
  assert.match(plan.refusals.join('\n'), /2026_bad\.sql: name must be/);
  assert.match(plan.refusals.join('\n'), /version 20260201000000 is used by more than one file/);
});

test('the static check scans only the named files but validates every file name', () => {
  const files = [file('20260101000000', 'TRUNCATE games;'), file('20260201000000', 'DELETE FROM games;'), { file: 'notes.sql', path: 'x', sql: '' }];
  const result = checkMigrations({ files, candidates: ['20260201000000_change.sql'] });
  assert.equal(result.ok, false);
  assert.equal(result.refusals.length, 2);
  assert.match(result.refusals[0], /notes\.sql: name must be/);
  assert.match(result.refusals[1], /20260201000000_change\.sql[\s\S]*\[delete\]/);
  assert.doesNotMatch(result.refusals.join('\n'), /truncate/);
});

test('each rule fires on its statement', () => {
  const cases = {
    'drop-object': ['DROP TABLE public.games;', 'drop schema old cascade;', 'DROP FUNCTION IF EXISTS public.f();', 'DROP MATERIALIZED VIEW v;', 'DROP TYPE public.choice;'],
    'drop-column': ['ALTER TABLE public.votes DROP COLUMN IF EXISTS reason;', 'ALTER TABLE votes ADD COLUMN a int, DROP b;'],
    'drop-constraint': ['ALTER TABLE votes DROP CONSTRAINT votes_choice_check;', 'ALTER TABLE votes ADD CONSTRAINT k CHECK (true);\nALTER TABLE votes DROP CONSTRAINT k;'],
    'alter-column-type': ['ALTER TABLE votes ALTER COLUMN choice TYPE varchar(20);', 'ALTER TABLE votes ALTER choice SET DATA TYPE text;'],
    rename: ['ALTER TABLE votes RENAME TO ballots;', 'ALTER TABLE votes RENAME COLUMN choice TO pick;', 'ALTER FUNCTION f() RENAME TO g;'],
    truncate: ['TRUNCATE public.games;', 'TRUNCATE TABLE a, b RESTART IDENTITY;'],
    delete: ['DELETE FROM public.games WHERE id = 1;', 'DO $$ BEGIN DELETE FROM public.games; END $$;'],
    'update-without-where': [
      'UPDATE public.games SET title = upper(title);',
      'UPDATE games g SET title = (SELECT t FROM x WHERE x.id = g.id);',
      'DO $body$ BEGIN IF true THEN UPDATE games SET a = 1; END IF; END $body$;',
    ],
    'data-modifying-cte': ['WITH gone AS (DELETE FROM games RETURNING id) SELECT count(*) FROM gone;'],
    'dynamic-sql': ["DO $$ BEGIN EXECUTE 'SELECT 1'; END $$;"],
    'transaction-control': ['SELECT 1;\nCOMMIT;', 'BEGIN;\nSELECT 1;', 'BEGIN;\nSAVEPOINT a;\nCOMMIT;'],
  };
  for (const [rule, statements] of Object.entries(cases)) {
    for (const sql of statements) assert.ok(rules(sql).includes(rule), `${rule} should fire on ${sql} (got ${rules(sql)})`);
  }
});

test('lookalikes that keep data are clean', () => {
  const clean = [
    'BEGIN;\nALTER TABLE votes ADD COLUMN IF NOT EXISTS reason text;\nCOMMIT;',
    'CREATE TABLE t (user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);',
    'CREATE POLICY "Excluir favorito proprio" ON favorite_games FOR DELETE USING (auth.uid() = user_id);',
    'CREATE POLICY p ON votes FOR UPDATE USING (true) WITH CHECK (true);',
    'INSERT INTO t (k, v) VALUES (1, 2) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v;',
    'UPDATE public.votes SET choice = $$neutral$$ WHERE choice = $$unavailable$$;',
    'UPDATE public.games SET title = (SELECT 1) WHERE id IS NOT NULL;',
    'CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql AS $$ BEGIN DELETE FROM games; UPDATE games SET a = 1; EXECUTE $q$ DROP TABLE x $q$; COMMIT; END $$;',
    "CREATE TRIGGER t BEFORE INSERT OR UPDATE ON votes FOR EACH ROW EXECUTE FUNCTION f();",
    'DROP POLICY IF EXISTS "drop table games" ON votes;\nDROP TRIGGER IF EXISTS t ON votes;\nDROP INDEX IF EXISTS i;',
    'ALTER TABLE votes DROP CONSTRAINT IF EXISTS votes_choice_check;\nALTER TABLE votes ADD CONSTRAINT votes_choice_check CHECK (true);',
    'ALTER TABLE votes DROP CONSTRAINT IF EXISTS "Q";\nALTER TABLE votes ADD CONSTRAINT "Q" CHECK (true);',
    'ALTER TABLE votes ALTER COLUMN reason DROP DEFAULT, ALTER COLUMN reason DROP NOT NULL, ALTER COLUMN reason SET DEFAULT 1;',
    "-- DROP TABLE games;\n/* TRUNCATE games; /* nested */ */\nSELECT 'DELETE FROM games', E'it\\'s UPDATE x SET y = 1';",
    "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'k') THEN ALTER TABLE t ADD CONSTRAINT k CHECK (true); END IF; END; $$;",
    'GRANT EXECUTE ON FUNCTION f() TO authenticated;',
  ];
  for (const sql of clean) assert.deepEqual(rules(sql), [], sql);
});

test('the review bypasses are refused without the marker', () => {
  const bypasses = {
    'MERGE INTO public.games g USING (select 1) s ON true WHEN MATCHED THEN DELETE;': 'merge',
    'CREATE FUNCTION public.f() RETURNS void LANGUAGE sql AS $$ DELETE FROM public.games $$; SELECT public.f();': 'calls-destructive-routine',
    "DO 'BEGIN DROP TABLE public.games; END;';": 'drop-object',
    'ALTER TABLE public.votes * DROP COLUMN reason;': 'drop-column',
    'ALTER TABLE postgres.public.votes DROP COLUMN reason;': 'drop-column',
    'ALTER TABLE public . votes DROP COLUMN reason;': 'drop-column',
    'ABORT; CREATE TABLE public.oops (id int);': 'transaction-control',
    '\\c postgres': 'psql-meta-command',
    "SELECT 'DROP TABLE public.games;' \\gexec": 'psql-meta-command',
    'ALTER TABLE a DROP CONSTRAINT c; ALTER TABLE b ADD CONSTRAINT c CHECK (true);': 'drop-constraint',
  };
  for (const [sql, rule] of Object.entries(bypasses)) {
    assert.ok(rules(sql).includes(rule), `${rule} should fire on ${sql} (got ${rules(sql)})`);
    const plan = planMigrations({ files: [file('20260101000000'), file('20260201000000', sql)], applied: ['20260101000000'] });
    assert.equal(plan.ok, false, sql);
  }
  assert.deepEqual(rules('ALTER TABLE public.club_comments DROP CONSTRAINT IF EXISTS x, ADD CONSTRAINT x CHECK (true);'), []);
});

test('quoted DO bodies, routine calls and table names are read the way Postgres reads them', () => {
  const cases = {
    'drop-object': [
      "DO E'BEGIN\\nDROP TABLE public.games; END';",
      "DO E'BEGIN \\x44ROP TABLE public.games; END';",
      "DO U&'BEGIN \\0044ROP TABLE public.games; END';",
      "DO U&'BEGIN !0044ROP TABLE public.games; END' UESCAPE '!';",
      "DO 'BEGIN DROP'\n' TABLE public.games; END';",
      "DO LANGUAGE plpgsql 'BEGIN DROP TABLE x; END';",
      'DROP ROUTINE public.f;',
      'DROP FOREIGN TABLE remote_games;',
      'DROP OWNED BY old_role;',
    ],
    'drop-column': ['ALTER TABLE ONLY "public"."votes" DROP COLUMN reason;', 'ALTER TABLE IF EXISTS ONLY votes * DROP reason;', 'ALTER TABLE público DROP COLUMN x;'],
    'data-modifying-cte': ['DO $$ BEGIN WITH g AS (UPDATE games SET a = 1 WHERE id = 1 RETURNING id) SELECT 1 INTO x; END $$;'],
    'calls-destructive-routine': [
      'CREATE PROCEDURE p() LANGUAGE plpgsql AS $$ BEGIN TRUNCATE games; END $$; CALL p();',
      "CREATE FUNCTION f() RETURNS void LANGUAGE sql AS 'DELETE FROM games'; DO $$ BEGIN PERFORM f(); END $$;",
      'CREATE FUNCTION g() RETURNS void LANGUAGE sql AS $$ DELETE FROM games $$;\nCREATE FUNCTION h() RETURNS void LANGUAGE sql AS $$ SELECT g() $$;\nSELECT h();',
      'CREATE FUNCTION f() RETURNS void LANGUAGE plpgsql AS $$ BEGIN EXECUTE $q$ DROP TABLE x $q$; END $$; SELECT f();',
    ],
    'transaction-control': ['BEGIN;\nPREPARE TRANSACTION $$x$$;\nCOMMIT;', 'BEGIN;\nABORT;\nCOMMIT;'],
    'psql-meta-command': ['\\set ON_ERROR_STOP 0\nDROP TABLE x;', 'SELECT 1;\n  \\i other.sql', '\\! rm -rf /', "\\copy games FROM 'x.csv'"],
  };
  for (const [rule, statements] of Object.entries(cases)) {
    for (const sql of statements) assert.ok(rules(sql).includes(rule), `${rule} should fire on ${sql} (got ${rules(sql)})`);
  }
  for (const sql of ['\\set ON_ERROR_STOP 0', 'BEGIN;\nPREPARE TRANSACTION $$x$$;\nCOMMIT;']) {
    const findings = destructiveFindings(sql);
    assert.ok(findings.some(f => !f.approvable), sql);
  }
});

test('backslashes and routines that are never called stay clean', () => {
  const clean = [
    "SELECT E'a\\\\b', 'c\\d', $$\\gexec$$, \"weird\\name\";\n-- \\c postgres\n/* \\! ls */",
    "DO $$ BEGIN RAISE NOTICE '%', E'\\\\'; END $$;",
    'CREATE FUNCTION public.f() RETURNS void LANGUAGE sql AS $$ DELETE FROM public.games $$;\nGRANT EXECUTE ON FUNCTION public.f() TO authenticated;\nCOMMENT ON FUNCTION public.f() IS $$x$$;',
    'CREATE FUNCTION f() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN DELETE FROM games; RETURN NULL; END $$;\nCREATE TRIGGER t AFTER INSERT ON votes FOR EACH ROW EXECUTE FUNCTION f();',
    'ALTER TABLE votes DROP CONSTRAINT k;\nALTER TABLE public.votes ADD CONSTRAINT k CHECK (true);',
  ];
  for (const sql of clean) assert.deepEqual(rules(sql), [], sql);
});

test('the second review bypasses are refused without the marker', () => {
  const destructiveG6 = 'CREATE FUNCTION public.g6() RETURNS int LANGUAGE sql AS $$ DELETE FROM public.t RETURNING 1 $$;\n';
  const cases = {
    'calls-destructive-routine': [
      'CREATE FUNCTION public.f() RETURNS void LANGUAGE sql AS $$ DROP TABLE public.t3 $$; SELECT public."f"();',
      'CREATE FUNCTION public."f"() RETURNS void LANGUAGE sql AS $$ DROP TABLE public.t3 $$; SELECT public.F();',
      'CREATE FUNCTION public."cleanupOld"() RETURNS void LANGUAGE sql AS $$ DELETE FROM public.t $$; SELECT public."cleanupOld"();',
      'CREATE FUNCTION public.f() RETURNS void LANGUAGE sql AS $$ DROP TABLE public.t3 $$; SELECT public.U&"f"();',
      "CREATE FUNCTION public.f() RETURNS void LANGUAGE sql AS $$ DROP TABLE public.t3 $$; SELECT public.U&\"!0066\" UESCAPE '!'();",
      "CREATE FUNCTION fÉ() RETURNS void LANGUAGE sql AS $$ DELETE FROM t $$; SELECT \"fÉ\"();",
      `${destructiveG6}CREATE FUNCTION public.f6() RETURNS int LANGUAGE sql RETURN public.g6();\nSELECT public.f6();`,
      `${destructiveG6}CREATE FUNCTION public.f6() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT CASE WHEN true THEN public.g6() END; END;\nSELECT public.f6();`,
      'CREATE PROCEDURE public.p8() LANGUAGE sql BEGIN ATOMIC DELETE FROM public.games; END;\nCALL public.p8();',
    ],
    'drop-object': [
      "DO U&'BEGIN !0044ROP TABLE public.t1; END;' /* c */ UESCAPE '!';",
      "DO U&'BEGIN !0044ROP TABLE public.t1; END;' /* a /* nested */ */ UESCAPE -- c\n '!';",
      'CREATE FUNCTION f() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT CASE WHEN true THEN 1 END; END; DROP TABLE x;',
      'CREATE FUNCTION f() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT begin FROM t; END; DROP TABLE games; END;',
      'DROP GROUP old_group;',
    ],
    'update-without-where': ["UPDATE U&\"games\" SET title='wiped';", 'UPDATE "games" SET "where" = 1;'],
    'alter-column-type': ["ALTER TABLE public.votes ALTER COLUMN U&\"choice\" UESCAPE '!' TYPE varchar(10);"],
    'drop-column': ['ALTER FOREIGN TABLE remote_games DROP COLUMN title;'],
    'set-schema': ['ALTER TABLE public.games SET SCHEMA archive;', 'ALTER FUNCTION public.f() SET SCHEMA archive;'],
  };
  for (const [rule, statements] of Object.entries(cases)) {
    for (const sql of statements) assert.ok(rules(sql).includes(rule), `${rule} should fire on ${sql} (got ${rules(sql)})`);
  }
});

test('the third review bypasses are refused without the marker', () => {
  const g = 'CREATE FUNCTION g() RETURNS int LANGUAGE sql AS $$ DELETE FROM public.t RETURNING 1 $$;\n';
  const cases = {
    'psql-meta-command': [
      'CREATE FUNCTION public.f() RETURNS int LANGUAGE sql BEGIN ATOMIC\n\\r\nCOMMIT;\nDROP TABLE public.t;\n\\q\nEND;',
      'CREATE FUNCTION public.f() RETURNS int LANGUAGE sql BEGIN ATOMIC\n\\! touch /tmp/PWNED\nSELECT 1;\nEND;',
    ],
    'set-schema': ['DO $$ BEGIN ALTER TABLE public.t SET SCHEMA archive; END $$;'],
    'update-without-where': [
      "UPDATE \"t\"SET title = 'wiped';",
      "UPDATE\"t\"SET title = 'wiped';",
      "UPDATE public.t*SET title = 'wiped';",
      "UPDATE public.t*g SET title = 'wiped';",
    ],
    'drop-column': ['ALTER TABLE public.t DROP"reason";'],
    'alter-column-type': [
      'ALTER TABLE public.t ALTER COLUMN "choice"TYPE varchar(10);',
      'ALTER TABLE public.t ALTER COLUMN"choice"TYPE varchar(10);',
      'ALTER TABLE public.t ALTER"choice"TYPE varchar(10);',
    ],
    'calls-destructive-routine': [
      'CREATE FUNCTION"f"() RETURNS void LANGUAGE sql AS $$ DELETE FROM public.t $$; SELECT f();',
      `${g}CREATE FUNCTION"f"() RETURNS int LANGUAGE sql RETURN g(); SELECT f();`,
    ],
    'drop-object': [
      'DO LANGUAGE"plpgsql"$$BEGIN DROP TABLE public.t; END$$;',
      "DO LANGUAGE'plpgsql'$$BEGIN DROP TABLE public.t; END$$;",
      "DO LANGUAGE 'plpgsql' $$BEGIN DROP TABLE public.t; END$$;",
    ],
    'drop-constraint': [
      'ALTER TABLE public.games DROP CONSTRAINT games_pkey CASCADE; ALTER TABLE public.games ADD CONSTRAINT games_pkey PRIMARY KEY (id);',
    ],
  };
  for (const [rule, statements] of Object.entries(cases)) {
    for (const sql of statements) assert.ok(rules(sql).includes(rule), `${rule} should fire on ${sql} (got ${rules(sql)})`);
  }
  for (const sql of [
    "SELECT $é$ ' $é$; DROP TABLE public.t; SELECT $é$ ' $é$;",
    'SELECT $é$ /* $é$; DROP TABLE public.t; SELECT $é$ */ $é$;',
    'CREATE FUNCTION public.f_c5b() RETURNS int LANGUAGE sql BEGIN ATOMIC\n  SELECT 1 AS case;\nEND;\nDROP TABLE public.t;\nSELECT 1 AS end;',
  ]) assert.ok(rules(sql).includes('drop-object'), `drop-object should fire on ${sql} (got ${rules(sql)})`);
  assert.ok(rules("SELECT $é$ ' $é$;\n\\! touch /tmp/pwned\nSELECT $é$ ' $é$;").includes('psql-meta-command'));
  assert.ok(rules('CREATE FUNCTION f() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT 1 AS case; END; COMMIT; SELECT 1 AS end;').includes('transaction-control'));
  assert.deepEqual(rules("SELECT $ação$ d'água $ação$;"), []);
  assert.ok(rules('SELECT 1 AS £$$; DROP TABLE public.t; SELECT 1 AS £$$;').includes('drop-object'));
  assert.deepEqual(rules('CREATE FUNCTION f() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT 1 AS case; END;'), []);
  assert.deepEqual(rules('CREATE FUNCTION f() RETURNS void LANGUAGE sql BEGIN ATOMIC END;'), []);
  const quotedReAdd = 'ALTER TABLE public.votes DROP CONSTRAINT "k"; ALTER TABLE public.votes ADD CONSTRAINT k CHECK (true);';
  assert.deepEqual(rules(quotedReAdd), []);
  assert.deepEqual(rules('SELECT 1; /* never closed'), ['unparsed']);
});

test('SQL the gate cannot parse is refused and cannot be approved', () => {
  const unparsed = [
    "SELECT 'oops;",
    'SELECT $$never closed;',
    "DO U&'BEGIN END' UESCAPE;",
    "SELECT U&'x' UESCAPE E'!';",
    'CREATE FUNCTION f() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT 1;',
  ];
  for (const sql of unparsed) {
    const findings = destructiveFindings(`-- ci: destructive-approved sim\n${sql}`);
    assert.deepEqual(findings.map(f => [f.rule, f.approvable]), [['unparsed', false]], sql);
  }
});

test('quoted names and SQL-standard bodies that keep data are clean', () => {
  const clean = [
    'CREATE FUNCTION public."cleanupOld"() RETURNS void LANGUAGE sql AS $$ DELETE FROM public.t $$; SELECT 1;',
    'CREATE FUNCTION public."cleanupOld"() RETURNS void LANGUAGE sql AS $$ DELETE FROM public.t $$; SELECT public.cleanupOld();',
    'CREATE FUNCTION public.f7() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT 1; END;',
    'BEGIN;\nCREATE FUNCTION public.f7() RETURNS int LANGUAGE sql BEGIN ATOMIC SELECT CASE WHEN true THEN 1 END; SELECT 2; END;\nCOMMIT;',
    'CREATE PROCEDURE public.p8() LANGUAGE sql BEGIN ATOMIC DELETE FROM public.games; END;',
    'CREATE FUNCTION public.f6() RETURNS int LANGUAGE sql RETURN 1;\nSELECT public.f6();',
    "UPDATE U&\"games\" SET title = 'x' WHERE id = 1;",
    'ALTER TABLE votes DROP CONSTRAINT "k";\nALTER TABLE "votes" ADD CONSTRAINT "k" CHECK (true);',
  ];
  for (const sql of clean) assert.deepEqual(rules(sql), [], sql);
});

test('touched tables cover every table a statement writes or alters', () => {
  const sql = [
    'ALTER TABLE "public"."club_comments" ADD COLUMN b int;',
    'UPDATE U&"goty_votes" SET a = 1 WHERE true;',
    'ALTER TABLE public.votes ADD COLUMN a int;',
    'ALTER TABLE IF EXISTS ONLY games ENABLE ROW LEVEL SECURITY;',
    'UPDATE public.club_rewards r SET a = 1 WHERE true;',
    'INSERT INTO public.goty_events (y) VALUES (1);',
    'CREATE FUNCTION f() RETURNS void LANGUAGE sql AS $$ UPDATE hidden SET a = 1 $$;',
  ].join('\n');
  assert.deepEqual(touchedTables(sql), ['public.club_comments', 'public.club_rewards', 'public.games', 'public.goty_events', 'public.goty_votes', 'public.votes']);
});

test('every marker the gate asks for is accepted by the comment lint', () => {
  const asked = [...readFileSync(gate, 'utf8').matchAll(/`-- ci: ([\w-]+) </g)].map(match => match[1]);
  assert.deepEqual([...new Set(asked)].sort(), ['catalog-neon-updated', 'destructive-approved', 'neon-layer-updated']);
  for (const marker of asked) assert.equal(isNecessaryComment(scanSqlComments(`-- ci: ${marker} what changed\n`)[0], 'sql'), true, marker);
});

test('the approval marker is accepted by the comment lint and read by the gate', () => {
  const sql = '-- ci: destructive-approved backup em 2026-11-29\nDROP TABLE x;\n';
  assert.equal(approvalReason(sql), 'backup em 2026-11-29');
  assert.equal(isNecessaryComment(scanSqlComments(sql)[0], 'sql'), true);
  assert.equal(approvalReason('-- ci: destructive-approved\nDROP TABLE x;'), null);
  assert.equal(approvalReason("SELECT '-- ci: destructive-approved nope';"), null);
});

test('the CLI prints pending paths and exits 1 on refusal', () => {
  const dir = mkdtempSync(join(tmpdir(), 'migrations-gate-'));
  dirs.push(dir);
  writeFileSync(join(dir, '20260101000000_a.sql'), 'SELECT 1;');
  writeFileSync(join(dir, '20260201000000_b.sql'), 'SELECT 1;');
  const applied = join(mkdtempSync(join(tmpdir(), 'migrations-applied-')), 'applied.txt');
  dirs.push(dirname(applied));
  writeFileSync(applied, '20260101000000\n');
  const run = (...args) => spawnSync(process.execPath, [gate, 'plan', '--dir', dir, ...args], { encoding: 'utf8' });

  const ok = run('--applied', applied);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, `${join(dir, '20260201000000_b.sql')}\n`);

  const check = spawnSync(process.execPath, [gate, 'check', '--dir', dir, join(dir, '20260201000000_b.sql')], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);

  const none = run('--no-history');
  assert.equal(none.status, 1);
  assert.equal(none.stdout, '');
  assert.match(none.stderr, /REFUSED[\s\S]*Baseline it once/);
});

test('a migration that changes an object the Neon layer owns is refused unless it says the layer was updated', () => {
  const file = '20270101000000_change.sql';
  const check = sql => checkMigrations({ files: [{ file, sql }], candidates: [file] });
  for (const sql of [
    'CREATE OR REPLACE FUNCTION public.session_assured() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;',
    'create function ensure_profile(p uuid) returns void language sql as $$ select $$;',
    'REVOKE EXECUTE ON FUNCTION "public"."delete_user_account_data"(uuid) FROM service_role;',
    '-- ci: destructive-approved unused column\nALTER TABLE public.games DROP COLUMN IF EXISTS rawg_id;',
    'CREATE POLICY "Permitir exclusao de jogo finalizado proprio" ON public.completed_games FOR DELETE USING (true);',
    'REVOKE EXECUTE ON FUNCTION public.other(), public.delete_user_account_data(uuid) FROM service_role;',
    'ALTER ROUTINE public.session_assured() SET search_path = public;',
    '-- ci: destructive-approved unused index\nDROP INDEX IF EXISTS public.games_rawg_id_key;',
    '-- ci: destructive-approved open the table\nDROP POLICY hide_deleted_accounts ON public.votes;',
    '-- ci: destructive-approved open the table\nDROP TRIGGER neon_live_actor ON public.votes;',
  ]) {
    const refused = check(sql);
    assert.equal(refused.ok, false, sql);
    assert.match(refused.refusals.join('\n'), /infra\/neon-app/, sql);
    assert.equal(check(`-- ci: neon-layer-updated 002 carries the same rule\n${sql}`).ok, true, sql);
  }
  for (const sql of [
    'CREATE POLICY own_rows ON public.votes FOR SELECT USING (session_assured());',
    '-- ALTER FUNCTION session_assured() changes later\nCREATE TABLE public.t (id int);',
    'CREATE FUNCTION public.ensure_profile_picture() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;',
    'ALTER TABLE public.club_comments ADD COLUMN deleted_at timestamptz;',
    'CREATE TRIGGER own_guard BEFORE INSERT ON public.votes FOR EACH ROW EXECUTE FUNCTION private.assert_live_actor();',
  ]) assert.equal(check(sql).ok, true, sql);
});

test('a migration that names the catalog schema is refused unless it says clube-cgdb was updated', () => {
  const file = '20270101000000_change.sql';
  const check = sql => checkMigrations({ files: [{ file, sql }], candidates: [file] });
  for (const sql of ['ALTER TABLE cgdb.games ADD COLUMN mood text;', 'CREATE INDEX ON "cgdb"."games" (title);', 'SET search_path = cgdb; ALTER TABLE games ADD COLUMN mood text;',
    'GRANT USAGE ON SCHEMA cgdb TO anon;', "COMMENT ON TABLE public.t IS '--'; ALTER TABLE cgdb.games ADD COLUMN mood text;",
    'CREATE FUNCTION public.f() RETURNS bigint LANGUAGE sql AS $$ SELECT count(*) FROM cgdb.games $$;']) {
    const refused = check(sql);
    assert.equal(refused.ok, false, sql);
    assert.match(refused.refusals.join('\n'), /infra\/catalog-db\/neon/, sql);
    assert.equal(check(`-- ci: catalog-neon-updated 004 adds the same column\n${sql}`).ok, true, sql);
  }
  for (const sql of ['-- cgdb.games stays as it is\nCREATE TABLE public.t (id int);', 'CREATE TABLE public.cgdb_links (id int);',
    '/* cgdb.games */ CREATE TABLE public.t (id int);', "COMMENT ON TABLE public.t IS 'copied from cgdb.games';"]) assert.equal(check(sql).ok, true, sql);
});
