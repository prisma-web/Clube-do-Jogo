import { useEffect } from 'react';
import { View } from 'react-native';
import { clubTabHref, quickVotingHref } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { useClubCycle } from '@/areas/club/use-club-cycle';
import { go } from '@/lib/nav';
import { QuickVotingDeck } from './QuickVotingDeck';

export function QuickVotingScreen({ slug }: { slug: string }) {
  const { club, ready } = useApp();
  const { loaded, historical } = useClubCycle();
  const otherClub = ready && club?.slug !== slug;
  const closedMonth = !otherClub && loaded && historical;
  useEffect(() => {
    if (otherClub) go(quickVotingHref(slug), { replace: true });
    else if (closedMonth) go(clubTabHref(slug, 'votacao'), { replace: true });
  }, [closedMonth, otherClub, slug]);
  if (!ready || !loaded || otherClub || closedMonth) return <View className="flex-1 bg-bg" />;
  return <QuickVotingDeck />;
}
