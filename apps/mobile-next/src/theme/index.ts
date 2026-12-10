import { useLayoutEffect } from 'react';
import * as SystemUI from 'expo-system-ui';
import { Uniwind, useCSSVariable, useUniwind } from 'uniwind';
import { DEFAULT_THEME, resolveTheme, themes, THEME_STORAGE_KEY, type ThemeId } from '@clube-do-jogo/domain/themes';
import { getPref, setPref, usePref } from '@/lib/prefs';

export type { ThemeId };
export const THEMES = themes;
export const REM = 17;

const stored = resolveTheme(getPref<string | null>(THEME_STORAGE_KEY, null)) ?? DEFAULT_THEME;
Uniwind.setTheme(stored);

export function useThemePref(): [ThemeId, (id: ThemeId) => void] {
  const [raw, set] = usePref<string | null>(THEME_STORAGE_KEY, null);
  return [resolveTheme(raw) ?? DEFAULT_THEME, set];
}

export const setThemePref = (id: ThemeId) => setPref(THEME_STORAGE_KEY, id);

let painted: ThemeId | null = null;
const overrides = new Set<{ id: ThemeId }>();
const overrideListeners = new Set<() => void>();

export function useThemeSync() {
  const [theme] = useThemePref();
  useLayoutEffect(() => {
    painted = theme;
    if (!overrides.size) Uniwind.setTheme(theme);
  }, [theme]);
  const bg = useColor('bg');
  useLayoutEffect(() => void SystemUI.setBackgroundColorAsync(bg), [bg]);
}

export function usePaintTheme(id: ThemeId | null | undefined) {
  useLayoutEffect(() => {
    if (!id) return;
    const entry = { id };
    overrides.add(entry);
    Uniwind.setTheme(id);
    for (const f of overrideListeners) f();
    return () => {
      overrides.delete(entry);
      const last = [...overrides].at(-1);
      Uniwind.setTheme(last?.id ?? painted ?? stored);
    };
  }, [id]);
}

export function useThemeId(): ThemeId {
  return (resolveTheme(useUniwind().theme) ?? DEFAULT_THEME) as ThemeId;
}

export function useDark(): boolean {
  const id = useThemeId();
  return themes.find((t) => t.id === id)?.scheme !== 'light';
}

export function useColor(token: string): string {
  return useCSSVariable(`--color-${token}`) as string;
}

export function useColors<const T extends readonly string[]>(tokens: T): { [K in keyof T]: string } {
  return useCSSVariable(tokens.map((t) => `--color-${t}`)) as { [K in keyof T]: string };
}

export function useTint(tint: string | null | undefined, fallback = 'accent'): string {
  const value = tint || fallback;
  const literal = /^(#|rgb|transparent)/.test(value);
  const color = useColor(literal ? fallback : value);
  return literal ? value : color;
}

export function useRadius(name: 'control' | 'card' | 'sheet' | 'button' | 'field'): number {
  const raw = useCSSVariable(`--radius-${name}`);
  return typeof raw === 'number' ? raw : parseFloat(String(raw ?? 0)) || 0;
}

export function useGradient(name: string): string | undefined {
  const raw = useCSSVariable(`--${name}`);
  if (typeof raw !== 'string' || !raw || raw === 'none') return undefined;
  return /^[a-z-]+-gradient\(/.test(raw) ? raw : `linear-gradient(${raw})`;
}

export function hexMix(a: string, b: string, t: number): string {
  const parse = (h: string) => {
    const s = h.replace('#', '');
    return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
  };
  if (!/^#[0-9a-f]{6}/i.test(a) || !/^#[0-9a-f]{6}/i.test(b)) return a;
  const [x, y] = [parse(a), parse(b)];
  return `#${x.map((v, i) => Math.round(v * t + y[i] * (1 - t)).toString(16).padStart(2, '0')).join('')}`;
}

export function useRatingStarColor(): string {
  const dark = useDark();
  const [yellow, orange, label] = useColors(['sys-yellow', 'sys-orange', 'label'] as const);
  return dark ? yellow : hexMix(orange, label, 0.78);
}

export function useHeartColor(): string {
  const [pink, label] = useColors(['sys-pink', 'label'] as const);
  return hexMix(pink, label, 0.7);
}
