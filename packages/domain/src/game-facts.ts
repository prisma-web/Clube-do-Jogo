function key(value: string) {
  return value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[’`]/g, "'")
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

const GENRE_NAMES: Record<string, string> = {
  'acao': 'Ação',
  'acao-aventura': 'Ação-aventura',
  'aventura': 'Aventura',
  'rpg eletronico': 'RPG',
  'rpg eletronico de acao': 'RPG de ação',
  'rpg eletronico de estrategia': 'RPG de estratégia',
  'role-playing': 'RPG',
  'turn-based role-playing': 'RPG por turnos',
  'japanese role-playing': 'JRPG',
  'turn-based japanese role-playing': 'JRPG por turnos',
  'post-apocalyptic': 'Pós-apocalíptico',
  'dark fantasy': 'Fantasia sombria',
  'cyberpunk': 'Cyberpunk',
  'neo-noir': 'Neo-noir',
  'political': 'Político',
  'comedy': 'Comédia',
  'mystery': 'Mistério',
  'adult': 'Adulto',
  'time travel': 'Viagem no tempo',
  'cosmic horror': 'Horror cósmico',
  'science fiction horror': 'Terror de ficção científica',
  'magical girl': 'Garota mágica',
  'mecha': 'Mecha',
  'monster-taming': 'Captura de monstros',
  '2d platform': 'Plataforma 2D',
  '3d platform': 'Plataforma 3D',
  'collect-a-thon platformer': 'Plataforma de coleta',
  '3d fighting': 'Luta 3D',
  'arena fighter': 'Luta em arena',
  'boxing': 'Boxe',
  'tennis': 'Tênis',
  'basketball': 'Basquete',
  'beach volleyball': 'Vôlei de praia',
  'roller skating': 'Patinação',
  'hunting': 'Caça',
  'fitness': 'Fitness',
  'photography': 'Fotografia',
  'light-gun shooter': 'Tiro com pistola de luz',
  'extraction shooter': 'Tiro de extração',
  'horde shooter': 'Tiro contra hordas',
  'twitch shooter': 'Tiro frenético',
  'character-action': 'Ação',
  'side-scrolling beat \'em up': "Beat 'em up",
  'massively multiplayer online': 'MMO',
  'flight simulation': 'Simulador de voo',
  'tank simulation': 'Simulador de tanque',
  'factory simulation': 'Simulação de fábrica',
  'farming simulation': 'Simulação de fazenda',
  'simulador de vida na fazenda': 'Simulação de fazenda',
  'personal watercraft racing': 'Corrida de jet ski',
  'mascot racer': 'Corrida de kart',
  'falling block puzzle': 'Quebra-cabeça de blocos',
  'card battle': 'Batalha de cartas',
  'minigame collection': 'Coleção de minijogos',
  'musical': 'Música',
  'festa': 'Party game',
  'esporte': 'Esportes',
  'caixa de areia': 'Sandbox',
  'entretenimento educativo': 'Educativo',
  'com personagem lgbt': 'Personagens LGBT',
  'adventure': 'Aventura',
  'action': 'Ação',
  'action-adventure': 'Ação-aventura',
  'puzzle': 'Quebra-cabeça',
  'platform': 'Plataforma',
  'platformer': 'Plataforma',
  'shooter': 'Tiro',
  'strategy': 'Estratégia',
  'simulator': 'Simulação',
  'simulation': 'Simulação',
  'racing': 'Corrida',
  'sport': 'Esportes',
  'sports': 'Esportes',
  'fighting': 'Luta',
  'music': 'Música',
  'indie': 'Indie',
  'arcade': 'Arcade',
  'card & board game': 'Cartas e tabuleiro',
  'point-and-click': 'Point-and-click',
  'hack and slash/beat \'em up': "Hack and slash",
  'real time strategy (rts)': 'Estratégia em tempo real',
  'turn-based strategy (tbs)': 'Estratégia por turnos',
  'tactical': 'Tático',
  'quiz/trivia': 'Quiz',
  'visual novel': 'Visual novel',
  'roguelike': 'Roguelike',
  'roguelite': 'Roguelite',
  'metroidvania': 'Metroidvania',
  'survival': 'Sobrevivência',
  'horror': 'Terror',
};

function genreCore(genre: string) {
  return genre
    .trim()
    .replace(/^(?:jogos? eletr[oô]nicos?|videojogos?|jogos?)\s+(?:(?:de|do|da|dos|das)\s+)?/i, '')
    .replace(/\s+(?:video\s?game|game)$/i, '')
    .trim();
}

export function genreLabel(genre: string): string {
  const core = genreCore(genre) || genre.trim();
  const named = GENRE_NAMES[key(core)];
  if (named) return named;
  return core.charAt(0).toUpperCase() + core.slice(1);
}

export function genreLabels(genres: readonly string[] | null | undefined): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const genre of genres || []) {
    if (!genre?.trim()) continue;
    const label = genreLabel(genre);
    if (seen.has(key(label))) continue;
    seen.add(key(label));
    labels.push(label);
  }
  return labels;
}

const PLATFORM_NAMES: Record<string, string> = {
  'microsoft windows': 'Windows',
  'pc (microsoft windows)': 'Windows',
  'mac': 'Mac',
  'linux': 'Linux',
  'ios': 'iOS',
  'android': 'Android',
  'xbox one': 'Xbox One',
  'xbox 360': 'Xbox 360',
  'windows': 'Windows',
  'pc': 'PC',
  'playstation': 'PS1',
  'playstation 1': 'PS1',
  'playstation 2': 'PS2',
  'playstation 3': 'PS3',
  'playstation 4': 'PS4',
  'playstation 5': 'PS5',
  'playstation portable': 'PSP',
  'playstation vita': 'PS Vita',
  'xbox series x e series s': 'Xbox Series X|S',
  'xbox series x and series s': 'Xbox Series X|S',
  'xbox series x/s': 'Xbox Series X|S',
  'xbox series x|s': 'Xbox Series X|S',
  'nintendo switch': 'Switch',
  'nintendo switch 2': 'Switch 2',
  'nintendo 3ds': '3DS',
  'new nintendo 3ds': 'New 3DS',
  'nintendo ds': 'DS',
  'nintendo 64': 'N64',
  'nintendo gamecube': 'GameCube',
  'super nintendo entertainment system': 'Super Nintendo',
  'nintendo entertainment system': 'NES',
  'snes edicao classica': 'Super Nintendo Classic',
  'sega genesis': 'Mega Drive',
  'sega mega drive': 'Mega Drive',
  'sega saturn': 'Saturn',
  'sega master system': 'Master System',
  'sega dreamcast': 'Dreamcast',
  'sega cd/mega cd': 'Mega CD',
  'commodore amiga': 'Amiga',
  'ms-dos': 'DOS',
  'macintosh': 'Mac',
  'arcade': 'Arcade',
  'navegador': 'Navegador',
};

export function platformLabel(platform: string): string {
  const name = platform.trim();
  return PLATFORM_NAMES[key(name)] || name;
}

export interface GameCardFacts {
  readonly genres: string[];
  readonly platforms: string[];
  readonly morePlatforms: number;
  readonly year: number | null;
  readonly hours: number | null;
}

export function gameCardFacts(
  game: { genres?: readonly string[] | null; platforms?: readonly string[] | null; release_year?: number | null; duration_hours?: number | null },
  { genres = 2, platforms = 3 }: { genres?: number; platforms?: number } = {},
): GameCardFacts {
  const platformNames = Array.from(new Set((game.platforms || []).filter(name => name?.trim()).map(platformLabel)));
  return {
    genres: genreLabels(game.genres).slice(0, genres),
    platforms: platformNames.slice(0, platforms),
    morePlatforms: Math.max(0, platformNames.length - platforms),
    year: game.release_year ?? null,
    hours: game.duration_hours ?? null,
  };
}
