export type RatingScale = 5 | 10;

export function ratingForScale(value: number, scale: RatingScale): number {
  return scale === 5 ? value / 2 : value;
}

export function ratingFromScale(value: number, scale: RatingScale): number {
  return scale === 5 ? value * 2 : value;
}

export function formatScore(value: number): string {
  return value.toFixed(1).replace('.', ',');
}

export const DEFAULT_RATING_SCALE: RatingScale = 5;

export function formatRating(value: number, scale: RatingScale): string {
  return ratingForScale(Math.round(value), scale).toLocaleString('pt-BR');
}

export function formatAverageRating(value: number, scale: RatingScale): string {
  return formatScore(ratingForScale(value, scale));
}

export function spokenRating(value: number, scale: RatingScale): string {
  return `${formatRating(value, scale)} de ${scale}${scale === 5 ? ' estrelas' : ''}`;
}

export type StarsForm = 'long' | 'short';

export function starsRowWidth(slots: number, glyph: number, gap = 1): number {
  return slots > 0 ? slots * glyph + (slots - 1) * gap : 0;
}

export function pickStarsForm(available: number, needed: number): StarsForm {
  return available + 0.5 >= needed ? 'long' : 'short';
}
