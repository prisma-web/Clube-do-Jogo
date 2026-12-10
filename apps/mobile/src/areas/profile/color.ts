import { parseColor } from '@clube-do-jogo/domain';

export type Rgb = readonly [number, number, number];

export function toRgb(value: string): Rgb | null {
  const color = parseColor(value);
  return color ? [color.r / 255, color.g / 255, color.b / 255] : null;
}

export function mixRgb(a: Rgb, b: Rgb, share: number): Rgb {
  const t = Math.min(1, Math.max(0, share));
  return [a[0] * t + b[0] * (1 - t), a[1] * t + b[1] * (1 - t), a[2] * t + b[2] * (1 - t)];
}

export function rgbText(color: Rgb): string {
  return `rgb(${color.map((channel) => Math.round(channel * 255)).join(',')})`;
}
