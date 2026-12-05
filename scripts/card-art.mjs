import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = 'apps/mobile/assets/cards';

const BUBBLE = 'M-165.8 111.8A200 200 0 1 1-78.1 184.1C-100 175-138 203-170 203C-184 203-190 191-184 179C-176 163-153.5 130-165.8 111.8Z';
const BUTTONS = [[0, -87, '#9b87ff'], [87, 0, '#23aaa1'], [0, 87, '#fa6b5d'], [-87, 0, '#fbb23f']];

function mix(hex, to, t) {
  const a = hex.match(/\w\w/g).map(x => parseInt(x, 16));
  const b = to.match(/\w\w/g).map(x => parseInt(x, 16));
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

function logo() {
  const grads = BUTTONS.map(([, , c], i) =>
    `<radialGradient id="b${i}" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="${mix(c, '#ffffff', 0.55)}"/><stop offset=".5" stop-color="${c}"/><stop offset="1" stop-color="${mix(c, '#000000', 0.42)}"/></radialGradient>`).join('');
  const domes = BUTTONS.map(([x, y], i) =>
    `<circle cx="${x}" cy="${y + 7}" r="41" fill="#05040a" opacity=".55"/><circle cx="${x}" cy="${y}" r="40" fill="url(#b${i})"/>` +
    `<circle cx="${x}" cy="${y}" r="38.5" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="3"/>` +
    `<ellipse cx="${x - 12}" cy="${y - 16}" rx="14" ry="8" transform="rotate(-28 ${x - 12} ${y - 16})" fill="#fff" opacity=".62"/>`).join('');
  return `<defs>
    <linearGradient id="ink" x1="0" y1="-200" x2="0" y2="200" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3f3d5c"/><stop offset="1" stop-color="#16151f"/></linearGradient>
    <linearGradient id="rim" x1="-210" y1="-210" x2="210" y2="210" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff"/><stop offset=".42" stop-color="#cfd3e2"/><stop offset=".58" stop-color="#ffffff"/><stop offset="1" stop-color="#a9afc2"/></linearGradient>
    <linearGradient id="gl" x1="0" y1="-205" x2="0" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <filter id="sh" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur in="SourceAlpha" stdDeviation="14"/><feOffset dy="14"/><feComponentTransfer><feFuncA type="linear" slope=".6"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>${grads}</defs>
    <g filter="url(#sh)">
      <path d="${BUBBLE}" fill="url(#rim)" stroke="url(#rim)" stroke-width="50" stroke-linejoin="round"/>
      <path d="${BUBBLE}" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="10" stroke-linejoin="round"/>
      <path d="${BUBBLE}" fill="url(#ink)"/>
      <path d="${BUBBLE}" fill="url(#gl)"/>
      ${domes}
    </g>`;
}

function guilloche() {
  const cx = 315;
  const cy = 378;
  const rosette = Array.from({ length: 60 }, (_, k) => `<ellipse cx="${cx}" cy="${cy}" rx="250" ry="92" transform="rotate(${k * 3} ${cx} ${cy})"/>`).join('');
  const inner = Array.from({ length: 36 }, (_, k) => `<ellipse cx="${cx}" cy="${cy}" rx="165" ry="165" transform="rotate(${k * 10} ${cx} ${cy}) translate(0 26) scale(1 .78)"/>`).join('');
  const wave = (r, amp, lobes) => {
    let d = '';
    for (let i = 0; i <= 360; i++) {
      const t = (i / 360) * Math.PI * 2;
      const rr = r + amp * Math.sin(lobes * t);
      d += `${i ? 'L' : 'M'}${(cx + rr * Math.cos(t)).toFixed(1)} ${(cy + rr * Math.sin(t)).toFixed(1)}`;
    }
    return `<path d="${d}Z"/>`;
  };
  const lines = [];
  for (let y = 20; y < 880; y += 18) {
    let d = `M0 ${y}`;
    for (let x = 0; x <= 630; x += 15) d += ` L${x} ${(y + 4 * Math.sin(x / 26 + y / 40)).toFixed(1)}`;
    lines.push(`<path d="${d}"/>`);
  }
  const rings = [[272, 7, 30, '#9b87ff'], [284, 6, 30, '#23aaa1'], [296, 7, 36, '#fbb23f'], [308, 5, 36, '#fa6b5d']]
    .map(([r, a, l, c]) => `<g stroke="${c}" stroke-opacity=".28">${wave(r, a, l)}</g>`).join('');
  return `<g fill="none" stroke="#fff" stroke-opacity=".035" stroke-width="1">${lines.join('')}</g>
    <g fill="none" stroke="#c9c0ff" stroke-opacity=".09" stroke-width="1">${rosette}</g>
    <g fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="1">${inner}</g>
    <g fill="none" stroke-width="1.4">${rings}</g>`;
}

function corner(x, y) {
  const s = 44.1 / 40;
  return `<g transform="translate(${x} ${y}) scale(${s})" opacity=".85"><circle cx="20" cy="9" r="5" fill="#9b87ff"/><circle cx="31" cy="20" r="5" fill="#23aaa1"/><circle cx="20" cy="31" r="5" fill="#fa6b5d"/><circle cx="9" cy="20" r="5" fill="#fbb23f"/></g>`;
}

function back() {
  const inset = 27.7;
  const c = 26.5;
  const dots = ['#9b87ff', '#23aaa1', '#fa6b5d', '#fbb23f']
    .map((color, i) => `<circle cx="${315 + (i - 1.5) * 19.5}" cy="${880 - 84.5 - 4.7}" r="4.7" fill="${color}"/><circle cx="${315 + (i - 1.5) * 19.5}" cy="${880 - 84.5 - 4.7}" r="8" fill="${color}" opacity=".18"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 630 880" width="630" height="880">
    <defs>
      <linearGradient id="ground" x1="0" y1="0" x2="1" y2="1" gradientTransform="rotate(-25 .5 .5)"><stop offset="0" stop-color="#4a4870"/><stop offset=".42" stop-color="#36354f"/><stop offset="1" stop-color="#24232f"/></linearGradient>
      <radialGradient id="halo"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".3" stop-color="#beb2ff" stop-opacity=".1"/><stop offset=".62" stop-color="#fff" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="630" height="880" fill="url(#ground)"/>
    ${guilloche()}
    <circle cx="315" cy="378.4" r="289.8" fill="url(#halo)"/>
    <rect x="${inset}" y="${inset}" width="${630 - inset * 2}" height="${880 - inset * 2}" rx="18.9" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="3"/>
    <rect x="${inset + 0.5}" y="${inset + 0.5}" width="${630 - inset * 2 - 1}" height="${880 - inset * 2 - 1}" rx="18.4" fill="none" stroke="#fff" stroke-opacity=".26" stroke-width="1.2"/>
    <rect x="${inset + 3.5}" y="${inset + 3.5}" width="${630 - inset * 2 - 7}" height="${880 - inset * 2 - 7}" rx="15.4" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="5.7"/>
    ${corner(c, c)}${corner(630 - c - 44.1, c)}${corner(c, 880 - c - 44.1)}${corner(630 - c - 44.1, 880 - c - 44.1)}
    <g transform="translate(315 378.4) scale(${352.8 / 500})">${logo()}</g>
    ${dots}
  </svg>`;
}

function starField(width, height, seed) {
  const sizes = [[9, 7.5, 0.8], [14, 12, 1.1], [23, 19, 1.5], [37, 31, 2]];
  const px = width / 600;
  const stars = [];
  sizes.forEach(([tw, th, r], i) => {
    const x = 10 + ((seed >>> (i * 3)) % 80);
    const y = 10 + ((seed >>> (i * 5 + 1)) % 80);
    const cw = (tw / 100) * width;
    const ch = (th / 100) * height;
    for (let col = 0; col * cw < width; col++) {
      for (let row = 0; row * ch < height; row++) {
        stars.push(`<circle cx="${(col * cw + (x / 100) * cw).toFixed(1)}" cy="${(row * ch + (y / 100) * ch).toFixed(1)}" r="${(r * 2.2 * px).toFixed(2)}" fill="url(#star)"/>`);
      }
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs><radialGradient id="star"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
    ${stars.join('')}</svg>`;
}

function hatch(width, height, angle, spacing, opacity) {
  const diagonal = Math.hypot(width, height);
  const step = (spacing / 100) * diagonal;
  const lines = [];
  for (let d = -diagonal; d < diagonal; d += step) lines.push(`<line x1="${d.toFixed(1)}" y1="${-diagonal}" x2="${d.toFixed(1)}" y2="${diagonal}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <g transform="translate(${width / 2} ${height / 2}) rotate(${angle})" stroke="#fff" stroke-opacity="${opacity}" stroke-width="${(0.16 / 100) * diagonal * 1.6}">${lines.join('')}</g></svg>`;
}

const GEM = { canvasW: 470, canvasH: 280, x: 30, y: 20, w: 410, h: 200, inset: 12 };

function hexPoints(x, y, w, h) {
  return [[0.15, 0], [0.85, 0], [1, 0.5], [0.85, 1], [0.15, 1], [0, 0.5]].map(([px, py]) => `${(x + px * w).toFixed(1)},${(y + py * h).toFixed(1)}`).join(' ');
}

function gem(body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${GEM.canvasW}" height="${GEM.canvasH}">${body}</svg>`;
}

const inner = hexPoints(GEM.x + GEM.inset, GEM.y + GEM.inset, GEM.w - GEM.inset * 2, GEM.h - GEM.inset * 2);
const outer = hexPoints(GEM.x, GEM.y, GEM.w, GEM.h);

function gemRim(stops) {
  const gradient = stops.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join('');
  return gem(`<defs>
      <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1" gradientTransform="rotate(25 .5 .5)">${gradient}</linearGradient>
      <filter id="sh" x="-20%" y="-30%" width="140%" height="170%"><feGaussianBlur in="SourceAlpha" stdDeviation="11"/><feOffset dy="18"/><feComponentTransfer><feFuncA type="linear" slope=".55"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <polygon points="${outer}" fill="url(#rim)" filter="url(#sh)"/>`);
}

const files = {
  'back.webp': [back(), 1080, 1509, 88],
  'stars.webp': [starField(1080, 1509, 7), 1080, 1509, 80],
  'hatch-a.webp': [hatch(1080, 1509, 45, 1.3, 0.34), 1080, 1509, 80],
  'hatch-b.webp': [hatch(1080, 1509, 135, 1.7, 1), 1080, 1509, 80],
  'gem-rim-silver.webp': [gemRim([[0, '#fdfdff'], [0.28, '#a7adba'], [0.5, '#f2f4f9'], [0.76, '#767d8b'], [1, '#dadee7']]), GEM.canvasW, GEM.canvasH, 92],
  'gem-rim-gold.webp': [gemRim([[0, '#fff6cf'], [0.3, '#c9962e'], [0.52, '#ffefb0'], [0.78, '#8a5f17'], [1, '#e8c164']]), GEM.canvasW, GEM.canvasH, 92],
  'gem-fill.webp': [gem(`<polygon points="${inner}" fill="#fff"/>`), GEM.canvasW, GEM.canvasH, 92],
  'gem-glow.webp': [gem(`<defs><radialGradient id="g" cx=".5" cy="0" r=".72" gradientTransform="translate(.5 0) scale(1.2 .95) translate(-.5 0)"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><polygon points="${inner}" fill="url(#g)"/>`), GEM.canvasW, GEM.canvasH, 92],
  'gem-shine.webp': [gem(`<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".4" stop-color="#fff" stop-opacity=".08"/><stop offset=".52" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><polygon points="${inner}" fill="url(#s)"/>`), GEM.canvasW, GEM.canvasH, 92],
};

for (const [name, [svg, width, height, quality]] of Object.entries(files)) {
  const image = await sharp(Buffer.from(svg), { density: 72 * (width / Number(svg.match(/width="([\d.]+)"/)[1])) })
    .resize(width, height)
    .webp({ quality, alphaQuality: 100, effort: 6 })
    .toBuffer();
  const path = join(root, out, name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, image);
}
