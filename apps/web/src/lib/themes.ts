export const themes = [
  {
    id: "original",
    name: "Clube Neon",
    colors: ["#8b5cf6", "#d946ef", "#101014"],
    background: "#08080a",
    availability: "public",
  },
  {
    id: "deluxe",
    name: "Deluxe",
    colors: ["#d3b563", "#5274a6", "#070807"],
    background: "#070807",
    availability: "public",
  },
  {
    id: "retro-tech",
    name: "Retro Tech",
    colors: ["#4b413d", "#6f5148", "#c7c1aa"],
    background: "#c7c1aa",
    availability: "public",
  },
  {
    id: "peaceful-island",
    name: "Ilha Pacífica",
    colors: ["#58b6a6", "#77b96a", "#fff6d8"],
    background: "#e7dcc0",
    availability: "reward",
  },
  {
    id: "luminous-grove",
    name: "Bosque Luminoso",
    colors: ["#ddfbff", "#55ddf4", "#071a35"],
    background: "#030a16",
    availability: "reward",
  },
  {
    id: "cosmic-campfire",
    name: "Fogueira Cósmica",
    colors: ["#f0a35a", "#77c9d4", "#071522"],
    background: "#050d16",
    availability: "reward",
  },
] as const;

export type ThemeId = (typeof themes)[number]["id"];
export const DEFAULT_THEME: ThemeId = "original";
export const THEME_STORAGE_KEY = "clube-do-jogo:theme";
export const legacyThemeAliases: Record<string, ThemeId> = {
  zelda: "deluxe",
  nier: "retro-tech",
  crossing: "peaceful-island",
  ori: "luminous-grove",
};
export function resolveTheme(value: string | null): ThemeId | null {
  return isThemeId(value)
    ? value
    : value
      ? legacyThemeAliases[value] || null
      : null;
}

export function isThemeId(value: string | null): value is ThemeId {
  return themes.some((theme) => theme.id === value);
}

export function getSelectableThemes(unlockedThemeIds: readonly ThemeId[]) {
  const unlocked = new Set(unlockedThemeIds);
  return themes.filter(
    (theme) => theme.availability === "public" || unlocked.has(theme.id),
  );
}
