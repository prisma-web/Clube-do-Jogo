import { DEFAULT_RATING_SCALE, type RatingScale } from '@clube-do-jogo/domain';
import { usePref } from './prefs';

export const RATING_SCALE_KEY = 'preferences:rating-scale-choice';

export function useRatingScale(): [RatingScale, (scale: RatingScale) => void] {
  return usePref<RatingScale>(RATING_SCALE_KEY, DEFAULT_RATING_SCALE);
}
