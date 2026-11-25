export type ThemeAvailability = "public" | "reward";
export type ThemeScheme = "dark" | "light";

interface ThemeDefinitionShape {
  readonly id: string;
  readonly name: string;
  readonly colors: readonly [string, string, string];
  /** Cor de fundo agrupado do tema (`--bg`): boot sem flash e `theme-color` da barra do sistema. */
  readonly background: string;
  readonly scheme: ThemeScheme;
  readonly availability: ThemeAvailability;
}

export const themes = [
  { id: "original", name: "Clube Neon", colors: ["#18e0ff", "#f5f5f7", "#16161c"], background: "#0a0a0e", scheme: "dark", availability: "public" },
  { id: "deluxe", name: "Deluxe", colors: ["#d3b563", "#5274a6", "#070807"], background: "#070807", scheme: "dark", availability: "public" },
  { id: "retro-tech", name: "Retro Tech", colors: ["#4b413d", "#6f5148", "#c7c1aa"], background: "#c7c1aa", scheme: "light", availability: "public" },
  { id: "peaceful-island", name: "Ilha Pacífica", colors: ["#1f8a7c", "#f3c74f", "#fffbee"], background: "#cfe8c2", scheme: "light", availability: "reward" },
  { id: "luminous-grove", name: "Bosque Luminoso", colors: ["#ddfbff", "#55ddf4", "#071a35"], background: "#030a16", scheme: "dark", availability: "reward" },
  { id: "cosmic-campfire", name: "Fogueira Cósmica", colors: ["#f0a35a", "#77c9d4", "#071522"], background: "#010205", scheme: "dark", availability: "reward" },
] as const satisfies readonly ThemeDefinitionShape[];

export type ThemeDefinition = (typeof themes)[number];
export type ThemeId = ThemeDefinition["id"];

export const DEFAULT_THEME: ThemeId = "original";
export const THEME_STORAGE_KEY = "clube-do-jogo:theme";

/** Theme ids used before the brand-neutral rename; still found in old storage and rows. */
export const legacyThemeAliases: Readonly<Record<string, ThemeId>> = {
  zelda: "deluxe",
  nier: "retro-tech",
  crossing: "peaceful-island",
  ori: "luminous-grove",
};

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && themes.some((theme) => theme.id === value);
}

export function resolveTheme(value: string | null | undefined): ThemeId | null {
  if (isThemeId(value)) return value;
  return value ? (legacyThemeAliases[value] ?? null) : null;
}

export function getSelectableThemes(unlockedThemeIds: readonly string[]): readonly ThemeDefinition[] {
  const unlocked = new Set(unlockedThemeIds.map((id) => resolveTheme(id) ?? id));
  return themes.filter((theme) => theme.availability === "public" || unlocked.has(theme.id));
}
