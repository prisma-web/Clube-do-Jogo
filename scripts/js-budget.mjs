import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';

const BUDGET = 'apps/web/js-budget.json';
const HEADROOM = 1.03;

const compressed = (source) => brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length;

export function pageScriptKb(dist, page) {
  const html = readFileSync(join(dist, 'server/app', `${page}.html`), 'utf8');
  const scripts = [...new Set([...html.matchAll(/\/_next\/(static\/[^"'\\ ?]+\.js)/g)].map((match) => match[1]))].map((file) => join(dist, file));
  const missing = scripts.filter((file) => !existsSync(file));
  if (!scripts.length || missing.length) throw new Error(`${page}: ${scripts.length ? `missing ${missing.join(', ')}` : 'no scripts found'}`);
  return Math.ceil(scripts.reduce((total, file) => total + compressed(readFileSync(file)), 0) / 1024);
}

export function budgetReport(dist, budget) {
  return Object.entries(budget).map(([page, limit]) => {
    const size = pageScriptKb(dist, page);
    return { page, size, limit, over: size > limit };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dist = args.find((arg) => !arg.startsWith('--')) ?? 'apps/web/.next';
  const report = budgetReport(dist, JSON.parse(readFileSync(BUDGET, 'utf8')));
  if (args.includes('--update')) {
    const next = Object.fromEntries(report.map(({ page, size }) => [page, Math.ceil(size * HEADROOM)]));
    writeFileSync(BUDGET, `${JSON.stringify(next, null, 2)}\n`);
    console.log(next);
  } else {
    for (const { page, size, limit, over } of report) console.log(`${over ? 'OVER' : 'ok  '} /${page}: ${size} KB of ${limit} KB`);
    if (report.some(({ over }) => over)) {
      console.error('A page downloads more JavaScript than its budget. Load the new code on demand, or run `npm run js-budget -- --update` and say in the PR why the page needs it.');
      process.exitCode = 1;
    }
  }
}
