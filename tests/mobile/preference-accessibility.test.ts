import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { voteChoiceOptions } from '../../apps/mobile/src/components/vote-choice-options';

const MOBILE = path.join(process.cwd(), 'apps/mobile');

function sources() {
  return ['app', 'src'].flatMap(dir => readdirSync(path.join(MOBILE, dir), { withFileTypes: true, recursive: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.tsx'))
    .map(entry => path.relative(MOBILE, path.join(entry.parentPath, entry.name))))
    .map(file => [file, readFileSync(path.join(MOBILE, file), 'utf8')] as const);
}

function balanced(source: string, start: number) {
  const open = source[start];
  const close = open === '(' ? ')' : '}';
  let depth = 0;
  for (let index = start; index < source.length; index++) {
    if (source[index] === open) depth++;
    if (source[index] === close && --depth === 0) return source.slice(start + 1, index);
  }
  throw new Error(`${open} sem fechamento`);
}

type Label = { file: string; item: string; label: string };

function choiceLabels(): Label[] {
  return sources().flatMap(([file, source]) => [...source.matchAll(/voteChoiceOptions\.map\(/g)].flatMap(match => {
    const callback = balanced(source, match.index + match[0].length - 1);
    const item = callback.match(/^\s*\(?\s*(\{[^}]*\}|\w+)/)?.[1];
    assert.ok(item, `${file}: callback de voteChoiceOptions.map sem parâmetro`);
    const props = [...callback.matchAll(/accessibilityLabel=\{/g)].map(label => balanced(callback, label.index + label[0].length - 1));
    const fields = [...callback.matchAll(/accessibilityLabel:\s*([^,\n}]+)/g)].map(label => label[1].trim());
    return [...props, ...fields].map(label => ({ file, item, label }));
  }));
}

test('every choice button reads the full choice name to the screen reader', () => {
  const labels = choiceLabels();
  assert.ok(labels.length >= 2, `achou ${labels.length} accessibilityLabel de escolha`);
  const shortName = labels.filter(({ item, label }) => {
    const reads = (field: string) => (item.startsWith('{') ? new RegExp(`\\b${field}\\b`).test(label) && item.includes(field) : label.includes(`${item}.${field}`));
    return reads('label') || !reads('accessibilityName');
  });
  assert.deepEqual(shortName.map(({ file, label }) => `${file}: ${label}`), []);
});

test('each choice gives the screen reader its full name', () => {
  assert.deepEqual(voteChoiceOptions.map(option => option.accessibilityName), ['Não jogaria', 'Neutro', 'Jogaria']);
});
