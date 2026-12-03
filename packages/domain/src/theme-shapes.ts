import type { ThemeId } from './themes';

export type ThemeFont = 'sans' | 'mono';

export interface ThemeControlText {
  readonly fontSize?: number;
  readonly letterSpacingEm: number;
}

export interface ThemeTitleText {
  readonly fontSize: number;
  readonly letterSpacingEm: number;
}

export interface ThemeCorners {
  readonly from: number;
  readonly radius: number;
}

export interface ThemeDecorShadows {
  readonly card: string;
  readonly control: string;
  readonly chip: string;
  readonly cover: string;
  readonly hero: string;
  readonly dialog: string;
}

export interface ThemeDecorRim {
  readonly width: number;
  readonly color: string;
}

export interface ThemeDecorSpine {
  readonly panel: number;
  readonly dialog: number;
}

export interface ThemeDecorOutline {
  readonly width: number;
  readonly style: 'solid' | 'dashed';
}

export interface ThemeDecor {
  readonly square: boolean;
  readonly rim: ThemeDecorRim | null;
  readonly outline: ThemeDecorOutline;
  readonly ink: string;
  readonly onInk: string;
  readonly panel: string;
  readonly panelDeep: string;
  readonly ownedPanel: string;
  readonly line: string;
  readonly spine: ThemeDecorSpine | null;
  readonly medals: readonly [string, string, string];
  readonly medalEdge: string;
  readonly shadows: ThemeDecorShadows;
}

export interface ThemeShape {
  readonly font: ThemeFont;
  readonly corners: ThemeCorners | null;
  readonly button: ThemeControlText | null;
  readonly tab: ThemeControlText | null;
  readonly title: ThemeTitleText | null;
  readonly decor: ThemeDecor | null;
}

const standardShape: ThemeShape = { font: 'sans', corners: null, button: null, tab: null, title: null, decor: null };

function inkShadow(offset: number, alpha: number): string {
  return `${offset}px ${offset}px 0 rgba(75, 65, 61, ${alpha / 100})`;
}

function stepShadow(offset: number, alpha: number): string {
  return `0px ${offset}px 0px rgba(142, 112, 66, ${alpha / 100})`;
}

export const themeShapes: Record<ThemeId, ThemeShape> = {
  original: standardShape,
  deluxe: standardShape,
  'retro-tech': {
    font: 'mono',
    corners: { from: 12, radius: 2 },
    button: { letterSpacingEm: 0.045 },
    tab: { fontSize: 10, letterSpacingEm: 0.012 },
    title: { fontSize: 24, letterSpacingEm: -0.025 },
    decor: {
      square: true,
      rim: null,
      outline: { width: 1, style: 'solid' },
      ink: '#4b413d',
      onInk: '#e3deca',
      panel: '#d8d2bc',
      panelDeep: '#c9c3ad',
      ownedPanel: '#bfc1aa',
      line: 'rgba(75, 65, 61, 0.42)',
      spine: { panel: 4, dialog: 5 },
      medals: ['#4b413d', '#665c55', '#805746'],
      medalEdge: '#c7c1aa',
      shadows: {
        card: inkShadow(5, 16),
        control: inkShadow(3, 18),
        chip: inkShadow(4, 17),
        cover: inkShadow(6, 25),
        hero: inkShadow(7, 22),
        dialog: inkShadow(8, 22),
      },
    },
  },
  'peaceful-island': {
    font: 'sans',
    corners: { from: 20, radius: 28 },
    button: null,
    tab: null,
    title: null,
    decor: {
      square: false,
      rim: { width: 3, color: '#ffffff' },
      outline: { width: 2, style: 'dashed' },
      ink: '#f7d154',
      onInk: '#4a3726',
      panel: '#fff8e7',
      panelDeep: '#f5e9c8',
      ownedPanel: '#e6f2d2',
      line: '#9c7650',
      spine: null,
      medals: ['#e3b341', '#d5dde2', '#e0a46c'],
      medalEdge: '#ffffff',
      shadows: {
        card: stepShadow(4, 22),
        control: stepShadow(3, 26),
        chip: stepShadow(2, 22),
        cover: stepShadow(3, 24),
        hero: stepShadow(5, 22),
        dialog: stepShadow(6, 20),
      },
    },
  },
  'luminous-grove': standardShape,
  'cosmic-campfire': standardShape,
};
