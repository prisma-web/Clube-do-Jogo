import { quickCardEnamel, type QuickCardColor } from '@clube-do-jogo/domain';

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = s / 100;
  const light = l / 100;
  const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
  const p = 2 * light - q;
  const part = (t: number) => {
    const k = ((t % 1) + 1) % 1;
    if (k < 1 / 6) return p + (q - p) * 6 * k;
    if (k < 1 / 2) return q;
    if (k < 2 / 3) return p + (q - p) * (2 / 3 - k) * 6;
    return p;
  };
  const channel = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return [channel(part(hue + 1 / 3)), channel(part(hue)), channel(part(hue - 1 / 3))];
}

export function nativeColor(color: QuickCardColor): string {
  if (typeof color !== 'string') {
    const [r, g, b] = hslToRgb(color.h, color.s, color.l);
    return `rgba(${r}, ${g}, ${b}, ${color.a})`;
  }
  const value = color.trim();
  if (value === 'transparent') return 'rgba(0, 0, 0, 0)';
  const rgb = value.match(/^rgba?\(([^)]*)\)$/i);
  if (!rgb) return value;
  const parts = rgb[1].split(/[\s,/]+/).filter(Boolean);
  const alpha = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
  return `rgba(${parseFloat(parts[0])}, ${parseFloat(parts[1])}, ${parseFloat(parts[2])}, ${alpha})`;
}

export function enamel(hue: number, gold: boolean): { hi: string; lo: string } {
  const colors = quickCardEnamel(hue, gold);
  return { hi: nativeColor(colors.hi), lo: nativeColor(colors.lo) };
}

export function genreHsl(hue: number, s: number, l: number, a = 1): string {
  return nativeColor({ h: hue, s, l, a });
}
