import { useEffect } from 'react';
import { retrospectiveCopy, retrospectiveHref } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { ClubScope } from '@/boot/club-scope';
import { go } from '@/lib/nav';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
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
  const { ready, isDemo, clubs } = useApp();
  if (isDemo) return <RetrospectivePage year={year} />;
  if (ready && !clubs.some((item) => item.slug === slug)) {
    return (
      <Screen title={retrospectiveCopy.title(year)} back="/inicio">
        <EmptyState icon="users-round" title={retrospectiveCopy.clubNotFoundTitle} message={retrospectiveCopy.clubNotFoundMessage} action={<Button variant="tinted" size="sm" title={retrospectiveCopy.myClubs} onPress={() => go('/clubes')} />} />
      </Screen>
    );
  }
  return (
    <ClubScope slug={slug}>
      <ScopedRetrospective year={year} />
    </ClubScope>
  );
}

function ScopedRetrospective({ year }: { year: number }) {
  const { ready, club, error } = useApp();
  if (error && ready) {
    return (
      <Screen title={retrospectiveCopy.title(year)} back="/inicio">
        <EmptyState icon="cloud-off" title={error} />
      </Screen>
    );
  }
  return ready && club ? <RetrospectivePage year={year} /> : <Opening year={year} />;
}
