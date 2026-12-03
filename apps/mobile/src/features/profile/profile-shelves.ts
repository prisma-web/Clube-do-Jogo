export const PROFILE_SHELVES = { biblioteca: 'Biblioteca', finalizados: 'Finalizados' } as const;

export type ProfileShelf = keyof typeof PROFILE_SHELVES;

export function parseProfileShelf(value: unknown): ProfileShelf {
  return value === 'finalizados' ? 'finalizados' : 'biblioteca';
}
