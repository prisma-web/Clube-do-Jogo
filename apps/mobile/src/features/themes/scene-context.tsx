import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useNativeTheme } from '@/theme';
import { useThemeAudioEngine, type ThemeAudioState } from './audio';
import { useCosmicAmbiencePreference } from './cosmic-ambience-preference';

export interface ThemeSceneState {
  audio: ThemeAudioState;
}

const fallback: ThemeSceneState = {
  audio: { active: false, ready: false, error: null, retry: () => undefined, playSignal: () => undefined, queueSignal: () => undefined },
};

const SceneContext = createContext<ThemeSceneState>(fallback);

export function ThemeSceneProvider({ children }: { children: ReactNode }) {
  const theme = useNativeTheme();
  const ambience = useCosmicAmbiencePreference();
  const signalsActive = theme.audioActive;
  const ambienceActive = theme.usesAudio && theme.appActive && ambience.enabled;
  const audio = useThemeAudioEngine({
    active: signalsActive || ambienceActive,
    ambienceEnabled: ambienceActive,
    ambienceVolume: ambience.volume,
    signalsEnabled: signalsActive,
  });

  const value = useMemo<ThemeSceneState>(() => ({ audio }), [audio]);
  return <SceneContext.Provider value={value}>{children}</SceneContext.Provider>;
}

export function useThemeScene(): ThemeSceneState {
  return useContext(SceneContext);
}

export function useUiSignal(): ThemeAudioState['playSignal'] {
  return useContext(SceneContext).audio.playSignal;
}
