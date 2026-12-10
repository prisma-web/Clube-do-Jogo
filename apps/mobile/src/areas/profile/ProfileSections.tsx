import { ScrollView, View } from 'react-native';
import type { DiaryEntry, DiaryPage, ListSummary } from '@clube-do-jogo/data';
import { formatRegistroDay, profileLabels, profileSections, profileSubPath, type ProfileSubPage } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { REM } from '@/theme';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { GameCard } from '@/components/GameCard';
import { toRegistroGame } from '@/components/registro-store';
import { ListGrid } from '@/components/ListCard';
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
      {entries.map((entry) => (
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

export function ProfileSections({
  profileId,
  diary,
  lists,
  linked,
  onOpen,
  masked,
  onRetry,
}: {
  profileId: string;
  diary: { data: DiaryPage | undefined; error: Error | null };
  lists: { data: ListSummary[] | undefined; error: Error | null };
  linked: boolean;
  onOpen: (entry: DiaryEntry) => void;
  masked: (entry: DiaryEntry) => boolean;
  onRetry: () => void;
}) {
  const settled = (query: { data: unknown; error: Error | null }) => query.data !== undefined || !!query.error;
  if (!settled(diary) || !settled(lists)) return <Skeleton className="h-64 w-full rounded-card" />;
  const { games, reviews, lists: shared } = profileSections(diary.data?.entries || [], !!diary.data?.hasMore, lists.data || []);
  const href = (page: ProfileSubPage, more: boolean) => linked && more && profileSubPath(profileId, page);
  return (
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
          <ListGrid lists={shared.items} />
        </Section>
      ) : null}
      {!diary.data || !lists.data ? (
        <EmptyState icon="cloud-off" title={profileLabels.partialFailed} action={<Button variant="tinted" title={profileLabels.retry} onPress={onRetry} />} />
      ) : null}
    </View>
  );
}
