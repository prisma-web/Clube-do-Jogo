import { exploreOrder, gamesOrderLabels, listSortLabels, type GamesOrder, type ListSortOrder } from "./labels";
import { genreLabels } from "./game-facts";
import type { Game } from "./types";

export const LOCAL_PLATFORM_ID_BASE = 1_000_000;
export const platformCatalog = [
  {
    id: 6,
    name: "PC",
    abbreviation: "PC",
    aliases: ["PC", "Windows", "Microsoft Windows"],
  },
  {
    id: 48,
    name: "PlayStation 4",
    abbreviation: "PS4",
    aliases: ["PlayStation 4"],
  },
  {
    id: 167,
    name: "PlayStation 5",
    abbreviation: "PS5",
    aliases: ["PlayStation 5"],
  },
  { id: 49, name: "Xbox One", abbreviation: "XOne", aliases: ["Xbox One"] },
  {
    id: 169,
    name: "Xbox Series X|S",
    abbreviation: "XSX",
    aliases: [
      "Xbox Series X/S",
      "Xbox Series X|S",
      "Xbox Series X and Series S",
      "Xbox Series X e Series S",
      "Xbox Series X e S",
      "Xbox Series X and S",
      "Xbox Series X",
      "Xbox Series S",
    ],
  },
  {
    id: 130,
    name: "Nintendo Switch",
    abbreviation: "Switch",
    aliases: ["Nintendo Switch"],
  },
  { id: 3, name: "Linux", abbreviation: "Linux", aliases: ["Linux"] },
  {
    id: 14,
    name: "macOS",
    abbreviation: "Mac",
    aliases: ["macOS", "Mac OS X", "OS X"],
  },
  { id: 39, name: "iOS", abbreviation: "iOS", aliases: ["iOS"] },
  { id: 34, name: "Android", abbreviation: "Android", aliases: ["Android"] },
  {
    id: 9,
    name: "PlayStation 3",
    abbreviation: "PS3",
    aliases: ["PlayStation 3"],
  },
  { id: 12, name: "Xbox 360", abbreviation: "X360", aliases: ["Xbox 360"] },
  { id: 5, name: "Wii", abbreviation: "Wii", aliases: ["Wii"] },
  { id: 41, name: "Wii U", abbreviation: "Wii U", aliases: ["Wii U"] },
  {
    id: 8,
    name: "PlayStation 2",
    abbreviation: "PS2",
    aliases: ["PlayStation 2"],
  },
  {
    id: 7,
    name: "PlayStation",
    abbreviation: "PS1",
    aliases: ["PlayStation", "PlayStation 1"],
  },
  {
    id: 19,
    name: "Super Nintendo",
    abbreviation: "SNES",
    aliases: [
      "Super Nintendo Entertainment System",
      "Super Nintendo",
      "SNES",
      "Super Famicom",
      "Nintendo Super Famicom",
    ],
  },
  { id: 4, name: "Nintendo 64", abbreviation: "N64", aliases: ["Nintendo 64"] },
  {
    id: 21,
    name: "GameCube",
    abbreviation: "GC",
    aliases: ["GameCube", "Nintendo GameCube"],
  },
  { id: 20, name: "Nintendo DS", abbreviation: "DS", aliases: ["Nintendo DS"] },
  {
    id: 37,
    name: "Nintendo 3DS",
    abbreviation: "3DS",
    aliases: ["Nintendo 3DS"],
  },
  {
    id: 1_000_001,
    idNamespace: "catalog",
    name: "Nintendo Switch 2",
    abbreviation: "Switch 2",
    aliases: ["Nintendo Switch 2", "Switch 2", "NS2"],
  },
  {
    id: 1_000_002,
    idNamespace: "catalog",
    name: "Nintendo Entertainment System",
    abbreviation: "NES",
    aliases: [
      "Nintendo Entertainment System",
      "NES",
      "Famicom",
      "Family Computer",
      "Nintendo Famicom",
      "Nintendinho",
    ],
  },
  {
    id: 1_000_003,
    idNamespace: "catalog",
    name: "Game Boy",
    abbreviation: "GB",
    aliases: ["Game Boy", "GameBoy", "Nintendo Game Boy", "GB"],
  },
  {
    id: 1_000_004,
    idNamespace: "catalog",
    name: "Game Boy Color",
    abbreviation: "GBC",
    aliases: [
      "Game Boy Color",
      "GameBoy Color",
      "Nintendo Game Boy Color",
      "GBC",
    ],
  },
  {
    id: 1_000_005,
    idNamespace: "catalog",
    name: "Game Boy Advance",
    abbreviation: "GBA",
    aliases: [
      "Game Boy Advance",
      "GameBoy Advance",
      "Nintendo Game Boy Advance",
      "GBA",
    ],
  },
  {
    id: 1_000_006,
    idNamespace: "catalog",
    name: "Mega Drive",
    abbreviation: "MD",
    aliases: [
      "Mega Drive",
      "Sega Mega Drive",
      "MegaDrive",
      "Sega Genesis",
      "Genesis",
      "Sega Mega Drive/Genesis",
    ],
  },
  {
    id: 1_000_007,
    idNamespace: "catalog",
    name: "Dreamcast",
    abbreviation: "DC",
    aliases: ["Dreamcast", "Sega Dreamcast", "DC"],
  },
  {
    id: 1_000_008,
    idNamespace: "catalog",
    name: "PlayStation Portable",
    abbreviation: "PSP",
    aliases: ["PlayStation Portable", "Sony PlayStation Portable", "PSP"],
  },
  {
    id: 1_000_009,
    idNamespace: "catalog",
    name: "PlayStation Vita",
    abbreviation: "Vita",
    aliases: ["PlayStation Vita", "PS Vita", "PSVita", "Vita"],
  },
  {
    id: 1_000_010,
    idNamespace: "catalog",
    name: "Xbox",
    abbreviation: "Xbox",
    aliases: ["Xbox", "Microsoft Xbox", "Original Xbox", "Xbox original"],
  },
  {
    id: 1_000_011,
    idNamespace: "catalog",
    name: "Sega Saturn",
    abbreviation: "Saturn",
    aliases: ["Sega Saturn", "Saturn"],
  },
  {
    id: 1_000_012,
    idNamespace: "catalog",
    name: "Master System",
    abbreviation: "SMS",
    aliases: [
      "Master System",
      "Sega Master System",
      "Sega Master System/Mark III",
      "Sega Mark III",
      "SMS",
    ],
  },
  {
    id: 1_000_013,
    idNamespace: "catalog",
    name: "Game Gear",
    abbreviation: "GG",
    aliases: ["Game Gear", "Sega Game Gear", "GG"],
  },
  {
    id: 1_000_014,
    idNamespace: "catalog",
    name: "New Nintendo 3DS",
    abbreviation: "New 3DS",
    aliases: ["New Nintendo 3DS", "New 3DS"],
  },
];
export function normalizePlatformName(name: string) {
  return name
    .replace(/[®™]/g, "")
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}
export function platformId(name: string) {
  const normalized = normalizePlatformName(name);
  return platformCatalog.find((p) =>
    [p.name, p.abbreviation, ...p.aliases].some(
      (a) => normalizePlatformName(a) === normalized,
    ),
  )?.id;
}
export function gamePlatformIds(game: {
  platforms?: string[] | null;
  platform_ids?: number[] | null;
}) {
  return [
    ...new Set([
      ...(game.platform_ids || []),
      ...(game.platforms || []).flatMap((name) => {
        const id = platformId(name);
        return id ? [id] : [];
      }),
    ]),
  ];
}
export const genreFilters: Record<number, string[]> = {
  12: ["role-playing", "rpg"],
  31: ["adventure", "aventura"],
  32: ["indie", "independente"],
  8: ["platform", "plataforma"],
  9: ["puzzle", "quebra-cabeça"],
  15: ["strategy", "estratégia"],
  5: ["shooter", "tiro"],
};
export function genrePatterns(value: string) {
  return (
    Object.values(genreFilters).find((names) => names.includes(value)) || [
      value,
    ]
  );
}

export interface FilterOption<T extends string = string> {
  value: T;
  label: string;
}

export const SEARCH_KINDS = ["jogos", "tudo", "listas", "pessoas"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export interface SearchLink {
  readonly kind: SearchKind;
  readonly ordem: string;
}

export function searchLink(params: { readonly em?: string | null; readonly ordem?: string | null }): SearchLink {
  const kind = SEARCH_KINDS.find((value) => value === params.em) ?? "jogos";
  const ordem = params.ordem ?? "";
  if (kind === "jogos") {
    const order = exploreOrder(ordem);
    return { kind, ordem: order === "recent" ? "" : order };
  }
  return { kind, ordem: kind === "listas" && ordem === "size" ? ordem : "" };
}

export type ListOrder = ListSortOrder;

export const SEARCH_GENRES: readonly FilterOption[] = [
  { value: "12", label: "RPG" },
  { value: "31", label: "Aventura" },
  { value: "32", label: "Indie" },
  { value: "8", label: "Plataforma" },
  { value: "9", label: "Puzzle" },
  { value: "15", label: "Estratégia" },
  { value: "5", label: "Tiro" },
];

export const SEARCH_FIRST_YEAR = 1980;

export function searchYearOptions(now: Date = new Date()): readonly FilterOption[] {
  const lastYear = now.getFullYear() + 2;
  return Array.from({ length: lastYear - SEARCH_FIRST_YEAR + 1 }, (_, index) => {
    const year = String(lastYear - index);
    return { value: year, label: year };
  });
}

export const SEARCH_YEARS: readonly FilterOption[] = searchYearOptions();

export const SEARCH_GAME_ORDERS: readonly FilterOption<GamesOrder>[] = (Object.keys(gamesOrderLabels) as GamesOrder[]).map((value) => ({
  value,
  label: gamesOrderLabels[value],
}));

export const SEARCH_LIST_ORDERS: readonly FilterOption<ListOrder>[] = [
  { value: "recent", label: listSortLabels.recent },
  { value: "size", label: listSortLabels.size },
];

const BROAD_GENRES: ReadonlySet<string> = new Set(["31", "32"]);

export function gameGenreFilters(genres: readonly string[] | null | undefined): string[] {
  const names = (genres ?? []).map((genre) => genre.toLocaleLowerCase("en-US"));
  return names.flatMap((name) =>
    SEARCH_GENRES.filter(({ value }) => genreFilters[Number(value)].some((pattern) => name.includes(pattern))).map(({ value }) => value),
  );
}

export function gameGenreFilter(genres: readonly string[] | null | undefined): string {
  const matches = gameGenreFilters(genres);
  return matches.find((value) => !BROAD_GENRES.has(value)) ?? matches[0] ?? "";
}

export function similarGames<T extends Pick<Game, "id" | "genres">>(game: Pick<Game, "id" | "genres">, candidates: readonly T[], limit: number): T[] {
  const wanted = new Set(genreLabels(game.genres));
  const shared = (candidate: T) => genreLabels(candidate.genres).filter((label) => wanted.has(label)).length;
  return candidates
    .filter(({ id }) => id !== game.id)
    .map((candidate, place) => ({ candidate, place, shared: shared(candidate) }))
    .sort((a, b) => b.shared - a.shared || a.place - b.place)
    .slice(0, limit)
    .map(({ candidate }) => candidate);
}

export function knownFilterValue(options: readonly FilterOption[], value: string | null): string {
  return options.some((option) => option.value === value) ? value! : "";
}
