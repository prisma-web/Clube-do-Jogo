import type { ClubComment, CommentSpoiler } from './types';

export const SPOILER_HINT_MAX_LENGTH = 80;

export type SpoilerVisibility = 'plain' | 'revealed' | 'hidden';

export interface SpoilerViewer {
  userId: string | null;
  finishedGameIds: ReadonlySet<string>;
}

export function spoilerVisibility(
  comment: Pick<ClubComment, 'spoiler' | 'user_id' | 'game_id'>,
  viewer: SpoilerViewer,
): SpoilerVisibility {
  if (!comment.spoiler) return 'plain';
  if (viewer.userId !== null && comment.user_id === viewer.userId) return 'revealed';
  return viewer.finishedGameIds.has(comment.game_id) ? 'revealed' : 'hidden';
}

export function maskSpoiler(body: string): string {
  return body.replace(/\S/g, char => (char.charCodeAt(0) % 2 ? 'o' : 'n'));
}

export function commentSpoiler(spoiler: boolean, hint: string | null | undefined): CommentSpoiler | null {
  if (!spoiler) return null;
  return { hint: hint?.trim() || null };
}
