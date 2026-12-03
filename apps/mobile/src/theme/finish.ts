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
  medals: ThemeMedals;
}

export const themeFinishes: Record<ThemeId, ThemeFinish> = {
  original: {
    card: null,
    primary: null,
    medals: {
      frame: { borderRadius: '50%', boxShadow: 'inset 0px 1px 0px rgba(255, 255, 255, 0.4)' },
      places: [
        { color: '#e8bb45', ink: '#2b2118' },
        { color: '#cfd5da', ink: '#2b2118' },
        { color: '#dc9d66', ink: '#2b2118' },
      ],
      rest: { color: '#27272a', ink: '#d4d4d8' },
    },
  },
  deluxe: {
    card: { experimental_backgroundImage: 'linear-gradient(145deg, rgba(255, 241, 190, 0.035), rgba(255, 241, 190, 0) 45%)' },
    primary: {
      experimental_backgroundImage: 'linear-gradient(180deg, #f3df9d, #d8b65a 46%, #b98c35)',
      boxShadow: 'inset 0px 1px 0px rgba(255, 250, 222, 0.7), inset 0px -1px 0px rgba(82, 53, 12, 0.5)',
    },
    medals: {
      frame: { borderRadius: '34%', borderBottomLeftRadius: '45%', borderBottomRightRadius: '45%', boxShadow: 'inset 1px 1px 1px rgba(255, 250, 218, 0.55), 0px 3px 8px rgba(0, 0, 0, 0.5)' },
      places: [
        { color: '#cfaa52', ink: '#171006', image: 'linear-gradient(145deg, #f1d98e, #cfaa52 55%, #9a7128)' },
        { color: '#c4c4bc', ink: '#171006', image: 'linear-gradient(145deg, #f1f0e9, #c4c4bc 55%, #84857e)' },
        { color: '#b8804a', ink: '#171006', image: 'linear-gradient(145deg, #dba468, #b8804a 55%, #7d4f27)' },
      ],
      rest: { color: '#1f231a', ink: '#d7bb6f' },
    },
  },
  'retro-tech': {
    card: null,
    primary: null,
    medals: {
      frame: { borderRadius: 0, borderWidth: 2, borderColor: '#c7c1aa', boxShadow: '3px 3px 0px rgba(75, 65, 61, 0.18)' },
      places: [
        { color: '#4b413d', ink: '#e3deca' },
        { color: '#665c55', ink: '#e3deca' },
        { color: '#805746', ink: '#e3deca' },
      ],
      rest: { color: '#4b413d', ink: '#e3deca' },
    },
  },
  'peaceful-island': {
    card: null,
    primary: null,
    medals: {
      frame: { borderRadius: '50%', borderWidth: 3, borderColor: '#ffffff', boxShadow: '0px 3px 0px rgba(142, 112, 66, 0.26)' },
      places: [
        { color: '#e3b341', ink: '#4a3726' },
        { color: '#d5dde2', ink: '#4a3726' },
        { color: '#e0a46c', ink: '#4a3726' },
      ],
      rest: { color: '#f7d154', ink: '#4a3726' },
    },
  },
  'luminous-grove': {
    card: null,
    primary: null,
    medals: {
      frame: { borderTopLeftRadius: '52%', borderTopRightRadius: '46%', borderBottomRightRadius: '54%', borderBottomLeftRadius: '46%', boxShadow: '0px 0px 12px rgba(85, 221, 244, 0.28)' },
      places: [
        { color: '#8fe6f5', ink: '#03111e', image: 'radial-gradient(circle at 34% 26%, #ffffff, #bff7ff 28%, #5cc9df 75%)' },
        { color: '#9db6e6', ink: '#03111e', image: 'radial-gradient(circle at 34% 26%, #e7f1ff, #9db6e6 45%, #7690c6)' },
        { color: '#a79bea', ink: '#03111e', image: 'radial-gradient(circle at 34% 26%, #dcd7ff, #a79bea 44%, #8377cc)' },
      ],
      rest: { color: '#143246', ink: '#b7f3fb' },
    },
  },
  'cosmic-campfire': {
    card: null,
    primary: null,
    medals: {
      frame: { borderRadius: '50%', boxShadow: 'inset -3px -4px 6px rgba(0, 0, 0, 0.35)' },
      places: [
        { color: '#e38b47', ink: '#1c1007', image: 'radial-gradient(circle at 31% 27%, #f6c476, #e38b47 55%, #a9512c)' },
        { color: '#4fb9b4', ink: '#04161c', image: 'radial-gradient(circle at 32% 25%, #adf1d9, #4fb9b4 55%, #23808a)' },
        { color: '#86ad67', ink: '#08150d', image: 'radial-gradient(circle at 31% 25%, #cbe29a, #86ad67 55%, #4d7a57)' },
      ],
      rest: { color: '#28333a', ink: '#f5c48d' },
    },
  },
};
