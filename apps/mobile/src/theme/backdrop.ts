export const backdropScrim = [
  { alpha: 'cc', at: '0%' },
  { alpha: 'e6', at: '24%' },
  { alpha: 'e6', at: '100%' },
] as const;

export function backdropScrimImage(background: string): string {
  return `linear-gradient(180deg, ${backdropScrim.map(stop => `${background}${stop.alpha} ${stop.at}`).join(', ')})`;
}
