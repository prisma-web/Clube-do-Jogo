import { ScrollView, View } from 'react-native';
import type { DiaryEntry, DiaryPage, ListSummary } from '@clube-do-jogo/data';
import { formatRegistroDay, PROFILE_RECENT, profileLabels, profileSections, profileSubPath, type ProfileSubPage } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { REM, useRadius } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { DelayedSkeleton, EmptyState, Skeleton } from '@/ui/feedback';
import { GameCard } from '@/components/GameCard';
import { toRegistroGame } from '@/components/registro-store';
import { RecentLists } from '@/components/ListCard';
import { Card } from '@/ui/list';
import { bounded } from '@/ui/bounded';
import { LogMarks, ReviewCards } from './parts';

const TILE = 7 * REM;

function Section({ title, href, children }: { title: string; href?: string | false; children: React.ReactNode }) {
  return (
    <View accessibilityLabel={title}>
      {href ? (
        <Press feedback="none" label={title} onPress={() => go(href)} className="min-h-11 flex-row items-center gap-0.5 self-start">
          <Text accessibilityRole="header" display className="text-title3 text-label">
            {title}
          </Text>
          <Icon name="chevron-right" size={20} color="label-3" />
        </Press>
      ) : (
        <View className="min-h-11 justify-center">
          <Text accessibilityRole="header" display className="text-title3 text-label">
            {title}
          </Text>
        </View>
      )}
      <View className="mt-2">{children}</View>
    </View>
  );
}

function GameStrip({ entries }: { entries: readonly DiaryEntry[] }) {
  const { userId, isDemo } = useApp();
  const signedIn = Boolean(userId) || isDemo;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 4, gap: 12 }}>
      {bounded(entries, PROFILE_RECENT.games).map((entry) => (
        <View key={entry.id} style={{ width: TILE }}>
          <GameCard
            game={toRegistroGame(entry.game)}
            signedIn={signedIn}
            showStatus={false}
            meta={null}
            aside={entry.rating ? <LogMarks log={{ ...entry, review: null }} /> : <Text className="tabular text-caption text-label-2">{formatRegistroDay(entry)}</Text>}
          />
        </View>
      ))}
    </ScrollView>
  );
}

function TitleSkeleton() {
  return (
    <View className="mb-2 min-h-11 justify-center">
      <Skeleton className="h-5 w-36" />
    </View>
  );
}

export function ProfileSectionsSkeleton() {
  const card = useRadius('card');
  const radius = Math.max(0, Math.min(12, card - 6));
  return (
    <View className="gap-8">
      <View>
        <TitleSkeleton />
        <View className="flex-row overflow-hidden pb-1" style={{ marginHorizontal: -16, paddingHorizontal: 16, gap: 12 }}>
          {[0, 1, 2, 3].map((index) => (
            <View key={index} style={{ width: TILE }}>
              <Skeleton className="aspect-[264/374] w-full" style={{ borderRadius: radius }} />
              <View className="gap-1 pt-2">
                <Skeleton className="h-3.5 w-4/5" />
                <Skeleton className="h-3.5 w-1/2" />
                <Skeleton className="h-3 w-2/5" />
              </View>
            </View>
          ))}
        </View>
      </View>
      <View>
        <TitleSkeleton />
        <Card>
          {[0, 1].map((index) => (
            <View key={index} className={`px-4 py-3 ${index ? 'border-t-hairline border-separator' : ''}`}>
              <View className="flex-row items-center gap-3">
                <Skeleton className="aspect-[3/4] w-10 rounded-[8px]" />
                <View className="flex-1 gap-2">
                  <Skeleton className="h-4 w-3/5" />
                  <Skeleton className="h-3.5 w-2/5" />
                </View>
              </View>
              <View className="mt-2.5 gap-1.5">
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-3/4" />
              </View>
            </View>
          ))}
        </Card>
      </View>
    </View>
  );
}

export function ProfileSections({
  profileId,
  profileSlug,
  diary,
  lists,
  linked,
  onOpen,
  masked,
  onRetry,
}: {
  profileId: string;
  profileSlug?: string | null;
  diary: { data: DiaryPage | undefined; error: Error | null };
  lists: { data: ListSummary[] | undefined; error: Error | null };
  linked: boolean;
  onOpen: (entry: DiaryEntry) => void;
  masked: (entry: DiaryEntry) => boolean;
  onRetry: () => void;
}) {
  const settled = (query: { data: unknown; error: Error | null }) => query.data !== undefined || !!query.error;
  const loading = !settled(diary) || !settled(lists);
  const { games, reviews, lists: shared } = profileSections(diary.data?.entries || [], !!diary.data?.hasMore, lists.data || []);
  const href = (page: ProfileSubPage, more: boolean) => linked && more && profileSubPath({ id: profileId, slug: profileSlug }, page);
  return (
    <DelayedSkeleton loading={loading} fallback={<ProfileSectionsSkeleton />}>
      <View className="gap-8">
        {games.items.length > 0 ? (
          <Section title={games.title} href={href('diario', games.more)}>
            <GameStrip entries={games.items} />
          </Section>
        ) : null}
        {reviews.items.length > 0 ? (
          <Section title={reviews.title} href={href('resenhas', reviews.more)}>
            <ReviewCards entries={reviews.items} onOpen={onOpen} masked={masked} />
          </Section>
        ) : null}
        {shared.items.length > 0 ? (
          <Section title={shared.title} href={href('listas', shared.more)}>
            <RecentLists lists={shared.items} />
          </Section>
        ) : null}
        {!diary.data || !lists.data ? (
          <EmptyState icon="cloud-off" title={profileLabels.partialFailed} action={<Button variant="tinted" title={profileLabels.retry} onPress={onRetry} />} />
        ) : null}
      </View>
    </DelayedSkeleton>
  );
}
