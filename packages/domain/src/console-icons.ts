import { platformId } from './catalog-taxonomy';
import { CONSOLE_ICON_PATHS } from './console-icon-paths';

export type ConsoleIconId = keyof typeof CONSOLE_ICON_PATHS;

export interface ConsoleIconPath {
  readonly d: string;
  readonly evenOdd?: boolean;
}

export interface ConsoleIcon {
  readonly id: ConsoleIconId;
  readonly viewBox: string;
  readonly paths: readonly ConsoleIconPath[];
}

export const CONSOLE_ICON_FALLBACK: ConsoleIconId = 'generic';

export const CONSOLE_ICON_BY_PLATFORM: Readonly<Record<number, ConsoleIconId>> = {
  6: 'pc',
  3: 'linux',
  14: 'macos',
  39: 'ios',
  34: 'android',
  7: 'playstation',
  8: 'playstation-2',
  9: 'playstation-3',
  48: 'playstation-4',
  167: 'playstation-5',
  1_000_008: 'playstation-portable',
  1_000_009: 'playstation-vita',
  1_000_010: 'xbox',
  12: 'xbox',
  49: 'xbox-one',
  169: 'xbox-series',
  1_000_002: 'nes',
  19: 'super-nintendo',
  4: 'nintendo-64',
  21: 'gamecube',
  5: 'wii',
  41: 'wii-u',
  130: 'nintendo-switch',
  1_000_001: 'nintendo-switch-2',
  1_000_003: 'game-boy',
  1_000_004: 'game-boy',
  1_000_005: 'game-boy-advance',
  20: 'nintendo-3ds',
  37: 'nintendo-3ds',
  1_000_014: 'nintendo-3ds',
  1_000_006: 'sega',
  1_000_007: 'sega',
  1_000_011: 'sega',
  1_000_012: 'sega',
  1_000_013: 'sega',
};

export function consoleIconId(platform: { igdb_platform_id?: number | null; name?: string | null }): ConsoleIconId {
  const byId = platform.igdb_platform_id == null ? undefined : CONSOLE_ICON_BY_PLATFORM[platform.igdb_platform_id];
  if (byId) return byId;
  const named = platform.name ? platformId(platform.name) : undefined;
  return (named !== undefined && CONSOLE_ICON_BY_PLATFORM[named]) || CONSOLE_ICON_FALLBACK;
}

export function consoleIcon(platform: { igdb_platform_id?: number | null; name?: string | null }): ConsoleIcon {
  const id = consoleIconId(platform);
  return { id, ...CONSOLE_ICON_PATHS[id] };
}
