import { useEffect } from 'react';
import { retrospectiveCopy, retrospectiveHref } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { toast } from '@/ui/overlayStore';
import { Screen } from '@/ui/screen';
import { RetrospectivePage } from './RetrospectivePage';

function Opening({ year }: { year: number }) {
  return (
    <Screen title={retrospectiveCopy.title(year)} back="/inicio">
      <Skeleton className="h-24 w-full rounded-card" />
    </Screen>
  );
}

export function RetrospectiveEntry({ year }: { year: number }) {
  const { ready, isDemo, club } = useApp();
  const slug = club?.slug ?? null;
  useEffect(() => {
    if (!ready || isDemo) return;
    go(slug ? retrospectiveHref(slug, year) : '/clubes', { replace: true });
  }, [ready, isDemo, slug, year]);
  if (ready && isDemo) return <RetrospectivePage year={year} />;
  return <Opening year={year} />;
}

export function ClubRetrospective({ slug, year }: { slug: string; year: number }) {
  const { ready, isDemo, club, clubs, selectClub } = useApp();
  const target = clubs.find((item) => item.slug === slug) ?? null;
  const active = club?.slug === slug;
  useEffect(() => {
    if (!ready || isDemo || active || !target) return;
    selectClub(target.id).catch((error: unknown) => toast({ message: error instanceof Error ? error.message : retrospectiveCopy.openClubFailed, tone: 'error' }));
  }, [ready, isDemo, active, target, selectClub]);
  if (isDemo || active) return <RetrospectivePage year={year} />;
  if (ready && !target) {
    return (
      <Screen title={retrospectiveCopy.title(year)} back="/inicio">
        <EmptyState icon="users-round" title={retrospectiveCopy.clubNotFoundTitle} message={retrospectiveCopy.clubNotFoundMessage} action={<Button variant="tinted" size="sm" title={retrospectiveCopy.myClubs} onPress={() => go('/clubes')} />} />
      </Screen>
    );
  }
  return <Opening year={year} />;
}
