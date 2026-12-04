import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { createThemeAudioController, type ThemeAudioPlatform } from './audio-controller';
import { signalSources, themeAudio, type ThemeSignal } from './assets';

export interface ThemeAudioState {
  active: boolean;
  ready: boolean;
  error: string | null;
  retry(): void;
  playSignal(signal: ThemeSignal): void;
  queueSignal(signal: ThemeSignal): void;
}

const playbackMode = {
  playsInSilentMode: false,
  interruptionMode: 'mixWithOthers' as const,
  allowsRecording: false,
  shouldPlayInBackground: false,
  shouldRouteThroughEarpiece: false,
};

const platform: ThemeAudioPlatform = {
  configureMode: () => setAudioModeAsync(playbackMode),
  createPlayer: source => createAudioPlayer(source),
};

export function useThemeAudioEngine({
  active,
  ambienceEnabled,
  ambienceVolume,
  signalsEnabled,
}: {
  active: boolean;
  ambienceEnabled: boolean;
  ambienceVolume: number;
  signalsEnabled: boolean;
}): ThemeAudioState {
  const [controller] = useState(() =>
    createThemeAudioController({
      platform,
      ambienceSource: themeAudio.ambienceHearth,
      signalSources,
    }),
  );
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );

  useLayoutEffect(() => {
    controller.setAmbienceEnabled(ambienceEnabled);
    controller.setAmbienceVolume(ambienceVolume);
    controller.setSignalsEnabled(signalsEnabled);
  }, [controller, ambienceEnabled, ambienceVolume, signalsEnabled]);

  useLayoutEffect(() => {
    if (active) {
      controller.activate();
    } else {
      controller.deactivate();
    }
  }, [active, controller]);

  useLayoutEffect(() => {
    return () => {
      controller.dispose();
    };
  }, [controller]);

  return {
    active,
    ready: active && snapshot.ready,
    error: active ? snapshot.error : null,
    retry: controller.retry,
    playSignal: (signal: ThemeSignal) => {
      if (signalsEnabled) controller.playSignal(signal);
    },
    queueSignal: controller.queueSignal,
  };
}
