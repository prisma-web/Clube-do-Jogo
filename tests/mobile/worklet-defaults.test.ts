import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const roots = ['packages/domain/src', 'packages/client/src', 'apps/mobile/src'];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

test('no worklet takes a default parameter that reads a binding, which is missing on the UI thread', () => {
  const offenders: string[] = [];
  for (const file of roots.flatMap(sources)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/function\s+(\w+)\s*(?:<[^>]*>)?\s*\(/g)) {
      const open = (match.index ?? 0) + match[0].length - 1;
      const close = closingParen(text, open);
      if (close < 0) continue;
      const body = text.slice(close, close + 200);
      if (!/^\)[^{]*\{\s*['"]worklet['"]/.test(body)) continue;
      const params = text.slice(open + 1, close);
      for (const found of params.matchAll(/=\s*([A-Za-z_$][\w$.]*)/g)) {
        if (!/^(true|false|null|undefined)$/.test(found[1])) offenders.push(`${file}: ${match[1]}(… = ${found[1]})`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test('every worklet is declared after the worklets of its file that it calls, which it captures when declared', () => {
  const offenders: string[] = [];
  for (const file of roots.flatMap(sources)) {
    const text = readFileSync(file, 'utf8');
    const worklets = [...text.matchAll(/^(?:export )?function (\w+)[^]*?^}/gm)].filter(([body]) => /^ {2}['"]worklet['"]/m.test(body));
    for (const [index, [body, name]] of worklets.entries()) {
      for (const [, later] of worklets.slice(index + 1)) {
        if (new RegExp(`\\b${later}\\(`).test(body)) offenders.push(`${file}: ${name} calls ${later}, declared later`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});
