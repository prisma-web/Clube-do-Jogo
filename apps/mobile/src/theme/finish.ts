import type { ViewStyle } from 'react-native';
import type { ThemeId } from '@clube-do-jogo/domain';

export interface MedalFace {
  color: string;
  ink: string;
  image?: string;
}

export interface ThemeMedals {
  frame: ViewStyle;
  places: readonly [MedalFace, MedalFace, MedalFace];
  rest: MedalFace;
}

export interface ThemeFinish {
  card: ViewStyle | null;
  primary: ViewStyle | null;
  secondaryButton?: ViewStyle;
  choiceHalo: boolean;
  medals: ThemeMedals;
}

function metal(light: string, middle: string, dark: string, ink: string): MedalFace {
  return { color: middle, ink, image: `linear-gradient(145deg, ${light}, ${middle} 50%, ${dark})` };
}

function light(core: string, glow: string, edge: string, ink: string): MedalFace {
  return { color: glow, ink, image: `radial-gradient(circle at 34% 26%, ${core}, ${glow} 38%, ${edge})` };
}

function planet(sun: string, day: string, dusk: string, night: string, ink: string): MedalFace {
  return { color: dusk, ink, image: `radial-gradient(circle at 27% 20%, ${sun}, ${day} 14%, ${dusk} 34%, ${night})` };
}

export const themeFinishes: Record<ThemeId, ThemeFinish> = {
  original: {
    card: null,
    primary: {
      experimental_backgroundImage: 'linear-gradient(180deg, #ffffff, #f5f5f7 45%, #dcdce2)',
      boxShadow: 'inset 0px 1px 0px rgba(255, 255, 255, 0.55), 0px 0px 14px rgba(255, 255, 255, 0.22)',
    },
    choiceHalo: false,
    medals: {
      frame: { borderRadius: '50%', boxShadow: 'inset 0px 1px 0px rgba(255, 255, 255, 0.5)' },
      places: [
        metal('#fff0b3', '#f5b82e', '#c97f0a', '#2a1600'),
        metal('#ffffff', '#bcc4d4', '#858fa3', '#12151d'),
        metal('#ffc79a', '#d9793a', '#a34f1c', '#210b00'),
      ],
      rest: { color: '#27272a', ink: '#d4d4d8' },
    },
  },
  deluxe: {
    card: { experimental_backgroundImage: 'linear-gradient(180deg, rgba(255, 241, 190, 0.022), rgba(255, 241, 190, 0))' },
    primary: {
      experimental_backgroundImage: 'linear-gradient(115deg, rgba(255, 252, 230, 0) 34%, rgba(255, 252, 230, 0.42) 45%, rgba(255, 252, 230, 0) 56%), linear-gradient(180deg, #f3dc94, #d9b254 42%, #bb8a31)',
      boxShadow: 'inset 0px 1px 0px rgba(255, 248, 214, 0.72), inset 0px 0px 0px 1px #8f661f, 0px 3px 8px rgba(0, 0, 0, 0.5)',
    },
    choiceHalo: false,
    medals: {
      frame: {
        borderTopLeftRadius: '34%',
        borderTopRightRadius: '34%',
        borderBottomLeftRadius: '46%',
        borderBottomRightRadius: '46%',
        boxShadow: 'inset 1px 1px 1px rgba(255, 250, 218, 0.55), 0px 3px 8px rgba(0, 0, 0, 0.5)',
      },
      places: [
        metal('#f8e7ab', '#cfa147', '#8a611d', '#1f1404'),
        metal('#f4f3ec', '#acada5', '#74756f', '#181915'),
        metal('#e9b07a', '#b0733f', '#6b3f1e', '#1a0b02'),
      ],
      rest: { color: '#171811', ink: '#d7bb6f' },
    },
  },
  'retro-tech': {
    card: null,
    primary: null,
    choiceHalo: false,
    medals: {
      frame: { borderWidth: 2, borderColor: '#c7c1aa', boxShadow: '3px 3px 0px rgba(75, 65, 61, 0.26)' },
      places: [
        { color: '#4b413d', ink: '#f4efdc' },
        { color: '#665c55', ink: '#f4efdc' },
        { color: '#805746', ink: '#f4efdc' },
      ],
      rest: { color: '#d8d2bc', ink: '#4b413d' },
    },
  },
  'peaceful-island': {
    card: null,
    primary: null,
    secondaryButton: { borderWidth: 0, backgroundColor: '#a5dcda', boxShadow: '0px 3px 0px #72b8b5' },
    choiceHalo: false,
    medals: {
      frame: {
        borderTopLeftRadius: '52%',
        borderTopRightRadius: '46%',
        borderBottomLeftRadius: '46%',
        borderBottomRightRadius: '52%',
        borderWidth: 3,
        borderColor: '#fffdf5',
        boxShadow: '0px 3px 0px rgba(142, 112, 66, 0.26)',
      },
      places: [
        metal('#ffe781', '#efb83b', '#efb83b', '#553806'),
        metal('#f5f4ec', '#b3c2bb', '#b3c2bb', '#35463e'),
        metal('#f3bd88', '#cf8650', '#cf8650', '#3d1c06'),
      ],
      rest: { color: '#f5e9c8', ink: '#4a3726' },
    },
  },
  'luminous-grove': {
    card: {
      experimental_backgroundImage: 'linear-gradient(180deg, rgba(40, 130, 165, 0.28), rgba(40, 130, 165, 0) 46%)',
      boxShadow: 'inset 0px 1px 0px rgba(190, 244, 255, 0.11)',
    },
    primary: {
      experimental_backgroundImage: 'radial-gradient(ellipse at 50% 36%, #d8f9ff, #7fe3fb 48%, #35b4ea)',
      boxShadow: '0px 0px 18px rgba(56, 182, 240, 0.48)',
    },
    choiceHalo: true,
    medals: {
      frame: {
        borderTopLeftRadius: '54%',
        borderTopRightRadius: '42%',
        borderBottomLeftRadius: '44%',
        borderBottomRightRadius: '56%',
        boxShadow: '0px 0px 14px rgba(85, 221, 244, 0.32)',
      },
      places: [
        light('#ffffff', '#bff7ff', '#4cc4de', '#042035'),
        light('#eef5ff', '#a5c0ee', '#5f7bb5', '#07162e'),
        light('#e6e2ff', '#a397ea', '#5c50a8', '#100c2d'),
      ],
      rest: { color: '#0d3148', ink: '#bff7ff' },
    },
  },
  'cosmic-campfire': {
    card: {
      experimental_backgroundImage: 'linear-gradient(0deg, rgba(255, 138, 54, 0.17), rgba(226, 104, 34, 0.06) 82px, rgba(226, 104, 34, 0) 150px)',
      boxShadow: 'inset 0px -1px 0px rgba(255, 168, 92, 0.34)',
    },
    primary: {
      experimental_backgroundImage: 'linear-gradient(180deg, #f9bd7c, #eb9650 48%, #d4732f)',
      boxShadow: 'inset 0px 1px 0px rgba(255, 231, 197, 0.55), 0px 0px 18px rgba(226, 112, 38, 0.3)',
    },
    choiceHalo: false,
    medals: {
      frame: { borderRadius: '50%', outlineWidth: 1, outlineOffset: 3, outlineColor: 'rgba(190, 220, 222, 0.26)' },
      places: [
        planet('#ffd79a', '#d9762f', '#a04620', '#5e2116', '#fff8e8'),
        planet('#c4f5e2', '#2f9d9d', '#14677a', '#0b3a52', '#f4fffb'),
        planet('#d5e8a0', '#62975b', '#3b6b48', '#22484a', '#fbfff0'),
      ],
      rest: { color: '#222122', ink: '#f5c48d' },
    },
  },
};
