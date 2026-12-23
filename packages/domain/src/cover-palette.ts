import { DEFAULT_THEME, themes, type ThemeId } from './themes';
import { themeTokenDefaults, themeTokens } from './theme-tokens';

export interface CoverPalette {
  accent: string;
  bg: string;
  dark: boolean;
}

export function coverPalette(theme: ThemeId | null | undefined): CoverPalette {
  const id = theme ?? DEFAULT_THEME;
  const colors = { ...themeTokenDefaults.colors, ...themeTokens[id]?.colors } as Record<string, string | number | undefined>;
  const scheme = themes.find((entry) => entry.id === id)?.scheme ?? 'dark';
  return { accent: String(colors.accent), bg: String(colors.bg), dark: scheme !== 'light' };
}
