import * as React from 'react';
import type { ThemeId, ThemeShape } from '@clube-do-jogo/domain';
import { DEFAULT_THEME, themeShapes } from '@clube-do-jogo/domain';
import { useMobilePreferences } from '@/hooks/use-mobile-preferences';
import { themeFinishes, type ThemeFinish } from './finish';
import { lightThemeIds, themePalettes, type ThemeColors } from './palette';
import { useAppActive, useSystemReduceMotion } from './system-state';

export type ThemeSceneId = 'none' | 'crossing' | 'ori' | 'cosmic';

export interface NativeTheme {
  id: ThemeId;
  colors: ThemeColors;
  shape: ThemeShape;
  isLight: boolean;
  scene: ThemeSceneId;
  usesAudio: boolean;
  appActive: boolean;
  systemReduceMotion: boolean;
  reduceMotion: boolean;
  animated: boolean;
  audioActive: boolean;
}

const scenes: Partial<Record<ThemeId, ThemeSceneId>> = {
  'peaceful-island': 'crossing',
  'luminous-grove': 'ori',
  'cosmic-campfire': 'cosmic',
};

function themeLook(id: ThemeId) {
  return {
    id,
    colors: themePalettes[id],
    shape: themeShapes[id],
    isLight: lightThemeIds.includes(id),
    scene: scenes[id] || 'none',
  } satisfies Partial<NativeTheme>;
}

function buildTheme(
  id: ThemeId,
  options: { userReduceMotion: boolean; systemReduceMotion: boolean; audioEnabled: boolean; appActive: boolean },
): NativeTheme {
  const reduceMotion = options.userReduceMotion || options.systemReduceMotion;
  const usesAudio = id === 'cosmic-campfire';
  return {
    ...themeLook(id),
    usesAudio,
    appActive: options.appActive,
    systemReduceMotion: options.systemReduceMotion,
    reduceMotion,
    animated: !reduceMotion && options.appActive,
    audioActive: usesAudio && options.audioEnabled && options.appActive,
  };
}

const fallbackTheme = buildTheme(DEFAULT_THEME, {
  userReduceMotion: false,
  systemReduceMotion: false,
  audioEnabled: false,
  appActive: true,
});

const ThemeContext = React.createContext<NativeTheme>(fallbackTheme);
const ThemeIdContext = React.createContext<ThemeId>(DEFAULT_THEME);

export function ThemeProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const preferences = useMobilePreferences();
  const systemReduceMotion = useSystemReduceMotion();
  const appActive = useAppActive();
  const theme = React.useMemo(
    () => buildTheme(preferences.themeId, {
      userReduceMotion: preferences.reduceMotion,
      systemReduceMotion,
      audioEnabled: preferences.audioEnabled,
      appActive,
    }),
    [appActive, preferences.audioEnabled, preferences.reduceMotion, preferences.themeId, systemReduceMotion],
  );
  return <ThemeContexts theme={theme}>{children}</ThemeContexts>;
}

export function ThemeScope({ themeId, children }: { themeId: ThemeId; children: React.ReactNode }): React.ReactElement {
  const outer = useNativeTheme();
  const theme = React.useMemo(() => ({ ...outer, ...themeLook(themeId) }), [outer, themeId]);
  return <ThemeContexts theme={theme}>{children}</ThemeContexts>;
}

function ThemeContexts({ theme, children }: { theme: NativeTheme; children: React.ReactNode }) {
  return (
    <ThemeIdContext.Provider value={theme.id}>
      <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
    </ThemeIdContext.Provider>
  );
}

export function useNativeTheme(): NativeTheme {
  return React.useContext(ThemeContext);
}

export function useThemeColors(): ThemeColors {
  return themePalettes[useThemeId()];
}

export function useThemeDecor(): ThemeShape['decor'] {
  return themeShapes[useThemeId()].decor;
}

export function useThemeId(): ThemeId {
  return React.useContext(ThemeIdContext);
}

export function useThemeFinish(): ThemeFinish {
  return themeFinishes[useThemeId()];
}
