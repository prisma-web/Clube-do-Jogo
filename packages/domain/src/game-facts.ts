// Display labels for the catalog's genres and platforms. The catalog keeps Wikidata labels as they
// come ("jogo eletrônico de ação-aventura", "neo-noir video game", "Xbox Series X e Series S"); the
// game page shows them short, in Portuguese and without repeats.

function key(value: string) {
  return value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[’`]/g, "'")
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** Genres after the "jogo eletrônico de" / "video game" wrapping is gone, keyed without accents. */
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
};

/** "jogo eletrônico de ação" → "ação"; "neo-noir video game" → "neo-noir". */
function genreCore(genre: string) {
  return genre
    .trim()
    .replace(/^(?:jogos? eletr[oô]nicos?|videojogos?|jogos?)\s+(?:(?:de|do|da|dos|das)\s+)?/i, '')
    .replace(/\s+(?:video\s?game|game)$/i, '')
    .trim();
}

/** One catalog genre as shown on the game page ("jogo eletrônico de plataforma" → "Plataforma"). */
export function genreLabel(genre: string): string {
  const core = genreCore(genre) || genre.trim();
  const named = GENRE_NAMES[key(core)];
  if (named) return named;
  return core.charAt(0).toUpperCase() + core.slice(1);
}

/** The genres for display, in catalog order, without empty or repeated labels. */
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

/** Short platform names people use ("PS5", "Switch", "Xbox Series X|S"), keyed without accents. */
const PLATFORM_NAMES: Record<string, string> = {
  'microsoft windows': 'Windows',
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

/** One catalog platform as shown on the game page ("PlayStation 5" → "PS5"). */
export function platformLabel(platform: string): string {
  const name = platform.trim();
  return PLATFORM_NAMES[key(name)] || name;
}
