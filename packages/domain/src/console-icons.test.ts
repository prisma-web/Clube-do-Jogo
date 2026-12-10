import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { platformCatalog } from './catalog-taxonomy';
import { CONSOLE_ICON_PATHS } from './console-icon-paths';
import { CONSOLE_ICON_BY_PLATFORM, CONSOLE_ICON_FALLBACK, consoleIcon, consoleIconId } from './console-icons';

const assets = resolve(import.meta.dirname, '../assets/console-icons');

test('every console in the catalog has its own mapping to an icon', () => {
  for (const platform of platformCatalog) {
    const id = CONSOLE_ICON_BY_PLATFORM[platform.id];
    assert.ok(id, `${platform.name} (${platform.id}) has no icon`);
    assert.notEqual(id, CONSOLE_ICON_FALLBACK, `${platform.name} uses the fallback`);
    assert.ok(CONSOLE_ICON_PATHS[id], `${platform.name} maps to missing ${id}`);
  }
});

test('the generated paths match the svg files next to their licenses', () => {
  const files = readdirSync(assets).filter((file) => file.endsWith('.svg')).map((file) => file.slice(0, -4)).sort();
  assert.deepEqual(Object.keys(CONSOLE_ICON_PATHS).sort(), files);
  for (const file of files) {
    const svg = readFileSync(resolve(assets, `${file}.svg`), 'utf8');
    const ds = [...svg.matchAll(/\sd="([^"]+)"/g)].map(([, d]) => d);
    assert.deepEqual(CONSOLE_ICON_PATHS[file as keyof typeof CONSOLE_ICON_PATHS].paths.map((path) => path.d), ds, file);
    assert.match(svg, /fill="currentColor"/, `${file} must follow the text colour`);
  }
  const readme = readFileSync(resolve(assets, 'README.md'), 'utf8');
  for (const file of files) assert.ok(readme.includes(`\`${file}.svg\``), `${file}.svg is missing from README.md`);
});

test('an icon is found by id, then by name, then falls back to a controller', () => {
  assert.equal(consoleIconId({ igdb_platform_id: 167, name: 'PlayStation 5' }), 'playstation-5');
  assert.equal(consoleIconId({ igdb_platform_id: 999_999, name: 'PS4' }), 'playstation-4');
  assert.equal(consoleIconId({ igdb_platform_id: 46, name: 'PlayStation Vita' }), 'playstation-vita');
  assert.equal(consoleIconId({ igdb_platform_id: null, name: 'Commodore 64' }), 'generic');
  const icon = consoleIcon({ igdb_platform_id: 19 });
  assert.equal(icon.id, 'super-nintendo');
  assert.equal(icon.viewBox, '0 0 15 15');
  assert.equal(icon.paths[0].evenOdd, true);
});
