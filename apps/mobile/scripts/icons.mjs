import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../..');
const out = join(here, '../src/ui/icons.gen.ts');
const icons = join(root, 'node_modules/lucide-react-native/dist/esm/icons');

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
const kebab = (s) => s.replace(/([a-z])([A-Z0-9])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').replace(/([0-9])([A-Z])/g, '$1-$2').toLowerCase();

const names = new Set(process.argv.slice(2));
if (existsSync(out)) for (const m of readFileSync(out, 'utf8').matchAll(/^ {2}'([a-z0-9-]+)'/gm)) names.add(m[1]);
for (const dir of ['apps/web/src', 'apps/mobile-next/src'])
  for (const f of files(join(root, dir)))
    for (const m of readFileSync(f, 'utf8').matchAll(/import \{([^}]*)\} from ["']lucide-react["']/g))
      for (const part of m[1].split(',')) {
        const name = part.trim().split(' as ')[0];
        if (name && !name.startsWith('type ') && name !== 'LucideIcon' && name !== 'LucideProps') names.add(kebab(name));
      }

const found = [...names].filter((n) => existsSync(join(icons, `${n}.mjs`))).sort();
const missing = [...names].filter((n) => !found.includes(n));
if (missing.length) console.log('not in lucide-react-native:', missing.join(', '));
writeFileSync(
  out,
  `import type { LucideIcon } from 'lucide-react-native';

const load = {
${found.map((n) => `  '${n}': () => require('lucide-react-native/icons/${n}').default as LucideIcon,`).join('\n')}
};

export type IconName = keyof typeof load;
export const ICON_NAMES = Object.keys(load) as IconName[];

const loaded: Partial<Record<IconName, LucideIcon>> = {};
export const iconNamed = (name: IconName): LucideIcon => (loaded[name] ??= (load[name] ?? load.circle)());
`,
);
console.log(`${found.length} icons`);
