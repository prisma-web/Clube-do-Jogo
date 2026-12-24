import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../..');
const out = join(here, '../src/ui/icons.gen.ts');
const icons = join(root, 'node_modules/lucide-react-native/dist/esm/icons');

const check = process.argv.includes('--check');
const names = new Set(process.argv.slice(2).filter((name) => name !== '--check'));
if (existsSync(out)) for (const m of readFileSync(out, 'utf8').matchAll(/^ {2}'([a-z0-9-]+)'/gm)) names.add(m[1]);

const found = [...names].filter((n) => existsSync(join(icons, `${n}.mjs`))).sort();
const missing = [...names].filter((n) => !found.includes(n));
if (missing.length) {
  console.error('not in lucide-react-native:', missing.join(', '));
  process.exit(1);
}
const source = `import type { LucideIcon } from 'lucide-react-native';

const load = {
${found.map((n) => `  '${n}': () => require('lucide-react-native/icons/${n}').default as LucideIcon,`).join('\n')}
};

export type IconName = keyof typeof load;
export const ICON_NAMES = Object.keys(load) as IconName[];

const loaded: Partial<Record<IconName, LucideIcon>> = {};
export const iconNamed = (name: IconName): LucideIcon => (loaded[name] ??= (load[name] ?? load.circle)());
`;
if (check && readFileSync(out, 'utf8') !== source) {
  console.error('apps/mobile/src/ui/icons.gen.ts was edited by hand. Run npm run icons --workspace @clube-do-jogo/mobile -- <lucide name>.');
  process.exit(1);
}
if (!check) writeFileSync(out, source);
console.log(`${found.length} icons`);
