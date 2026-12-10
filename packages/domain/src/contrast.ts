export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

export const CONTRAST_BODY_TEXT = 4.5;
export const CONTRAST_LARGE_TEXT = 3;

export function parseColor(value: string): Rgba | null {
  const color = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(color);
  if (hex) {
    let digits = hex[1];
    if (digits.length === 3 || digits.length === 4) digits = [...digits].map(digit => digit + digit).join('');
    if (digits.length !== 6 && digits.length !== 8) return null;
    const channel = (index: number) => parseInt(digits.slice(index, index + 2), 16);
    return { r: channel(0), g: channel(2), b: channel(4), a: digits.length === 8 ? channel(6) / 255 : 1 };
  }
  const hsl = /^hsla?\(\s*(-?[\d.]+)(?:deg)?\s*[, ]\s*([\d.]+)%\s*[, ]\s*([\d.]+)%\s*(?:[,/]\s*([\d.]+)\s*)?\)$/.exec(color);
  if (hsl) {
    const [hue, saturation, lightness] = [Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100];
    const chroma = saturation * Math.min(lightness, 1 - lightness);
    const channel = (n: number) => {
      const k = (n + hue / 30) % 12;
      return Math.round(255 * (lightness - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return { r: channel(0), g: channel(8), b: channel(4), a: hsl[4] === undefined ? 1 : Number(hsl[4]) };
  }
  const functional = /^rgba?\(([^)]+)\)$/.exec(color);
  if (!functional) return null;
  const parts = functional[1].split(',').map(part => Number(part.trim()));
  if ((parts.length !== 3 && parts.length !== 4) || parts.some(part => !Number.isFinite(part))) return null;
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length === 4 ? parts[3] : 1 };
}

export function compositeOver(top: Rgba, bottom: Rgba): Rgba {
  const mix = (front: number, back: number) => front * top.a + back * (1 - top.a);
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 };
}

export function relativeLuminance({ r, g, b }: Rgba): number {
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrastRatio(foreground: string, background: string, base = '#ffffff'): number {
  const baseColor = parseColor(base);
  const back = parseColor(background);
  const front = parseColor(foreground);
  if (!baseColor || !back || !front) throw new Error(`Cor inválida: ${[foreground, background, base].join(', ')}`);
  const solidBack = compositeOver(back, compositeOver(baseColor, { r: 255, g: 255, b: 255, a: 1 }));
  const solidFront = compositeOver(front, solidBack);
  const lighter = Math.max(relativeLuminance(solidFront), relativeLuminance(solidBack));
  const darker = Math.min(relativeLuminance(solidFront), relativeLuminance(solidBack));
  return (lighter + 0.05) / (darker + 0.05);
}
