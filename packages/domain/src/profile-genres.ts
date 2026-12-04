export const PROFILE_GENRES = [
  { key: 'rpg', label: 'RPG' },
  { key: 'action', label: 'Ação' },
  { key: 'adventure', label: 'Aventura' },
  { key: 'platformer', label: 'Plataforma' },
  { key: 'metroidvania', label: 'Metroidvania' },
  { key: 'soulslike', label: 'Soulslike' },
  { key: 'roguelike', label: 'Roguelike' },
  { key: 'shooter', label: 'Tiro' },
  { key: 'horror', label: 'Terror' },
  { key: 'survival', label: 'Sobrevivência' },
  { key: 'stealth', label: 'Furtividade' },
  { key: 'puzzle', label: 'Quebra-cabeça' },
  { key: 'strategy', label: 'Estratégia' },
  { key: 'tactics', label: 'Tática' },
  { key: 'simulation', label: 'Simulação' },
  { key: 'cozy', label: 'Aconchegante' },
  { key: 'fighting', label: 'Luta' },
  { key: 'racing', label: 'Corrida' },
  { key: 'sports', label: 'Esportes' },
  { key: 'rhythm', label: 'Ritmo' },
  { key: 'visual-novel', label: 'Visual novel' },
  { key: 'open-world', label: 'Mundo aberto' },
  { key: 'indie', label: 'Indie' },
  { key: 'online', label: 'Online' },
] as const;

export type ProfileGenre = (typeof PROFILE_GENRES)[number]['key'];

export const FAVORITE_GENRES_MAX = 8;

export function favoriteGenres(stored: unknown): ProfileGenre[] {
  if (!Array.isArray(stored)) return [];
  return [...new Set(stored)]
    .filter((key): key is ProfileGenre => PROFILE_GENRES.some(genre => genre.key === key))
    .slice(0, FAVORITE_GENRES_MAX);
}

export function profileGenreLabel(key: ProfileGenre): string {
  return PROFILE_GENRES.find(genre => genre.key === key)!.label;
}

export function toggleGenre(current: readonly ProfileGenre[], key: ProfileGenre): ProfileGenre[] {
  if (current.includes(key)) return current.filter(item => item !== key);
  return current.length < FAVORITE_GENRES_MAX ? [...current, key] : [...current];
}
