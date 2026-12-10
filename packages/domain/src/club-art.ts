export const CLUB_ART_COUNT = 10;

export type ClubArtSource = {
  id: string;
  art?: number | null;
  pictureVersion?: string | null;
};

function hash(value: string) {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193);
  }
  return result >>> 0;
}

export function isClubArt(art: number | null | undefined): art is number {
  return typeof art === 'number' && Number.isInteger(art) && art >= 0 && art < CLUB_ART_COUNT;
}

export function automaticClubArt(clubId: string) {
  return hash(clubId) % CLUB_ART_COUNT;
}

export function clubArt(club: ClubArtSource) {
  return isClubArt(club.art) ? club.art : automaticClubArt(club.id);
}

export function hasClubPicture(club: ClubArtSource) {
  return Boolean(club.pictureVersion);
}

type Child = string | null | false | readonly Child[];
type Attrs = Record<string, string | number>;

const escape = (value: string | number) =>
  String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const flat = (children: readonly Child[]): string => children.map(child => (Array.isArray(child) ? flat(child) : child || '')).join('');

function h(tag: string, attrs: Attrs, ...children: Child[]) {
  const attributes = Object.entries(attrs).map(([name, value]) => ` ${name}="${escape(value)}"`).join('');
  return `<${tag}${attributes}>${flat(children)}</${tag}>`;
}

const range = (length: number) => Array.from({ length }, (_, index) => index);

function pixels(rows: string[], x: number, y: number, size: number, fill: string) {
  return rows.flatMap((row, line) =>
    [...row].map((cell, column) => (cell === '#' ? h('rect', { x: x + column * size, y: y + line * size, width: size, height: size, fill }) : null)),
  );
}

const STARS: Array<[number, number, number]> = [
  [18, 22, 1.2], [44, 60, 0.8], [70, 18, 1.4], [96, 44, 0.9], [122, 12, 1], [150, 30, 0.7], [182, 16, 1.3],
  [206, 52, 0.8], [236, 22, 1.1], [262, 40, 0.9], [290, 14, 1.4], [306, 58, 0.8], [30, 98, 0.9], [276, 96, 1],
  [12, 140, 1.2], [58, 156, 0.8], [300, 150, 1.1], [248, 168, 0.8], [110, 164, 1], [196, 150, 0.7],
];

const PAD = 'M44 0h148a44 44 0 0 1 42 31l10 42a26 26 0 0 1-45 23l-23-26H60L37 96A26 26 0 0 1-8 73l10-42A44 44 0 0 1 44 0z';
const CARTRIDGE = 'M-34-46h68v76h-6v12h-56v-12h-6z';

const die = (x: number, y: number, angle: number, pips: Array<[number, number]>) =>
  h(
    'g',
    { transform: `translate(${x} ${y}) rotate(${angle})` },
    h('rect', { x: '-24', y: '-20', width: '56', height: '56', rx: '12', fill: '#7a2a0c' }),
    h('rect', { x: '-28', y: '-28', width: '56', height: '56', rx: '12', fill: '#fbf4ea' }),
    pips.map(([px, py]) => h('circle', { cx: px, cy: py, r: '5', fill: '#2a1a12' })),
  );

const cartridge = (x: number, y: number, angle: number, body: string, label: string) =>
  h(
    'g',
    { transform: `translate(${x} ${y}) rotate(${angle})` },
    h('path', { d: CARTRIDGE, fill: '#1f4d2a', transform: 'translate(5 6)' }),
    h('path', { d: CARTRIDGE, fill: body }),
    h('rect', { x: '-24', y: '-34', width: '48', height: '40', rx: '3', fill: label }),
    h('path', { d: 'M-16-22h32M-16-14h22', stroke: '#fff', 'stroke-width': '4', 'stroke-linecap': 'round', opacity: '0.85' }),
    h('path', { d: 'M-24-42h48', stroke: '#000', 'stroke-width': '2', opacity: '0.15' }),
    h('path', { d: 'M-20 36v4M-12 36v4M-4 36v4M4 36v4M12 36v4M20 36v4', stroke: '#9a7b1c', 'stroke-width': '3' }),
  );

const pawn = (x: number, y: number, fill: string) =>
  h(
    'g',
    { transform: `translate(${x} ${y})` },
    h('ellipse', { cy: '2', rx: '13', ry: '5', fill: '#6b3a10', opacity: '0.45' }),
    h('path', { d: 'M-11 0q0-6 6-8l1-12h8l1 12q6 2 6 8z', fill }),
    h('circle', { cy: '-26', r: '8', fill }),
    h('circle', { cx: '-3', cy: '-29', r: '2.5', fill: '#fff', opacity: '0.5' }),
  );

const chips = (x: number, y: number, count: number) =>
  h(
    'g',
    {},
    range(count).map(index =>
      h(
        'g',
        { transform: `translate(${x} ${y - index * 9})` },
        h('ellipse', { cy: '5', rx: '24', ry: '9', fill: '#9a5b12' }),
        h('ellipse', { rx: '24', ry: '9', fill: '#f2b52c' }),
        h('ellipse', { rx: '15', ry: '5', fill: 'none', stroke: '#b8741a', 'stroke-width': '2' }),
      ),
    ),
  );

export type ClubArtEntry = { readonly name: string; readonly draw: (id: (name: string) => string) => string };

export const CLUB_ARTS: ReadonlyArray<ClubArtEntry> = [
  {
    name: 'Fliperama',
    draw: () =>
      flat([
        h('rect', { width: '320', height: '112', fill: '#12304a' }),
        STARS.slice(0, 12).map(([x, y, r]) => h('rect', { x, y: y * 0.8, width: r * 2, height: r * 2, fill: '#d7e8f5', opacity: '0.7' })),
        h('g', { fill: '#f29e2e' }, h('path', { d: 'M110 104a50 50 0 0 1 100 0z' })),
        h('g', { fill: '#12304a' }, [70, 80, 89, 97].map((y, index) => h('rect', { x: '100', y, width: '120', height: 2 + index * 1.5 }))),
        h('rect', { y: '104', width: '320', height: '76', fill: '#0b2033' }),
        h(
          'g',
          { stroke: '#3cb4a4', 'stroke-width': '1.4' },
          [108, 114, 123, 136, 154, 178].map(y => h('line', { x1: '0', y1: y, x2: '320', y2: y })),
          range(17).map(index => index - 8).map(step => h('line', { x1: 160 + step * 7, y1: '104', x2: 160 + step * 64, y2: '180' })),
        ),
        h('rect', { y: '102.5', width: '320', height: '3', fill: '#f29e2e' }),
      ]),
  },
  {
    name: 'Controle',
    draw: () =>
      flat([
        h('rect', { width: '320', height: '180', fill: '#0f6e66' }),
        h('path', { d: 'M0 180L320 60V180z', fill: '#0c625b' }),
        h(
          'g',
          { stroke: '#7fd6c8', 'stroke-width': '3', 'stroke-linecap': 'round', opacity: '0.45' },
          [[28, 30], [276, 24], [300, 150], [24, 150], [62, 96]].map(([x, y]) => h('path', { d: `M${x - 6} ${y}h12M${x} ${y - 6}v12` })),
        ),
        h(
          'g',
          { transform: 'translate(160 92) rotate(-10) translate(-118 -52)' },
          h('path', { d: PAD, fill: '#0a4a45', transform: 'translate(6 8)' }),
          h('path', { d: PAD, fill: '#f2efe6' }),
          h('path', { d: 'M44 26h12v12h12v12H56v12H44V50H32V38h12z', fill: '#1f2a2a' }),
          h('circle', { cx: '176', cy: '30', r: '8', fill: '#f2a516' }),
          h('circle', { cx: '196', cy: '46', r: '8', fill: '#e5484d' }),
          h('circle', { cx: '156', cy: '46', r: '8', fill: '#2f7fd1' }),
          h('circle', { cx: '176', cy: '62', r: '8', fill: '#3f9c4a' }),
          h('rect', { x: '98', y: '34', width: '16', height: '6', rx: '3', fill: '#b9c4c0' }),
          h('rect', { x: '122', y: '34', width: '16', height: '6', rx: '3', fill: '#b9c4c0' }),
        ),
      ]),
  },
  {
    name: 'Dados',
    draw: () =>
      flat([
        h('rect', { width: '320', height: '180', fill: '#c2501d' }),
        h(
          'g',
          { fill: 'none', stroke: '#d76a33', 'stroke-width': '10' },
          h('circle', { cx: '276', cy: '28', r: '44' }),
          h('circle', { cx: '276', cy: '28', r: '74' }),
          h('circle', { cx: '36', cy: '176', r: '40' }),
        ),
        die(112, 92, -16, [[-14, -14], [0, 0], [14, 14]]),
        die(186, 74, 14, [[-14, -14], [14, -14], [-14, 14], [14, 14], [0, 0]]),
        die(238, 128, -6, [[-14, -14], [14, 14]]),
      ]),
  },
  {
    name: 'Pixels',
    draw: () =>
      flat([
        h('rect', { width: '320', height: '180', fill: '#5aa7d8' }),
        h('rect', { width: '320', height: '40', fill: '#4a97cb' }),
        h('rect', { width: '320', height: '16', fill: '#3d88bd' }),
        h('g', {}, pixels(['..####..', '.######.', '########'], 30, 44, 6, '#f4f8fb')),
        h('g', {}, pixels(['...###...', '.#######.', '#########'], 214, 62, 5, '#f4f8fb')),
        pixels(['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'], 136, 46, 7, '#e5484d'),
        pixels(['..##..', '.#..#.', '#.##.#', '#.##.#', '.#..#.', '..##..'], 262, 20, 4, '#f2b705'),
        pixels(
          [
            '..............................######..........................',
            '......########..............##########.................######.',
            '....############..........##############.............##########',
            '..################......##################.........############',
            '####################..######################....###############',
            '################################################################',
          ],
          0,
          132,
          5,
          '#3f9c4a',
        ),
        h('rect', { y: '162', width: '320', height: '18', fill: '#8a5a2b' }),
        pixels(['#...#...#...#...#...#...#...#...#...#...#...#...#...#...#...#...'], 0, 168, 5, '#6f4520'),
      ]),
  },
  {
    name: 'Cartuchos',
    draw: () =>
      flat([
        h('rect', { width: '320', height: '180', fill: '#2f6b3a' }),
        h('g', { stroke: '#3a7a45', 'stroke-width': '9' }, range(12).map(index => h('line', { x1: index * 34 - 60, y1: '0', x2: index * 34 + 30, y2: '180' }))),
        cartridge(104, 96, -16, '#d6d3cc', '#1f4e9c'),
        cartridge(216, 96, 14, '#f2c230', '#c8322b'),
        cartridge(160, 86, 0, '#efece6', '#1d8a99'),
      ]),
  },
  {
    name: 'Constelação',
    draw: () =>
      flat([
        h('rect', { width: '320', height: '180', fill: '#0e1d33' }),
        STARS.map(([x, y, r]) => h('circle', { cx: x, cy: y, r, fill: '#dce8f5', opacity: '0.85' })),
        h('path', { d: 'M40 120L78 86 118 100 150 60 190 74 214 40', fill: 'none', stroke: '#9cc3e6', 'stroke-width': '1.2', opacity: '0.6' }),
        [[40, 120], [78, 86], [118, 100], [150, 60], [190, 74], [214, 40]].map(([x, y]) => h('circle', { cx: x, cy: y, r: '3', fill: '#fff' })),
        h(
          'g',
          { transform: 'translate(252 112)' },
          h('circle', { r: '30', fill: '#e3a23b' }),
          h('path', { d: 'M0-30a30 30 0 0 1 0 60a40 40 0 0 0 0-60z', fill: '#c98526' }),
          h('ellipse', { rx: '52', ry: '11', fill: 'none', stroke: '#f3e3c2', 'stroke-width': '4', transform: 'rotate(-18)' }),
          h('path', { d: 'M-30 4a30 30 0 0 0 60 0', fill: '#e3a23b', transform: 'rotate(-18)' }),
        ),
      ]),
  },
  {
    name: 'Tabuleiro',
    draw: () =>
      flat([
        h('rect', { width: '320', height: '180', fill: '#d1842c' }),
        h('rect', { y: '120', width: '320', height: '60', fill: '#c5782a' }),
        h(
          'g',
          { transform: 'translate(160 100) scale(1 0.55) rotate(45)' },
          h('rect', { x: '-62', y: '-62', width: '124', height: '124', fill: '#7a4512', transform: 'translate(6 6)' }),
          range(36).map(index => {
            const column = index % 6;
            const row = Math.floor(index / 6);
            return h('rect', { x: -60 + column * 20, y: -60 + row * 20, width: '20', height: '20', fill: (column + row) % 2 ? '#8c4f17' : '#f6ead2' });
          }),
        ),
        pawn(132, 92, '#1f4e9c'),
        pawn(186, 112, '#c8322b'),
        pawn(204, 82, '#2f7d3b'),
      ]),
  },
  {
    name: 'Arcade',
    draw: id =>
      flat([
        h('defs', {}, h('pattern', { id: id('dots'), width: '12', height: '12', patternUnits: 'userSpaceOnUse' }, h('circle', { cx: '3', cy: '3', r: '2', fill: '#c98f12' }))),
        h('rect', { width: '320', height: '180', fill: '#f2c230' }),
        h('rect', { width: '320', height: '180', fill: `url(#${id('dots')})`, opacity: '0.5' }),
        h(
          'g',
          { transform: 'translate(0 10)' },
          h('rect', { x: '70', y: '104', width: '180', height: '40', rx: '10', fill: '#1c1c1e' }),
          h('rect', { x: '70', y: '100', width: '180', height: '36', rx: '10', fill: '#38383a' }),
          h('ellipse', { cx: '120', cy: '112', rx: '22', ry: '8', fill: '#1c1c1e' }),
          h('rect', { x: '116', y: '58', width: '8', height: '54', rx: '4', fill: '#a1a1a6' }),
          h('circle', { cx: '120', cy: '54', r: '17', fill: '#d93a2f' }),
          h('circle', { cx: '114', cy: '48', r: '5', fill: '#fff', opacity: '0.45' }),
          ([[176, '#2f7fd1'], [204, '#3f9c4a'], [232, '#d93a2f']] as const).map(([x, color]) =>
            h('g', {}, h('ellipse', { cx: x, cy: '118', rx: '11', ry: '5', fill: '#1c1c1e' }), h('ellipse', { cx: x, cy: '114', rx: '11', ry: '5', fill: color })),
          ),
        ),
      ]),
  },
  {
    name: 'Memphis',
    draw: () =>
      flat([
        h('rect', { width: '320', height: '180', fill: '#f1e6d0' }),
        h('path', { d: 'M0 60q20-24 40 0t40 0 40 0 40 0', fill: 'none', stroke: '#1d1d1f', 'stroke-width': '6', 'stroke-linecap': 'round', transform: 'translate(16 -20)' }),
        h('path', { d: 'M200 150q20-24 40 0t40 0 40 0', fill: 'none', stroke: '#17a398', 'stroke-width': '6', 'stroke-linecap': 'round', transform: 'translate(-20 10)' }),
        h('path', { d: 'M232 22l30 52h-60z', fill: 'none', stroke: '#e4572e', 'stroke-width': '6', 'stroke-linejoin': 'round' }),
        h('path', { d: 'M44 112l22 38H22z', fill: '#e4572e' }),
        h('circle', { cx: '160', cy: '92', r: '34', fill: '#17a398' }),
        h('circle', { cx: '172', cy: '80', r: '34', fill: 'none', stroke: '#1d1d1f', 'stroke-width': '5' }),
        h('rect', { x: '270', y: '96', width: '30', height: '30', fill: '#f2c14e', transform: 'rotate(18 285 111)' }),
        h('path', { d: 'M92 150l10-10 10 10 10-10 10 10 10-10', fill: 'none', stroke: '#2f6fb5', 'stroke-width': '4', 'stroke-linejoin': 'round' }),
        range(16).map(index => h('circle', { cx: 110 + (index % 4) * 10, cy: 18 + Math.floor(index / 4) * 10, r: '2.2', fill: '#1d1d1f' })),
      ]),
  },
  {
    name: 'Fichas',
    draw: () =>
      flat([
        h('rect', { width: '320', height: '180', fill: '#0f5a5e' }),
        h('rect', { y: '136', width: '320', height: '44', fill: '#0c4c50' }),
        [[48, 36], [276, 44], [228, 22], [70, 120], [292, 110]].map(([x, y]) =>
          h('path', { d: `M${x} ${y - 8}l2.5 5.5 5.5 2.5-5.5 2.5-2.5 5.5-2.5-5.5-5.5-2.5 5.5-2.5z`, fill: '#f6dc9a' }),
        ),
        chips(116, 140, 4),
        chips(166, 146, 7),
        chips(214, 138, 3),
        h(
          'g',
          { transform: 'translate(244 84) rotate(20)' },
          h('circle', { r: '20', fill: '#9a5b12', transform: 'translate(2 3)' }),
          h('circle', { r: '20', fill: '#f4c544' }),
          h('circle', { r: '13', fill: 'none', stroke: '#b8741a', 'stroke-width': '2.5' }),
          h('path', { d: 'M0-7l2 4.5 5 .7-3.6 3.5.9 5L0 4.3-4.3 6.7l.9-5-3.6-3.5 5-.7z', fill: '#b8741a' }),
        ),
      ]),
  },
];

export const CLUB_ART_VIEWBOX = '0 0 320 180';

export function clubArtMarkup(art: number, prefix: string) {
  const entry = CLUB_ARTS[art] || CLUB_ARTS[0];
  return entry.draw(name => `${prefix}-${name}`);
}

export function clubArtSvg(art: number, prefix = 'club-art') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${CLUB_ART_VIEWBOX}" preserveAspectRatio="xMidYMid slice">${clubArtMarkup(art, prefix)}</svg>`;
}
