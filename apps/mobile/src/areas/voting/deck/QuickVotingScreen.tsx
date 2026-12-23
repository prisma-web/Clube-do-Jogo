import { useEffect } from 'react';
import { View } from 'react-native';
import { clubTabHref } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { ClubScope } from '@/boot/club-scope';
import { useClubCycle } from '@/areas/club/use-club-cycle';
import { go } from '@/lib/nav';
import { QuickVotingDeck } from './QuickVotingDeck';

function ScopedQuickVoting({ slug }: { slug: string }) {
  const { club, ready } = useApp();
  const { loaded, failed, historical } = useClubCycle();
  const missing = ready && club?.slug !== slug;
  const closedMonth = !missing && (failed || (loaded && historical));
  useEffect(() => {
    if (missing) go('/clubes', { replace: true });
    else if (closedMonth) go(clubTabHref(slug, 'votacao'), { replace: true });
  }, [closedMonth, missing, slug]);
  if (!ready || !loaded || missing || closedMonth) return <View className="flex-1 bg-bg/80" />;
  return <QuickVotingDeck />;
}

export function QuickVotingScreen({ slug }: { slug: string }) {
  return (
    <ClubScope slug={slug}>
      <ScopedQuickVoting slug={slug} />
    </ClubScope>
  );
}
