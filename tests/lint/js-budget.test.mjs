import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { budgetReport } from '../../scripts/js-budget.mjs';

function build(t, scripts, html) {
  const dist = mkdtempSync(join(tmpdir(), 'js-budget-'));
  t.after(() => rmSync(dist, { recursive: true }));
  mkdirSync(join(dist, 'server/app'), { recursive: true });
  mkdirSync(join(dist, 'static/chunks'), { recursive: true });
  for (const [name, kb] of Object.entries(scripts)) writeFileSync(join(dist, 'static/chunks', name), randomBytes(kb * 1024));
  writeFileSync(join(dist, 'server/app/inicio.html'), html);
  return dist;
}

const tag = (name) => `<script src="/_next/static/chunks/${name}?dpl=1"></script>`;

test('a page over its budget is reported and a repeated script counts once', (t) => {
  const dist = build(t, { 'a.js': 10, 'b.js': 20 }, tag('a.js') + tag('b.js') + tag('a.js'));
  const [under] = budgetReport(dist, { inicio: 32 });
  assert.equal(under.over, false);
  assert.ok(under.size >= 30 && under.size <= 32);
  assert.equal(budgetReport(dist, { inicio: 29 })[0].over, true);
});

test('a page whose scripts cannot be read fails instead of passing at zero', (t) => {
  assert.throws(() => budgetReport(build(t, {}, '<p>x</p>'), { inicio: 1 }), /no scripts found/);
  assert.throws(() => budgetReport(build(t, {}, tag('gone.js')), { inicio: 1 }), /missing/);
});
