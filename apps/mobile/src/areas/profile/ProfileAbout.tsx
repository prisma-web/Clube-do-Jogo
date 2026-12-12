import { useState } from 'react';
import { View } from 'react-native';
import type { DiaryEntry } from '@clube-do-jogo/data';
import {
  averageRatingNote,
  collapsedTiles,
  FAVORITE_GENRES_MAX,
  formatAverageRating,
  isFinishedStatus,
  latestPerGame,
  profileGenreLabel,
  profileHighlights,
  profileLabels,
  SHOW_LESS,
  showMoreLabel,
  type ProfileGenre,
  type ProfileStats,
  type UserPlatform,
} from '@clube-do-jogo/domain';
import { useRatingScale } from '@/lib/rating-scale';
import { REM } from '@/theme';
import { Icon, Text } from '@/ui/base';
import { Chip } from '@/ui/controls';
import { Card } from '@/ui/list';
import { Poster } from '@/ui/media';
import { Skeleton } from '@/ui/feedback';
import { ConsoleTiles } from '@/areas/account/consoles';
import { bounded } from '@/ui/bounded';

const FINISHED_COVERS = 4;

export function ProfileFinished({ stats, entries }: { stats: ProfileStats | undefined; entries: readonly DiaryEntry[] }) {
  const [scale] = useRatingScale();
  if (!stats?.visible) return null;
  const { finished } = profileHighlights(stats);
  if (!finished) return null;
  const average = stats.average_rating;
  const covers = latestPerGame(entries.filter((entry) => isFinishedStatus(entry.status_after)))
    .filter((entry) => entry.game.image_url)
    .slice(0, FINISHED_COVERS);
  return (
    <View accessibilityLabel={profileLabels.finished} className="w-full self-center" style={{ maxWidth: 28 * REM }}>
      <Card className="min-h-16 flex-row items-center gap-3 px-4 py-2">
        <Text display className="tabular text-large-title leading-none text-label">
          {finished.value}
        </Text>
        <View className="min-w-0 flex-1">
          <Text className="text-subhead font-medium text-label">{finished.label}</Text>
          {average !== null ? (
            <View className="flex-row items-center gap-1">
              <Icon name="star" size={12} strokeWidth={0} fill color="accent-text" />
              <Text className="tabular text-footnote text-label-2">{averageRatingNote(formatAverageRating(average, scale))}</Text>
            </View>
          ) : null}
        </View>
        <View className="shrink-0 flex-row">
          {bounded(covers, FINISHED_COVERS).map((entry, index) => (
            <View key={entry.id} style={{ marginLeft: index ? -0.625 * REM : 0, zIndex: index }} className="rounded-[8px] border-2 border-bg-2">
              <Poster src={entry.game.image_url} title={entry.game.title} thumb width={2.25 * REM} />
            </View>
          ))}
        </View>
      </Card>
    </View>
  );
}

export function FinishedSkeleton() {
  return (
    <View className="h-16 w-full self-center" style={{ maxWidth: 28 * REM }}>
      <Skeleton className="size-full rounded-card" />
    </View>
  );
}

function Chips({ title, showLessLabel, items }: { title: string; showLessLabel: string; items: ReadonlyArray<{ key: string; label: string }> }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const { count, toggle } = collapsedTiles(items.length, open);
  return (
    <View accessibilityLabel={title} className="min-w-0">
      <Text accessibilityRole="header" display className="text-title3 text-label">
        {title}
      </Text>
      <View className="mt-2.5 flex-row flex-wrap gap-2">
        {bounded(items.slice(0, count), FAVORITE_GENRES_MAX).map((item) => (
          <View key={item.key} className="h-9 justify-center rounded-button bg-fill-3 px-3.5">
            <Text className="text-subhead text-label">{item.label}</Text>
          </View>
        ))}
        {toggle ? (
          <View accessibilityLabel={toggle.kind === 'more' ? showMoreLabel(toggle.rest) : showLessLabel} accessibilityState={{ expanded: toggle.kind === 'less' }}>
            <Chip label={toggle.kind === 'more' ? `+${toggle.rest}` : SHOW_LESS} onPress={() => setOpen(toggle.kind === 'more')} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function ProfileTastes({ genres, platforms }: { genres: readonly ProfileGenre[]; platforms: readonly UserPlatform[] }) {
  if (!genres.length && !platforms.length) return null;
  return (
    <View className="gap-6">
      <Chips title={profileLabels.genres} showLessLabel={profileLabels.genresShowLess} items={genres.map((key) => ({ key, label: profileGenreLabel(key) }))} />
      <ConsoleTiles platforms={platforms} title={profileLabels.consoles} />
    </View>
  );
}
