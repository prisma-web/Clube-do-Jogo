import oriForest from '../../../assets/themes/luminous-grove/forest-mobile.webp';
import cosmicHearth from '../../../assets/themes/cosmic-campfire/hearth-mobile-v1.webp';
import cosmicObservatory from '../../../assets/themes/cosmic-campfire/observatory-mobile.webp';
import timberHearth from '../../../assets/themes/cosmic-campfire/timber-hearth-v1.webp';
import brittleHollow from '../../../assets/themes/cosmic-campfire/brittle-hollow-v1.webp';
import darkBramble from '../../../assets/themes/cosmic-campfire/dark-bramble-v1.webp';
import giantsDeep from '../../../assets/themes/cosmic-campfire/giants-deep-v1.webp';
import hourglassTwins from '../../../assets/themes/cosmic-campfire/hourglass-twins-v1.webp';
import quantumMoon from '../../../assets/themes/cosmic-campfire/quantum-moon-v1.webp';
import retroTechGrid from '../../../assets/themes/retro-tech/retro-tech-grid.png';

import ambienceHearth from '../../../assets/audio/ambience-hearth.m4a';
import ambienceSpaceflight from '../../../assets/audio/ambience-spaceflight.m4a';
import signalEnable from '../../../assets/audio/signal-enable.wav';
import signalPress from '../../../assets/audio/signal-press.wav';
import signalSelect from '../../../assets/audio/signal-select.wav';
import signalOpen from '../../../assets/audio/signal-open.wav';
import signalClose from '../../../assets/audio/signal-close.wav';
import signalNavigate from '../../../assets/audio/signal-navigate.wav';

export const themeImages = {
  oriForest,
  cosmicHearth,
  cosmicObservatory,
  timberHearth,
  brittleHollow,
  darkBramble,
  giantsDeep,
  hourglassTwins,
  quantumMoon,
  retroTechGrid,
} as const;

export const themeAudio = {
  ambienceHearth,
  ambienceSpaceflight,
  signalEnable,
  signalPress,
  signalSelect,
  signalOpen,
  signalClose,
  signalNavigate,
} as const;

export type ThemeSignal = 'enable' | 'press' | 'select' | 'open' | 'close' | 'navigate';

export const signalSources: Record<ThemeSignal, number> = {
  enable: themeAudio.signalEnable,
  press: themeAudio.signalPress,
  select: themeAudio.signalSelect,
  open: themeAudio.signalOpen,
  close: themeAudio.signalClose,
  navigate: themeAudio.signalNavigate,
};
