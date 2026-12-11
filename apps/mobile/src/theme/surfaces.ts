import { createContext, use } from 'react';
import type { AppSection } from '@clube-do-jogo/domain';
import { countThemedRender } from '@/boot/nav-counter';
import { REM, useThemeId, type ThemeId } from './index';
import { themeFonts, themeShapes, type GeneratedThemeId, type ThemeFontKey } from './theme-shapes.generated';

export interface PaintStop {
  readonly color: string;
  readonly positions: readonly string[];
}

export interface PaintLayer {
  readonly type: 'linear' | 'radial';
  readonly repeating: boolean;
  readonly angle?: number;
  readonly shape?: 'circle' | 'ellipse';
  readonly size?: readonly string[];
  readonly at?: readonly string[];
  readonly stops: readonly PaintStop[];
  readonly placement: { readonly position: readonly string[]; readonly size: readonly string[]; readonly repeat: string } | null;
}

export interface PaintSpec {
  readonly color: string | null;
  readonly layers: readonly PaintLayer[];
}

export type Fill = PaintSpec | string;

export interface SoftButtonLook {
  readonly paint: PaintSpec | null;
  readonly fill: string | null;
  readonly ink: string | null;
  readonly shadow: string;
  readonly pressShadow: string | null;
}

export interface ThemeShape {
  readonly scheme: string;
  readonly colors: Readonly<Record<string, string>>;
  readonly surfaces: Readonly<Record<string, string>>;
  readonly components: Readonly<Record<string, string>>;
  readonly paints: Readonly<Record<string, PaintSpec>>;
  readonly buttons: {
    readonly pressDepth: number | null;
    readonly filled: { readonly shadow: string; readonly pressShadow: string | null };
    readonly gray: SoftButtonLook;
    readonly tinted: SoftButtonLook;
    readonly destructive: SoftButtonLook;
  };
  readonly pattern: { readonly image: string | null; readonly size: string; readonly opacity: number };
  readonly sections: Readonly<Record<string, Readonly<Record<string, string>>>> | null;
  readonly scene: string | null;
}

const shapes: Readonly<Record<GeneratedThemeId, ThemeShape>> = themeShapes;

export const ThemeSection = createContext<AppSection | null>(null);

export function shapeOf(id: ThemeId): ThemeShape {
  return shapes[id as GeneratedThemeId];
}

export function useThemeShape(): ThemeShape {
  return shapeOf(useThemeId());
}

export function useFill(name: string): Fill | undefined {
  countThemedRender();
  const shape = useThemeShape();
  const section = use(ThemeSection);
  const scoped = shape.sections && section ? shape.sections[section]?.[name] : undefined;
  if (scoped) return scoped;
  const paint = shape.paints[name];
  if (paint) return paint;
  const value = shape.components[name] ?? shape.surfaces[name] ?? shape.colors[name];
  return value && value !== 'none' ? nativeColor(value) : undefined;
}

export function fontFamily(key: string | undefined): string | undefined {
  return key && key in themeFonts ? themeFonts[key as ThemeFontKey].family : undefined;
}

export function cssPixels(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const match = /^(-?\d*\.?\d+)(px|rem)?$/.exec(value.trim());
  if (!match) return undefined;
  return match[2] === 'rem' ? Number(match[1]) * REM : Number(match[1]);
}

export function splitTopLevel(value: string, separator = ','): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of value) {
    if (char === '(') depth++;
    else if (char === ')') depth--;
    if (depth === 0 && (separator === ' ' ? /\s/.test(char) : char === separator)) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

const hex2 = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');

export function nativeColor(value: string): string {
  return value.replace(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[/,]\s*([\d.]+)(%?))?\s*\)/g, (_, r, g, b, a, percent) => {
    const alpha = a === undefined ? 1 : Number(a) / (percent ? 100 : 1);
    return `#${hex2(Number(r))}${hex2(Number(g))}${hex2(Number(b))}${alpha < 1 ? hex2(alpha * 255) : ''}`;
  });
}

export interface NativeShadow {
  readonly outer?: string;
  readonly inner?: string;
}

const shadowCache = new Map<string, NativeShadow>();

export function nativeShadow(css: string | null | undefined): NativeShadow {
  if (!css) return {};
  const cached = shadowCache.get(css);
  if (cached) return cached;
  const outer: string[] = [];
  const inner: string[] = [];
  for (const part of splitTopLevel(nativeColor(css))) {
    if (part === 'none') continue;
    if (/\binset\b/.test(part)) inner.push(part.replace(/\binset\b/, '').trim() + ' inset');
    else outer.push(part);
  }
  const result = { outer: outer.join(', ') || undefined, inner: inner.join(', ') || undefined };
  shadowCache.set(css, result);
  return result;
}

export interface CssBorder {
  readonly width: number;
  readonly color: string;
}

export function cssBorder(value: string | undefined): CssBorder | undefined {
  if (!value || value === '0' || value === 'none') return undefined;
  const words = splitTopLevel(nativeColor(value), ' ');
  const width = words.map(cssPixels).find((n) => n !== undefined);
  const color = words.find((w) => w.startsWith('#'));
  return width && color ? { width, color } : undefined;
}

export function useThemeTokens(): (name: string) => string | undefined {
  countThemedRender();
  const shape = useThemeShape();
  const section = use(ThemeSection);
  const scoped = shape.sections && section ? shape.sections[section] : undefined;
  return (name) => scoped?.[name] ?? shape.components[name] ?? shape.surfaces[name];
}

export function emPixels(value: string | undefined, size: number): number | undefined {
  if (!value) return undefined;
  const em = /^(-?\d*\.?\d+)em$/.exec(value.trim());
  return em ? Number(em[1]) * size : cssPixels(value);
}
