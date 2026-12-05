import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ink = '#201f2d';
const buttons = [
  { x: 0, y: -1, color: '#7a61f8' },
  { x: 1, y: 0, color: '#23aaa1' },
  { x: 0, y: 1, color: '#fa6b5d' },
  { x: -1, y: 0, color: '#fbb23f' },
];
const regular = { outline: 16, radius: 40, offset: 87 };
const small = { outline: 20, radius: 47, offset: 92 };

const bubble =
  'M-165.8 111.8A200 200 0 1 1-78.1 184.1C-100 175-138 203-170 203C-184 203-190 191-184 179C-176 163-153.5 130-165.8 111.8Z';

const circles = ({ radius, offset }, fill) =>
  buttons.map(({ x, y, color }) => `<circle cx="${x * offset}" cy="${y * offset}" r="${radius}" fill="${fill ?? color}"/>`).join('');

const mark = shape =>
  `<path d="${bubble}" fill="#fff" stroke="#fff" stroke-width="${shape.outline * 2}" stroke-linejoin="round"/>` +
  `<path d="${bubble}" fill="${ink}"/>${circles(shape)}`;

const silhouette = shape =>
  `<mask id="buttons"><rect x="-256" y="-256" width="512" height="512" fill="#fff"/>${circles(shape, '#000')}</mask>` +
  `<path d="${bubble}" fill="#fff" mask="url(#buttons)"/>`;

const scaled = (content, scale) => `<g transform="scale(${scale})">${content}</g>`;

const backdrop = (scale = 1) => {
  const clusters = [];
  for (let row = -5; row <= 5; row += 1) {
    for (let column = -4; column <= 4; column += 1) {
      const x = column * 128 + (row % 2 ? 64 : 0);
      clusters.push(`<g transform="translate(${x} ${row * 92})">${circles({ radius: 9, offset: 19 }, '#fff')}</g>`);
    }
  }
  return (
    '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4be8ff"/><stop offset="1" stop-color="#12b4e4"/></linearGradient>' +
    `<rect x="-256" y="-256" width="512" height="512" fill="url(#sky)"/><g opacity=".22" transform="scale(${scale})">${clusters.join('')}</g>`
  );
};

const square = (content, half = 256) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-half} ${-half} ${half * 2} ${half * 2}">${content}</svg>\n`;

const logo = square(mark(regular), 222);
const favicon = square(mark(small), 226);
const tile = scale => square(backdrop() + scaled(mark(regular), scale));

const png = (svg, size, opaque = false) => {
  const image = sharp(Buffer.from(svg), { density: 600 }).resize(size, size);
  return (opaque ? image.removeAlpha() : image).png({ compressionLevel: 9 }).toBuffer();
};

async function ico(svg, sizes) {
  const images = await Promise.all(sizes.map(size => png(svg, size)));
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  images.forEach((image, index) => {
    const entry = 6 + 16 * index;
    header.writeUInt8(sizes[index] % 256, entry);
    header.writeUInt8(sizes[index] % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  });
  return Buffer.concat([header, ...images]);
}

const files = {
  'apps/web/public/brand/logo.svg': logo,
  'apps/web/src/app/icon.svg': favicon,
  'apps/web/src/app/favicon.ico': await ico(favicon, [16, 32, 48]),
  'apps/web/src/app/apple-icon.png': await png(tile(0.9), 180, true),
  'apps/web/public/icons/club-do-jogo-192.png': await png(logo, 192),
  'apps/web/public/icons/club-do-jogo-512.png': await png(logo, 512),
  'apps/web/public/icons/club-do-jogo-maskable-192.png': await png(tile(0.72), 192, true),
  'apps/web/public/icons/club-do-jogo-maskable-512.png': await png(tile(0.72), 512, true),
  'apps/web/public/icons/club-do-jogo-badge.png': await png(square(silhouette(small), 222), 96),
  'apps/mobile/assets/icon.png': await png(tile(0.9), 1024, true),
  'apps/mobile/assets/brand/logo.png': await png(logo, 512),
  'apps/mobile/assets/brand/adaptive-foreground.png': await png(square(scaled(mark(regular), 0.54)), 1024),
  'apps/mobile/assets/brand/adaptive-background.png': await png(square(backdrop(2 / 3)), 1024, true),
  'apps/mobile/assets/brand/adaptive-monochrome.png': await png(square(scaled(silhouette(regular), 0.54)), 1024),
  'apps/mobile/assets/brand/notification.png': await png(square(silhouette(small), 222), 96),
};

for (const [path, content] of Object.entries(files)) {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), content);
}
