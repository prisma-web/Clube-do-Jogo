// Numeric aliases preserve existing personal platform selections. No provider is consulted.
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
    aliases: ["Super Nintendo Entertainment System", "Super Nintendo", "SNES"],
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
];
export function platformId(name: string) {
  return platformCatalog.find((p) =>
    p.aliases.some((a) => a.toLowerCase() === name.toLowerCase()),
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
