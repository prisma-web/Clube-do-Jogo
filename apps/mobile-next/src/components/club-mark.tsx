import { useClubPicture } from '@clube-do-jogo/client';
import type { ClubMembership } from '@clube-do-jogo/data';
import { ClubMark as KitClubMark } from '@/ui/club-mark';

export function ClubMark({ club, size = 36 }: { club: Pick<ClubMembership, 'id' | 'name' | 'art' | 'pictureVersion'>; size?: number }) {
  return <KitClubMark club={club} picture={useClubPicture(club)} size={size} />;
}
