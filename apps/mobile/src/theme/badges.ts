import type { ClubBadgeKind } from '@clube-do-jogo/domain';

export const badgeInk = '#14110a';

export const badgeTones: Readonly<Record<ClubBadgeKind, string>> = {
  finish_streak: '#30d158',
  first_finisher: '#ffd60a',
  comment_of_month: '#4da3ff',
};
