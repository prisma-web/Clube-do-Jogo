import { BRAND_BUBBLE as BUBBLE, BRAND_BUTTONS, BRAND_SHAPE } from './brand-mark';

export const QUICK_CARD_BACK_DOTS = ['#9b87ff', '#23aaa1', '#fa6b5d', '#fbb23f'] as const;

export function mixHex(hex: string, to: string, t: number): string {
  if (!/^#[0-9a-f]{6}/i.test(hex)) return hex;
  const channels = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const a = channels(hex);
  const b = channels(to);
  return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

const SVG = 'xmlns="http://www.w3.org/2000/svg"';
export const QUICK_CARD_MARK_SPAN = 500;
export const QUICK_CARD_BUTTON_SPAN = 100;

function domeGradient(slot: number): string {
  const { color } = BRAND_BUTTONS[slot];
  return `<radialGradient id="b${slot}" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="${mixHex(color, "#ffffff", 0.55)}"/><stop offset=".5" stop-color="${color}"/><stop offset="1" stop-color="${mixHex(color, "#000000", 0.42)}"/></radialGradient>`;
}

function dome(slot: number, x: number, y: number): string {
  return `<circle cx="${x}" cy="${y + 7}" r="41" fill="#05040a" opacity=".55"/><circle cx="${x}" cy="${y}" r="40" fill="url(#b${slot})"/><circle cx="${x}" cy="${y}" r="38.5" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="3"/><ellipse cx="${x - 12}" cy="${y - 16}" rx="14" ry="8" transform="rotate(-28 ${x - 12} ${y - 16})" fill="#fff" opacity=".62"/>`;
}

function markSvg(slots: readonly number[]): string {
  const half = QUICK_CARD_MARK_SPAN / 2;
  return `<svg ${SVG} viewBox="${-half} ${-half} ${QUICK_CARD_MARK_SPAN} ${QUICK_CARD_MARK_SPAN}"><defs>
    <linearGradient id="ink" x1="0" y1="-200" x2="0" y2="200" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3f3d5c"/><stop offset="1" stop-color="#16151f"/></linearGradient>
    <linearGradient id="rim" x1="-210" y1="-210" x2="210" y2="210" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff"/><stop offset=".42" stop-color="#cfd3e2"/><stop offset=".58" stop-color="#ffffff"/><stop offset="1" stop-color="#a9afc2"/></linearGradient>
    <linearGradient id="gl" x1="0" y1="-205" x2="0" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <filter id="sh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="#05040c" flood-opacity=".6"/></filter>${slots.map(domeGradient).join("")}</defs>
    <g filter="url(#sh)">
      <path d="${BUBBLE}" fill="url(#rim)" stroke="url(#rim)" stroke-width="50" stroke-linejoin="round"/>
      <path d="${BUBBLE}" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="10" stroke-linejoin="round"/>
      <path d="${BUBBLE}" fill="url(#ink)"/>
      <path d="${BUBBLE}" fill="url(#gl)"/>
      ${slots.map((slot) => dome(slot, BRAND_BUTTONS[slot].x * BRAND_SHAPE.offset, BRAND_BUTTONS[slot].y * BRAND_SHAPE.offset)).join("")}
    </g></svg>`;
}

export function quickCardBackMarkSvg(): string {
  return markSvg([0, 1, 2, 3]);
}

export function quickCardBubbleSvg(): string {
  return markSvg([]);
}

export function quickCardButtonSvg(slot: number): string {
  const half = QUICK_CARD_BUTTON_SPAN / 2;
  return `<svg ${SVG} viewBox="${-half} ${-half} ${QUICK_CARD_BUTTON_SPAN} ${QUICK_CARD_BUTTON_SPAN}"><defs>${domeGradient(slot)}</defs>${dome(slot, 0, 0)}</svg>`;
}

export function quickCardBackArtSvg(): string {
  const cx = 315;
  const cy = 378;
  const rosette: string[] = [];
  for (let k = 0; k < 60; k++) rosette.push(`<ellipse cx="${cx}" cy="${cy}" rx="250" ry="92" transform="rotate(${k * 3} ${cx} ${cy})"/>`);
  const inner: string[] = [];
  for (let k = 0; k < 36; k++)
    inner.push(`<ellipse cx="${cx}" cy="${cy}" rx="165" ry="165" transform="rotate(${k * 10} ${cx} ${cy}) translate(0 26) scale(1 .78)"/>`);
  const wave = (r: number, amp: number, lobes: number) => {
    let d = "";
    for (let i = 0; i <= 360; i++) {
      const t = (i / 360) * Math.PI * 2;
      const rr = r + amp * Math.sin(lobes * t);
      d += `${i ? "L" : "M"}${(cx + rr * Math.cos(t)).toFixed(1)} ${(cy + rr * Math.sin(t)).toFixed(1)}`;
    }
    return `<path d="${d}Z"/>`;
  };
  const lines: string[] = [];
  for (let y = 20; y < 880; y += 18) {
    let d = `M0 ${y}`;
    for (let x = 0; x <= 630; x += 15) d += ` L${x} ${(y + 4 * Math.sin(x / 26 + y / 40)).toFixed(1)}`;
    lines.push(`<path d="${d}"/>`);
  }
  const rings = (
    [
      [272, 7, 30, "#9b87ff"],
      [284, 6, 30, "#23aaa1"],
      [296, 7, 36, "#fbb23f"],
      [308, 5, 36, "#fa6b5d"],
    ] as const
  )
    .map(([r, a, l, c]) => `<g stroke="${c}" stroke-opacity=".28">${wave(r, a, l)}</g>`)
    .join("");
  const corner = (x: number, y: number) =>
    `<g transform="translate(${x} ${y}) scale(1.1)" opacity=".85"><circle cx="20" cy="9" r="5" fill="#9b87ff"/><circle cx="31" cy="20" r="5" fill="#23aaa1"/><circle cx="20" cy="31" r="5" fill="#fa6b5d"/><circle cx="9" cy="20" r="5" fill="#fbb23f"/></g>`;
  const size = 44;
  const left = 26.5;
  const top = 37;
  const corners = [corner(left, top), corner(630 - left - size, top), corner(left, 880 - top - size), corner(630 - left - size, 880 - top - size)].join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 630 880" preserveAspectRatio="xMidYMid slice">
    <g fill="none" stroke="#fff" stroke-opacity=".035" stroke-width="1">${lines.join("")}</g>
    <g fill="none" stroke="#c9c0ff" stroke-opacity=".09" stroke-width="1">${rosette.join("")}</g>
    <g fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="1">${inner.join("")}</g>
    <g fill="none" stroke-width="1.4">${rings}</g>${corners}</svg>`;
}

