import type { ThemeId } from './themes';

export type ThemeFontKey = 'geist' | 'geist-mono' | 'nunito' | 'fredoka' | 'gelasio' | 'domitian';

export interface ThemeFontFamily {
  readonly family: string;
  readonly webVariable: string;
  readonly fallback: string;
  readonly weights: readonly number[];
  readonly files: string;
  readonly licence: 'OFL-1.1';
  readonly source: string;
  readonly replaces?: string;
}

export const themeFontFamilies: Readonly<Record<ThemeFontKey, ThemeFontFamily>> = {
  geist: {
    family: 'Geist',
    webVariable: '--font-geist-sans',
    fallback: '-apple-system, BlinkMacSystemFont, system-ui, sans-serif',
    weights: [400, 500, 600, 700, 800, 900],
    files: 'Geist',
    licence: 'OFL-1.1',
    source: 'https://fonts.google.com/specimen/Geist',
  },
  'geist-mono': {
    family: 'Geist Mono',
    webVariable: '--font-geist-mono',
    fallback: 'ui-monospace, monospace',
    weights: [400, 500, 600, 700, 800, 900],
    files: 'GeistMono',
    licence: 'OFL-1.1',
    source: 'https://fonts.google.com/specimen/Geist+Mono',
  },
  nunito: {
    family: 'Nunito',
    webVariable: '--font-nunito',
    fallback: "ui-rounded, 'Arial Rounded MT Bold', sans-serif",
    weights: [400, 500, 600, 700, 800, 900],
    files: 'Nunito',
    licence: 'OFL-1.1',
    source: 'https://fonts.google.com/specimen/Nunito',
  },
  fredoka: {
    family: 'Fredoka',
    webVariable: '--font-fredoka',
    fallback: 'var(--font-nunito), ui-rounded, sans-serif',
    weights: [500, 600],
    files: 'Fredoka',
    licence: 'OFL-1.1',
    source: 'https://fonts.google.com/specimen/Fredoka',
  },
  gelasio: {
    family: 'Gelasio',
    webVariable: '--font-gelasio',
    fallback: "Georgia, 'Times New Roman', serif",
    weights: [400, 500, 600, 700],
    files: 'Gelasio',
    licence: 'OFL-1.1',
    source: 'https://fonts.google.com/specimen/Gelasio',
    replaces: 'Georgia',
  },
  domitian: {
    family: 'Domitian',
    webVariable: '--font-domitian',
    fallback: "'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif",
    weights: [400, 700],
    files: 'Domitian',
    licence: 'OFL-1.1',
    source: 'https://github.com/dbenjaminmiller/domitian',
    replaces: 'Palatino',
  },
};

export type ThemeSeedColor = 'bg' | 'bg-2' | 'bg-3' | 'bg-raised' | 'label' | 'accent' | 'accent-fg' | 'accent-text';

export type ThemeSystemColor =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'mint'
  | 'teal'
  | 'blue'
  | 'indigo'
  | 'purple'
  | 'pink'
  | 'gray'
  | 'red-solid';

export type ThemeDerivedColor =
  | 'label-2'
  | 'label-3'
  | 'label-4'
  | 'fill'
  | 'fill-2'
  | 'fill-3'
  | 'fill-4'
  | 'separator'
  | 'accent-solid'
  | 'accent-soft'
  | 'sheet'
  | 'bubble-mine'
  | 'button-ink'
  | 'medal-rest'
  | 'medal-rest-ink'
  | 'glass-bg'
  | 'glass-bg-strong'
  | 'glass-edge'
  | 'rating-star';

export type ThemeColorToken =
  | ThemeSeedColor
  | ThemeSystemColor
  | ThemeDerivedColor
  | 'scrim'
  | 'medal-1-ink'
  | 'medal-2-ink'
  | 'medal-3-ink';

export type ThemeRadius = 'r-control' | 'r-card' | 'r-sheet' | 'r-button' | 'r-large';

export type ThemeSurfaceToken =
  | 'surface-card'
  | 'card-shadow'
  | 'theme-shadow'
  | 'theme-ambient'
  | 'button-fill'
  | 'button-shadow'
  | 'button-soft-shadow'
  | 'choice-shadow'
  | 'choice-on-edge'
  | 'medal-1'
  | 'medal-2'
  | 'medal-3'
  | 'medal-radius'
  | 'medal-shadow'
  | 'medal-ring'
  | 'glass-highlight'
  | 'glass-shadow'
  | 'glass-shadow-lg'
  | 'glass-blur';

export type ThemeComponentToken =
  | 'heading-font'
  | 'heading-weight'
  | 'heading-tracking'
  | 'subheading-font'
  | 'subheading-weight'
  | 'title-shadow'
  | 'caps-font'
  | 'list-title-color'
  | 'list-title-font'
  | 'list-title-size'
  | 'list-title-weight'
  | 'list-title-variant'
  | 'list-title-tracking'
  | 'list-title-case'
  | 'panel-border'
  | 'panel-edge'
  | 'panel-radius'
  | 'panel-fill'
  | 'panel-paper'
  | 'panel-shadow'
  | 'card-fill'
  | 'main-card-border'
  | 'main-card-shadow'
  | 'logo-border'
  | 'logo-radius'
  | 'logo-fill'
  | 'logo-ink'
  | 'logo-shadow'
  | 'topbar-fill'
  | 'topbar-blur'
  | 'topbar-shadow'
  | 'topbar-scallop'
  | 'tabbar-border'
  | 'tabbar-fill'
  | 'tabbar-shadow'
  | 'tabbar-radius'
  | 'tabbar-fade'
  | 'tabbar-label-font'
  | 'tabbar-label-size'
  | 'tabbar-label-weight'
  | 'sidebar-border'
  | 'sidebar-fill'
  | 'brand-tracking'
  | 'tab-indicator'
  | 'tab-indicator-radius'
  | 'tab-active-ink'
  | 'nav-indicator'
  | 'nav-active-ink'
  | 'control-case'
  | 'control-tracking'
  | 'tab-label-size'
  | 'tab-label-case'
  | 'tab-label-tracking'
  | 'focus-style'
  | 'focus-color'
  | 'button-focus-color'
  | 'button-soft-fill'
  | 'button-soft-stripe'
  | 'button-soft-stripe-light'
  | 'button-soft-step'
  | 'button-soft-ink'
  | 'button-tinted-stripe'
  | 'button-tinted-stripe-light'
  | 'button-tinted-step'
  | 'button-destructive-stripe'
  | 'button-destructive-stripe-light'
  | 'button-destructive-step'
  | 'button-destructive-ink'
  | 'button-fill-step'
  | 'button-press-depth'
  | 'rating-star-fill'
  | 'rating-star-stroke'
  | 'badge-medal-radius'
  | 'badge-medal-edge'
  | 'badge-medal-shadow'
  | 'badge-cover-radius'
  | 'badge-cover-filter'
  | 'sheet-fill'
  | 'sheet-fill-2'
  | 'sheet-fill-3'
  | 'sheet-fill-4';

export type ThemeFontRole = 'body' | 'display';

export interface ThemePattern {
  readonly image: string | null;
  readonly size: string;
  readonly opacity: number;
}

export interface ThemeSection {
  readonly section: string;
  readonly deep: string;
}

export type ThemeScene = 'luminous-grove' | 'cosmic-campfire';

export interface ThemeTokenSet {
  readonly fonts?: Partial<Record<ThemeFontRole, ThemeFontKey>>;
  readonly displayTracking?: string;
  readonly colors?: Partial<Record<ThemeColorToken, string | number>>;
  readonly radii?: Partial<Record<ThemeRadius, string>>;
  readonly surfaces?: Partial<Record<ThemeSurfaceToken, string>>;
  readonly components?: Partial<Record<ThemeComponentToken, string>>;
  readonly palette?: Readonly<Record<string, string>>;
  readonly pattern?: ThemePattern;
  readonly sections?: Readonly<Record<string, ThemeSection>>;
  readonly scene?: ThemeScene;
}

export const themeTokenDefaults = {
  fonts: { body: 'geist' },
  displayTracking: '-0.022em',
  colors: {
    bg: '#0a0a0e',
    'bg-2': '#1c1c24',
    'bg-3': '#272731',
    'bg-raised': '#222229',
    label: '#f5f5f7',
    accent: '#f5f5f7',
    'accent-fg': '#0a0a0e',
    'accent-text': 'light-dark(#1c1c1e, #f5f5f7)',
    red: 'light-dark(#ff3b30, #ff453a)',
    orange: 'light-dark(#ff9500, #ff9f0a)',
    yellow: 'light-dark(#ffcc00, #ffd60a)',
    green: 'light-dark(#34c759, #30d158)',
    mint: 'light-dark(#00c7be, #63e6e2)',
    teal: 'light-dark(#30b0c7, #40c8e0)',
    blue: 'light-dark(#007aff, #0a84ff)',
    indigo: 'light-dark(#5856d6, #5e5ce6)',
    purple: 'light-dark(#af52de, #bf5af2)',
    pink: 'light-dark(#ff2d55, #ff375f)',
    gray: '#8e8e93',
    'red-solid': 'light-dark(#d70015, #d92d20)',
    scrim: 'light-dark(rgb(0 0 0 / 0.24), rgb(0 0 0 / 0.55))',
    'medal-1-ink': '#2a1600',
    'medal-2-ink': '#12151d',
    'medal-3-ink': '#210b00',
  },
  radii: {
    'r-control': '12px',
    'r-card': '18px',
    'r-sheet': '28px',
    'r-button': '999px',
  },
  surfaces: {
    'button-fill': 'linear-gradient(180deg, #ffffff, #f5f5f7 45%, #dcdce2) #f5f5f7',
    'button-shadow': 'inset 0 1px 0 rgb(255 255 255 / 55%), 0 0 14px rgb(255 255 255 / 22%)',
    'button-soft-shadow': 'inset 0 1px 0 rgb(255 255 255 / 9%)',
    'choice-shadow': 'none',
    'choice-on-edge': '0px',
    'medal-1': 'linear-gradient(145deg, #fff0b3, #f5b82e 55%, #c97f0a)',
    'medal-2': 'linear-gradient(145deg, #ffffff, #bcc4d4 55%, #858fa3)',
    'medal-3': 'linear-gradient(145deg, #ffc79a, #d9793a 55%, #a34f1c)',
    'medal-radius': '999px',
    'medal-shadow': 'inset 0 0 0 1px rgb(255 255 255 / 38%), 0 4px 12px rgb(0 0 0 / 38%)',
    'medal-ring': 'none',
    'glass-highlight':
      'inset 0 0.5px 0 light-dark(rgb(255 255 255 / 0.85), rgb(255 255 255 / 0.1)), inset 0 0 0 0.5px light-dark(rgb(255 255 255 / 0.3), rgb(255 255 255 / 0.035))',
    'glass-shadow': '0 8px 32px light-dark(rgb(0 0 0 / 0.08), rgb(0 0 0 / 0.4)), 0 1px 3px light-dark(rgb(0 0 0 / 0.06), rgb(0 0 0 / 0.3))',
    'glass-shadow-lg':
      '0 24px 64px light-dark(rgb(0 0 0 / 0.16), rgb(0 0 0 / 0.55)), 0 4px 12px light-dark(rgb(0 0 0 / 0.08), rgb(0 0 0 / 0.35))',
    'glass-blur': 'blur(28px) saturate(190%)',
    'card-shadow': 'light-dark(0 0.5px 0 rgb(0 0 0 / 0.04), none), light-dark(0 1px 2px rgb(0 0 0 / 0.04), none)',
    'theme-shadow': 'none',
    'theme-ambient': 'none',
  },
  components: {
    'list-title-color': 'var(--label-2)',
    'tab-indicator': 'var(--fill-3)',
    'nav-indicator': 'var(--accent-soft)',
  },
  pattern: { image: null, size: 'auto', opacity: 0 },
} as const satisfies ThemeTokenSet;

export const themeTokens: Readonly<Record<ThemeId, ThemeTokenSet>> = {
  original: {
    pattern: { image: 'original-grid', size: '56px 56px', opacity: 0.16 },
  },
  deluxe: {
    fonts: { display: 'gelasio' },
    displayTracking: '0.005em',
    colors: {
      bg: '#070807',
      'bg-2': '#181911',
      'bg-3': '#24251b',
      'bg-raised': '#1e1f16',
      label: '#efe6cf',
      separator: 'rgb(211 181 99 / 16%)',
      accent: '#c9a24a',
      'accent-fg': '#171006',
      'accent-text': '#ead58e',
      'button-ink': '#1f1404',
      'medal-1-ink': '#1f1404',
      'medal-2-ink': '#181915',
      'medal-3-ink': '#1a0b02',
      'medal-rest': '#171811',
      'medal-rest-ink': '#d7bb6f',
      'rating-star': '#d8ba69',
    },
    radii: { 'r-control': '8px', 'r-card': '14px', 'r-sheet': '18px', 'r-button': '8px', 'r-large': '14px' },
    surfaces: {
      'card-shadow': '0 0 0 1px rgb(211 181 99 / 15%)',
      'surface-card': 'linear-gradient(180deg, rgb(211 181 99 / 6%), transparent) 0 0 / 100% 72px no-repeat, var(--bg-2)',
      'button-fill':
        'linear-gradient(106deg, transparent 34%, rgb(255 252 230 / 36%) 45%, transparent 56%), linear-gradient(180deg, #f3dc94, #d9b254 42%, #bb8a31) #d9b254',
      'button-soft-shadow': 'inset 0 0 0 1px rgb(216 186 105 / 30%), inset 0 1px 0 rgb(255 248 214 / 14%)',
      'button-shadow': 'inset 0 0 0 1px #8f661f, inset 0 2px 0 rgb(255 248 214 / 72%), inset 0 -2px 0 rgb(104 69 14 / 45%)',
      'choice-shadow': 'inset 0 0 0 1px rgb(211 181 99 / 16%)',
      'choice-on-edge': '1px',
      'medal-1': 'linear-gradient(145deg, #f8e7ab, #cfa147 55%, #8a611d)',
      'medal-2': 'linear-gradient(145deg, #f4f3ec, #acada5 58%, #74756f)',
      'medal-3': 'linear-gradient(145deg, #ecb683, #b87b46 58%, #6b3f1e)',
      'medal-radius': '32% 32% 50% 50% / 28% 28% 60% 60%',
      'medal-shadow': 'inset 1px 1px 1px rgb(255 250 218 / 62%), inset -2px -3px 5px rgb(70 44 10 / 42%)',
      'theme-shadow': '0 18px 46px rgb(0 0 0 / 42%)',
      'theme-ambient': 'linear-gradient(180deg, rgb(197 160 64 / 6%), transparent 22%)',
    },
    components: {
      'heading-font': 'gelasio',
      'heading-tracking': '.01em',
      'panel-edge': 'rgb(211 181 99 / 18%)',
      'panel-fill': 'var(--surface-card)',
      'panel-shadow': '0 18px 44px rgb(0 0 0 / 38%)',
      'logo-border': '1px solid rgb(224 195 113 / 55%)',
      'logo-fill': '#0d0f0d',
      'logo-ink': '#d8ba69',
      'logo-shadow': 'none',
      'tab-indicator': 'rgb(201 162 74 / 20%)',
      'topbar-shadow': 'inset 0 -1px 0 rgb(211 181 99 / 22%)',
      'list-title-color': '#d8ba69',
      'list-title-font': 'gelasio',
      'list-title-variant': 'small-caps',
      'list-title-tracking': '.14em',
      'list-title-case': 'lowercase',
    },
    pattern: { image: 'deluxe-lattice', size: '120px 120px', opacity: 0.5 },
  },
  'retro-tech': {
    fonts: { body: 'geist-mono' },
    displayTracking: '-0.01em',
    colors: {
      bg: '#c7c1aa',
      'bg-2': '#e2dcc8',
      'bg-3': '#d5cfb9',
      'bg-raised': '#ece7d6',
      label: '#332d2a',
      accent: '#4b413d',
      'accent-fg': '#f4efdc',
      'accent-text': '#38302d',
      'label-2': 88,
      'label-3': 84,
      'label-4': 62,
      pink: '#c2183a',
      separator: 'rgb(75 65 61 / 28%)',
      'bubble-mine': 34,
      'button-ink': '#f4efdc',
      'medal-1-ink': '#f4efdc',
      'medal-2-ink': '#f4efdc',
      'medal-3-ink': '#f4efdc',
      'medal-rest': 'transparent',
      'medal-rest-ink': '#4b413d',
    },
    radii: { 'r-control': '2px', 'r-card': '2px', 'r-sheet': '4px', 'r-button': '2px', 'r-large': '2px' },
    surfaces: {
      'card-shadow': '4px 4px 0 rgb(75 65 61 / 18%)',
      'button-fill': '#4b413d',
      'button-soft-shadow': '3px 3px 0 rgb(75 65 61 / 14%)',
      'button-shadow': '3px 3px 0 rgb(75 65 61 / 26%)',
      'choice-shadow': 'inset 0 0 0 1px rgb(75 65 61 / 34%)',
      'choice-on-edge': '2px',
      'medal-1': '#4b413d',
      'medal-2': '#665c55',
      'medal-3': '#805746',
      'medal-radius': '0',
      'medal-shadow': 'inset 0 0 0 2px rgb(244 239 220 / 34%), 3px 3px 0 rgb(75 65 61 / 22%)',
      'theme-shadow': '5px 5px 0 rgb(75 65 61 / 16%)',
      'theme-ambient': 'linear-gradient(180deg, rgb(244 239 216 / 38%), transparent 38%)',
    },
    components: {
      'control-case': 'uppercase',
      'control-tracking': '.045em',
      'tab-label-size': '12px',
      'tab-label-case': 'uppercase',
      'tab-label-tracking': '.012em',
      'panel-border': '0',
      'panel-radius': '0',
      'panel-fill': 'var(--bg-2)',
      'panel-shadow': '5px 5px 0 rgb(75 65 61 / 16%)',
      'logo-border': '0',
      'logo-radius': '0',
      'logo-fill': '#4b413d',
      'logo-ink': '#d8d2bc',
      'logo-shadow': '3px 3px 0 rgb(75 65 61 / 20%)',
      'badge-medal-radius': '0',
      'badge-medal-edge': '#4b413d',
      'badge-medal-shadow': '2px 2px 0 rgb(75 65 61 / 25%)',
      'badge-cover-radius': '0',
      'badge-cover-filter': 'sepia(.25)',
      'tab-indicator': 'var(--accent)',
      'nav-indicator': 'var(--accent)',
      'tab-active-ink': 'var(--accent-fg)',
      'nav-active-ink': 'var(--accent-fg)',
      'focus-style': 'dashed',
      'brand-tracking': '-.06em',
      'button-soft-fill': '#d9d2bb',
    },
    pattern: { image: 'retro-tech-grid', size: '180px 150px', opacity: 0.5 },
  },
  'peaceful-island': {
    fonts: { body: 'nunito', display: 'fredoka' },
    displayTracking: '0',
    colors: {
      bg: '#dff1e2',
      sheet: '#f8ecd2',
      'bg-2': '#fff8e7',
      'bg-3': '#f5e9c8',
      'bg-raised': '#fffbf0',
      label: '#4a3726',
      'label-2': '#5f4b37',
      'label-3': '#614c3a',
      'label-4': 'rgb(74 55 38 / 60%)',
      accent: '#17766c',
      'accent-solid': '#17766c',
      'accent-fg': '#ffffff',
      'accent-text': '#0c574e',
      'accent-soft': '#c6e4d4',
      fill: '#e8d8c0',
      'fill-2': '#eee0c9',
      'fill-3': '#f2e7d3',
      'fill-4': '#f6ecdb',
      separator: 'rgb(138 90 52 / 18%)',
      green: '#2f7d32',
      orange: '#d9791a',
      yellow: '#f7d154',
      pink: '#e0628f',
      'bubble-mine': '#cdeaa9',
      'glass-bg': 'var(--bg-raised)',
      'glass-bg-strong': 'var(--bg-raised)',
      'glass-edge': 'var(--island-rim)',
      scrim: 'rgb(74 55 38 / 38%)',
      'button-ink': 'var(--island-ink)',
      'medal-1-ink': '#553806',
      'medal-2-ink': '#35463e',
      'medal-3-ink': '#3d1c06',
      'medal-rest': 'var(--island-paper)',
      'medal-rest-ink': 'var(--island-ink)',
      'rating-star': 'var(--island-bell)',
    },
    radii: { 'r-control': '16px', 'r-card': '28px', 'r-sheet': '32px', 'r-large': '28px' },
    palette: {
      'island-paper': '#fff8e7',
      'island-rim': '#fffdf7',
      'island-ink': '#4a3726',
      'island-nook': '#f7d154',
      'island-nook-step': '#d4a72c',
      'island-bell': '#f2c230',
      'island-bell-edge': '#a8740f',
      'island-step': '0 4px 0 rgb(142 112 66 / 18%)',
    },
    surfaces: {
      'theme-shadow': 'var(--island-step)',
      'theme-ambient': 'none',
      'card-shadow': 'var(--island-step)',
      'glass-blur': 'none',
      'glass-highlight': 'inset 0 0 0 0 transparent',
      'glass-shadow': '0 4px 0 rgb(142 112 66 / 18%), 0 14px 24px -14px rgb(46 92 70 / 30%)',
      'glass-shadow-lg': '0 5px 0 rgb(142 112 66 / 18%), 0 22px 40px -18px rgb(46 92 70 / 34%)',
      'button-fill': 'repeating-linear-gradient(135deg, #f7d154 0 10px, #f9d965 10px 20px) #f7d154',
      'button-shadow': '0 3px 0 var(--island-nook-step)',
      'button-soft-shadow': '0 3px 0 var(--button-soft-step)',
      'choice-shadow': '0 2px 0 rgb(142 112 66 / 16%)',
      'medal-1': 'linear-gradient(145deg, #ffe781, #efb83b)',
      'medal-2': 'linear-gradient(145deg, #f5f4ec, #b3c2bb)',
      'medal-3': 'linear-gradient(145deg, #f3bd88, #cf8650)',
      'medal-radius': '45% 55% 48% 52%',
      'medal-shadow': 'inset 0 0 0 3px #fff9e8, 0 4px 0 rgb(105 92 55 / 22%)',
    },
    components: {
      'heading-font': 'fredoka',
      'heading-weight': '600',
      'subheading-font': 'fredoka',
      'subheading-weight': '600',
      'card-fill': 'var(--island-paper)',
      'panel-border': '3px solid var(--island-rim)',
      'panel-paper': 'var(--island-paper)',
      'panel-shadow': 'var(--island-step)',
      'main-card-border': '3px solid var(--island-rim)',
      'main-card-shadow': 'var(--island-step)',
      'list-title-color': 'var(--section-deep)',
      'list-title-font': 'fredoka',
      'list-title-size': '1rem',
      'list-title-weight': '600',
      'list-title-tracking': '0',
      'list-title-case': 'none',
      'button-soft-stripe': '#fdf3dc',
      'button-soft-stripe-light': '#fffaf0',
      'button-soft-step': '#d8c7a3',
      'button-soft-ink': 'var(--island-ink)',
      'button-tinted-stripe': '#a5dcda',
      'button-tinted-stripe-light': '#b4e4e2',
      'button-tinted-step': '#72b8b5',
      'button-destructive-stripe': '#f6c0b1',
      'button-destructive-stripe-light': '#f9cdc1',
      'button-destructive-step': '#d6907f',
      'button-destructive-ink': '#7a1f1a',
      'button-fill-step': 'var(--island-nook-step)',
      'button-press-depth': '2px',
      'rating-star-fill': 'var(--island-bell)',
      'rating-star-stroke': 'var(--island-bell-edge)',
      'logo-radius': '46% 54% 50% 50% / 56% 44% 56% 44%',
      'logo-fill': 'var(--island-nook)',
      'logo-ink': 'var(--island-ink)',
      'logo-shadow': '0 3px 0 var(--island-nook-step)',
      'topbar-fill': 'var(--island-paper)',
      'topbar-blur': 'none',
      'topbar-shadow': 'none',
      'topbar-scallop': 'rgb(142 112 66 / 16%)',
      'tabbar-border': '3px solid var(--island-rim)',
      'tabbar-fill': 'var(--island-paper)',
      'sidebar-border': '3px solid var(--island-rim)',
      'sidebar-fill': 'var(--island-paper)',
      'tabbar-radius': '26px',
      'tabbar-label-font': 'fredoka',
      'tabbar-label-size': '11px',
      'tabbar-label-weight': '600',
      'tab-indicator-radius': '19px',
      'tab-indicator': 'var(--section)',
      'tab-active-ink': 'var(--island-ink)',
      'nav-indicator': 'color-mix(in srgb, var(--section) 55%, transparent)',
      'tabbar-fade': 'none',
      'button-focus-color': 'var(--island-ink)',
      'focus-style': 'dashed',
      'sheet-fill': '#e0cca3',
      'sheet-fill-2': '#e6d4ae',
      'sheet-fill-3': '#ecdcb9',
      'sheet-fill-4': '#f1e3c4',
    },
    sections: {
      clube: { section: '#8ed6d3', deep: '#0f5e55' },
      buscar: { section: '#a9d97a', deep: '#2c5f1f' },
      biblioteca: { section: '#f7b96a', deep: '#7a3d08' },
      inicio: { section: '#f7d154', deep: '#654703' },
    },
    pattern: { image: 'peaceful-island-waves', size: '200px 64px', opacity: 0.3 },
  },
  'luminous-grove': {
    fonts: { display: 'domitian' },
    displayTracking: '0',
    colors: {
      bg: '#030a16',
      'bg-2': '#061e33',
      'bg-3': '#0d2b43',
      'bg-raised': '#09263d',
      label: '#e8fbff',
      accent: '#40c9e3',
      'accent-fg': '#03111e',
      'accent-text': '#b7f3fb',
      'label-2': 76,
      'label-3': 62,
      fill: 21,
      'fill-2': 16,
      'fill-3': 12,
      'fill-4': 8,
      separator: 17,
      'button-ink': '#03192c',
      'medal-1-ink': '#042035',
      'medal-2-ink': '#07162e',
      'medal-3-ink': '#100c2d',
      'medal-rest': 'rgb(13 49 72 / 80%)',
      'medal-rest-ink': '#bff7ff',
      'glass-bg': 'var(--bg-raised)',
      'glass-bg-strong': 'var(--bg-raised)',
      'rating-star': 'var(--spirit)',
    },
    radii: { 'r-control': '14px', 'r-card': '22px', 'r-sheet': '28px' },
    palette: {
      spirit: '#8fe9ff',
      'spirit-core': '#e6fbff',
    },
    surfaces: {
      'surface-card': 'linear-gradient(180deg, rgb(40 124 160 / 27%), transparent) 0 0 / 100% 72px no-repeat, rgb(7 33 55 / 84%)',
      'button-fill': 'radial-gradient(ellipse 72% 130% at 50% 36%, #c2f2ff, #62d0f7 46%, #2b9fe2) #62d0f7',
      'button-soft-shadow': 'inset 0 1px 1px rgb(190 244 255 / 24%), 0 0 0 1px rgb(120 225 250 / 12%)',
      'button-shadow': 'inset 0 1px 1px rgb(255 255 255 / 80%), 0 0 0 1px rgb(120 225 250 / 35%), 0 0 18px rgb(56 182 240 / 48%)',
      'choice-shadow': 'inset 0 0 0 1px rgb(137 224 240 / 12%)',
      'choice-on-edge': '1px',
      'medal-1': 'radial-gradient(circle at 34% 26%, #ffffff, #bff7ff 30%, #4cc4de 68%, #1a6f90)',
      'medal-2': 'radial-gradient(circle at 34% 26%, #eef5ff, #a5c0ee 46%, #5f7bb5)',
      'medal-3': 'radial-gradient(circle at 34% 26%, #e6e2ff, #a397ea 46%, #5c50a8)',
      'medal-radius': '52% 48% 55% 45% / 43% 57% 46% 54%',
      'medal-shadow': 'inset 0 1px rgb(255 255 255 / 60%), 0 0 16px rgb(85 221 244 / 34%)',
      'theme-shadow': 'var(--card-shadow)',
      'card-shadow': 'inset 0 1px rgb(190 244 255 / 11%), 0 0 0 1px rgb(110 208 236 / 15%)',
      'theme-ambient': 'none',
      'glass-blur': 'none',
    },
    components: {
      'logo-radius': '48% 52% 46% 54% / 55% 44% 56% 45%',
      'logo-fill': 'var(--spirit)',
      'logo-ink': '#04243a',
      'logo-shadow': 'none',
      'heading-font': 'domitian',
      'heading-weight': '700',
      'heading-tracking': '.005em',
      'panel-edge': 'rgb(151 230 245 / 13%)',
      'panel-fill': 'var(--surface-card)',
      'panel-shadow': 'var(--theme-shadow)',
      'list-title-color': '#9fe6f2',
      'topbar-fill': 'var(--bg)',
      'topbar-blur': 'none',
      'topbar-shadow': 'inset 0 -1px 0 rgb(151 230 245 / 10%)',
      'tab-indicator': 'radial-gradient(closest-side, rgb(143 233 255 / 30%), rgb(64 190 240 / 12%) 55%, transparent)',
      'tab-active-ink': 'var(--spirit-core)',
      'nav-indicator': 'rgb(64 190 240 / 16%)',
    },
    pattern: { image: null, size: 'cover', opacity: 1 },
    scene: 'luminous-grove',
  },
  'cosmic-campfire': {
    fonts: { display: 'nunito' },
    displayTracking: '-0.01em',
    colors: {
      bg: '#010205',
      'bg-2': '#161517',
      'bg-3': '#1f2023',
      'bg-raised': '#191a1d',
      label: '#f3ead9',
      'label-3': 60,
      accent: '#efa15a',
      'accent-fg': '#1c1007',
      'accent-text': '#f5c48d',
      separator: 'rgb(224 187 138 / 13%)',
      'button-ink': '#231105',
      'medal-1-ink': '#fff8e8',
      'medal-2-ink': '#f4fffb',
      'medal-3-ink': '#fbfff0',
      'medal-rest': 'rgb(34 33 34 / 86%)',
      'medal-rest-ink': '#f5c48d',
      'glass-bg': 'var(--bg-raised)',
      'glass-bg-strong': 'var(--bg-raised)',
    },
    radii: { 'r-control': '10px', 'r-card': '16px', 'r-sheet': '24px' },
    surfaces: {
      'card-shadow': 'inset 0 -1px rgb(255 168 92 / 34%), 0 0 0 1px rgb(224 187 138 / 9%)',
      'surface-card':
        'linear-gradient(0deg, rgb(255 138 54 / 17%), rgb(226 104 34 / 5%) 55%, transparent) 0 100% / 100% 72px no-repeat, rgb(25 24 27 / 86%)',
      'button-fill': 'linear-gradient(180deg, #f9bd7c, #eb9650 48%, #d4732f) #eb9650',
      'button-soft-shadow': 'inset 0 1px rgb(255 231 197 / 16%), inset 0 -8px 12px -8px rgb(226 112 38 / 26%)',
      'button-shadow': 'inset 0 1px rgb(255 238 210 / 60%), inset 0 -8px 12px -8px rgb(255 214 120 / 55%), 0 4px 18px rgb(226 112 38 / 30%)',
      'choice-shadow': 'inset 0 0 0 1px rgb(228 188 136 / 12%)',
      'choice-on-edge': '1px',
      'medal-1': 'radial-gradient(circle at 22% 14%, #ffd79a, #cf6a28 11%, #94401c 27%, #5e2116 66%, #1d0a0a)',
      'medal-2': 'radial-gradient(circle at 22% 14%, #c4f5e2, #2b9090 11%, #0f5a6c 27%, #0b3a52 66%, #061a2b)',
      'medal-3': 'radial-gradient(circle at 22% 14%, #d5e8a0, #56884e 11%, #30593c 27%, #22484a 66%, #0d2230)',
      'medal-radius': '999px',
      'medal-shadow': 'inset -5px -6px 10px rgb(0 0 0 / 42%)',
      'medal-ring': '1px solid rgb(190 220 222 / 26%)',
      'theme-shadow': 'var(--card-shadow)',
      'glass-blur': 'none',
      'theme-ambient': 'none',
    },
    components: {
      'logo-radius': '50% 48% 46% 52%',
      'logo-fill': 'var(--accent)',
      'logo-ink': 'var(--accent-fg)',
      'logo-shadow': 'none',
      'heading-font': 'nunito',
      'heading-tracking': '-.025em',
      'title-shadow': '0 2px 18px rgb(0 0 0 / 55%)',
      'caps-font': 'geist-mono',
      'panel-edge': 'rgb(228 188 136 / 17%)',
      'panel-fill': 'var(--surface-card)',
      'panel-shadow': 'var(--theme-shadow)',
      'topbar-fill': 'var(--bg)',
      'topbar-blur': 'none',
      'list-title-color': '#a9dbe0',
      'list-title-font': 'geist-mono',
      'tabbar-border': '1px solid rgb(214 160 96 / 22%)',
      'tabbar-fill': '#1c130c',
      'tabbar-shadow': '0 10px 28px rgb(0 0 0 / 55%)',
      'tab-indicator': 'rgb(239 161 90 / 20%)',
      'tab-active-ink': '#ffd6a0',
      'nav-indicator': 'rgb(239 161 90 / 16%)',
      'focus-style': 'dashed',
      'focus-color': '#76c8d1',
    },
    scene: 'cosmic-campfire',
  },
};
