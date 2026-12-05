import { themes, type ThemeId } from '@clube-do-jogo/domain';

export interface ThemeColors {
  background: string;
  foreground: string;
  surface: string;
  surfaceSoft: string;
  surfaceSofter: string;
  surfaceDeep: string;
  bubble: string;
  selected: string;
  card: string;
  hairline: string;
  hairlineSoft: string;

  violet300: string;
  violet400: string;
  violet500: string;
  violet600: string;
  fuchsia600: string;

  zinc300: string;
  zinc400: string;
  zinc500: string;
  zinc600: string;
  zinc700: string;
  zinc800: string;
  zinc900: string;
  zinc950: string;

  amber200: string;
  amber300: string;
  amber400: string;
  amber950: string;

  emerald300: string;
  emerald400: string;
  emerald500: string;

  sky400: string;

  red300: string;
  red400: string;
  red500: string;
  red600: string;

  pink400: string;

  supportVote: string;
  supportCompleted: string;
  supportBacklog: string;
  supportDanger: string;

  primaryOn: string;
  white: string;
  black: string;
}

const original: ThemeColors = {
  background: '#08080a',
  foreground: '#f4f4f5',
  surface: '#121216',
  surfaceSoft: '#232329',
  surfaceSofter: '#1b1b20',
  surfaceDeep: 'rgba(0,0,0,0.24)',
  bubble: '#282832',
  selected: '#2c2c36',
  card: '#17171b',
  hairline: 'rgba(255,255,255,0.08)',
  hairlineSoft: 'rgba(255,255,255,0.07)',

  violet300: '#7aeeff',
  violet400: '#18e0ff',
  violet500: '#10d0f0',
  violet600: '#0bbcdc',
  fuchsia600: '#0a9fbb',

  zinc300: '#d4d4d8',
  zinc400: '#a1a1aa',
  zinc500: '#8e8e97',
  zinc600: '#71717a',
  zinc700: '#3f3f46',
  zinc800: '#27272a',
  zinc900: '#18181b',
  zinc950: '#09090b',

  amber200: '#fde68a',
  amber300: '#fcd34d',
  amber400: '#fbbf24',
  amber950: '#451a03',

  emerald300: '#6ee7b7',
  emerald400: '#34d399',
  emerald500: '#10b981',

  sky400: '#4d9bff',

  red300: '#fca5a5',
  red400: '#f87171',
  red500: '#ef4444',
  red600: '#dc2626',

  pink400: '#f472b6',

  supportVote: '#18e0ff',
  supportCompleted: '#10b981',
  supportBacklog: '#38bdf8',
  supportDanger: '#ef4444',

  primaryOn: '#0a0a0e',
  white: '#ffffff',
  black: '#000000',
};

const zelda: ThemeColors = {
  background: '#070807',
  foreground: '#efe6cf',
  surface: '#13140e',
  surfaceSoft: '#202118',
  surfaceSofter: '#181911',
  surfaceDeep: '#0f100b',
  bubble: '#2a2b20',
  selected: '#2a2b20',
  card: '#15160f',
  hairline: 'rgba(211,181,99,0.15)',
  hairlineSoft: 'rgba(211,181,99,0.16)',

  violet300: '#ead58e',
  violet400: '#d7bb6f',
  violet500: '#c9a24a',
  violet600: '#bb8a31',
  fuchsia600: '#3d7553',

  zinc300: '#c5b99e',
  zinc400: '#a79f8b',
  zinc500: '#999180',
  zinc600: '#7c7461',
  zinc700: '#3d4037',
  zinc800: '#252d27',
  zinc900: '#152019',
  zinc950: '#0b120d',

  amber200: '#fff1bd',
  amber300: '#ead58e',
  amber400: '#d7bb6f',
  amber950: '#2e220d',

  emerald300: '#91c59c',
  emerald400: '#6eaa7d',
  emerald500: '#4c855f',

  sky400: '#9eaaa7',

  red300: '#d79aa0',
  red400: '#c07079',
  red500: '#a64e56',
  red600: '#8c3f47',

  pink400: '#c98f7a',

  supportVote: '#5274a6',
  supportCompleted: '#4f8a67',
  supportBacklog: '#7c929f',
  supportDanger: '#a64e56',

  primaryOn: '#1f1404',
  white: '#ffffff',
  black: '#000000',
};

const nier: ThemeColors = {
  background: '#c7c1aa',
  foreground: '#332d2a',
  surface: '#d8d2bc',
  surfaceSoft: '#d3cdb6',
  surfaceSofter: '#dcd6c0',
  surfaceDeep: '#bdb6a0',
  bubble: '#efead6',
  selected: '#d8d2bc',
  card: '#d8d2bc',
  hairline: 'rgba(75,65,61,0.28)',
  hairlineSoft: 'rgba(75,65,61,0.16)',

  violet300: '#4f433f',
  violet400: '#4b413d',
  violet500: '#514641',
  violet600: '#403733',
  fuchsia600: '#8a5848',

  zinc300: '#463d39',
  zinc400: '#4a413d',
  zinc500: '#4d4440',
  zinc600: '#675d57',
  zinc700: '#b0ab98',
  zinc800: '#c3bda8',
  zinc900: '#d5cfb8',
  zinc950: '#e3deca',

  amber200: '#5c3d34',
  amber300: '#6a3a2c',
  amber400: '#7e4e3e',
  amber950: '#f4efdc',

  emerald300: '#344b3c',
  emerald400: '#476450',
  emerald500: '#3d5745',

  sky400: '#4c4440',

  red300: '#782d27',
  red400: '#96392f',
  red500: '#a83f35',
  red600: '#8f332c',

  pink400: '#8f4a4a',

  supportVote: '#6f5148',
  supportCompleted: '#4f6956',
  supportBacklog: '#59676a',
  supportDanger: '#8f4037',

  primaryOn: '#f4efdc',
  white: '#ffffff',
  black: '#000000',
};

const crossing: ThemeColors = {
  background: '#bfe8e4',
  foreground: '#4a3726',
  surface: '#fff8e7',
  surfaceSoft: '#fcf3dc',
  surfaceSofter: '#fffbef',
  surfaceDeep: '#f5e9c8',
  bubble: '#e2f4c6',
  selected: '#fff8e7',
  card: '#fff8e7',
  hairline: 'rgba(138,90,52,0.22)',
  hairlineSoft: 'rgba(138,90,52,0.12)',

  violet300: '#125f57',
  violet400: '#17766c',
  violet500: '#17766c',
  violet600: '#136a61',
  fuchsia600: '#2f7d32',

  zinc300: '#5a4430',
  zinc400: '#6b5640',
  zinc500: '#715b45',
  zinc600: '#8a735c',
  zinc700: '#d8c8a4',
  zinc800: '#eadfc2',
  zinc900: '#f5ecd4',
  zinc950: '#fffbef',

  amber200: '#6b4423',
  amber300: '#80532e',
  amber400: '#946508',
  amber950: '#fff8e7',

  emerald300: '#2a7030',
  emerald400: '#2f7d32',
  emerald500: '#4f9a3a',

  sky400: '#1a6580',

  red300: '#a92f35',
  red400: '#b93a3f',
  red500: '#c63f44',
  red600: '#ac2e34',

  pink400: '#b8466e',

  supportVote: '#f29e38',
  supportCompleted: '#9bcf6e',
  supportBacklog: '#8ed6d3',
  supportDanger: '#d26f78',

  primaryOn: '#ffffff',
  white: '#ffffff',
  black: '#000000',
};

const ori: ThemeColors = {
  background: '#030a16',
  foreground: '#e8fbff',
  surface: '#06182a',
  surfaceSoft: 'rgba(15,49,73,0.80)',
  surfaceSofter: 'rgba(6,32,53,0.80)',
  surfaceDeep: 'rgba(1,8,18,0.52)',
  bubble: '#14384e',
  selected: '#14384e',
  card: '#08243a',
  hairline: 'rgba(110,208,236,0.14)',
  hairlineSoft: 'rgba(137,224,240,0.12)',

  violet300: '#b7f3fb',
  violet400: '#40c9e3',
  violet500: '#6cd9f8',
  violet600: '#35b4ea',
  fuchsia600: '#5d74d7',

  zinc300: '#a8ccd3',
  zinc400: '#8db6c0',
  zinc500: '#88b1bc',
  zinc600: '#5f8694',
  zinc700: '#29495a',
  zinc800: '#143246',
  zinc900: '#091f33',
  zinc950: '#041321',

  amber200: '#e9fdff',
  amber300: '#bff7ff',
  amber400: '#79e5f5',
  amber950: '#03111e',

  emerald300: '#91f0cf',
  emerald400: '#68dfbd',
  emerald500: '#34bd97',

  sky400: '#58c9ec',

  red300: '#ff9ba8',
  red400: '#f78896',
  red500: '#f07686',
  red600: '#cc5265',

  pink400: '#a99df8',

  supportVote: '#958bea',
  supportCompleted: '#68dfbd',
  supportBacklog: '#58c9ec',
  supportDanger: '#f07686',

  primaryOn: '#03192c',
  white: '#ffffff',
  black: '#000000',
};

const cosmicCampfire: ThemeColors = {
  background: '#010205',
  foreground: '#f3ead9',
  surface: '#0d0e12',
  surfaceSoft: 'rgba(31,32,35,0.84)',
  surfaceSofter: 'rgba(23,24,29,0.82)',
  surfaceDeep: 'rgba(0,2,5,0.36)',
  bubble: '#26272b',
  selected: '#26272b',
  card: '#14151a',
  hairline: 'rgba(224,187,138,0.12)',
  hairlineSoft: 'rgba(228,188,136,0.12)',

  violet300: '#f5c48d',
  violet400: '#efa15a',
  violet500: '#eb9650',
  violet600: '#d4732f',
  fuchsia600: '#ce7441',

  zinc300: '#c5b8a4',
  zinc400: '#b3a797',
  zinc500: '#a39b8e',
  zinc600: '#7a746c',
  zinc700: '#44494a',
  zinc800: '#2c2b2d',
  zinc900: '#1b1b1f',
  zinc950: '#08131d',

  amber200: '#ffe5bd',
  amber300: '#f5bd79',
  amber400: '#e8964b',
  amber950: '#1c1007',

  emerald300: '#9bd3b6',
  emerald400: '#69b994',
  emerald500: '#448e70',

  sky400: '#74c2d1',

  red300: '#f0a092',
  red400: '#e78c7e',
  red500: '#df776a',
  red600: '#ba514b',

  pink400: '#d99a8a',

  supportVote: '#a9a1d7',
  supportCompleted: '#69b994',
  supportBacklog: '#74c2d1',
  supportDanger: '#df776a',

  primaryOn: '#231105',
  white: '#ffffff',
  black: '#000000',
};

export const themePalettes: Record<ThemeId, ThemeColors> = {
  original,
  deluxe: zelda,
  'retro-tech': nier,
  'peaceful-island': crossing,
  'luminous-grove': ori,
  'cosmic-campfire': cosmicCampfire,
};

export const lightThemeIds: readonly ThemeId[] = themes.filter(theme => theme.scheme === 'light').map(theme => theme.id);

export const colors = original;
