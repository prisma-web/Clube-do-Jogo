import { View } from 'react-native';
import type { DiaryGame, ListSummary } from '@clube-do-jogo/data';
import { countGames, DIARY_VISIBILITY_LABELS, PROFILE_RECENT, listLabels, listPath, type DiaryVisibility } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Icon, Press, Text, type IconName } from '@/ui/base';
import { Skeleton } from '@/ui/feedback';
import { bounded } from '@/ui/bounded';
import { Card } from '@/ui/list';
import { Poster } from '@/ui/media';

const visibilityIcons: Record<DiaryVisibility, IconName> = { public: 'globe', followers: 'users-round', private: 'lock' };

export function VisibilityTag({ visibility }: { visibility: DiaryVisibility }) {
  return (
    <View className="flex-row items-center gap-1">
      <Icon name={visibilityIcons[visibility]} size={14} color="label-2" />
      <Text className="text-footnote text-label-2">{DIARY_VISIBILITY_LABELS[visibility]}</Text>
    </View>
  );
}

export function RankedTag() {
  return (
    <View className="flex-row items-center gap-1">
      <Icon name="list-ordered" size={14} color="label-2" />
      <Text className="text-footnote text-label-2">{listLabels.rankedTag}</Text>
    </View>
  );
}

function CoverStrip({ covers }: { covers: readonly DiaryGame[] }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="flex-row">
      {Array.from({ length: 5 }, (_, index) => {
        const game = covers[index];
        return (
          <View key={game?.id ?? index} style={{ zIndex: 5 - index, width: '22%', marginLeft: index > 0 ? '-2.5%' : 0 }} className="rounded-[10px] border-2 border-bg-2">
            {game ? <Poster src={game.image_url} title={game.title} thumb className="w-full" /> : <View className="aspect-[3/4] w-full rounded-[8px] border-hairline border-separator bg-bg-3" />}
          </View>
        );
      })}
    </View>
  );
}

export function ListCard({ list, owner }: { list: ListSummary; owner?: string | null }) {
  return (
    <Press feedback="scale" label={list.title} onPress={() => go(listPath(list.id))}>
      <Card className="p-3">
      <CoverStrip covers={list.covers} />
      <Text numberOfLines={1} className="mt-3 text-headline text-label">
        {list.title}
      </Text>
      <View className="mt-0.5 min-w-0 flex-row flex-wrap items-center gap-x-2.5 gap-y-0.5">
        {owner ? (
          <Text numberOfLines={1} className="text-footnote text-label-2">
            {owner}
          </Text>
        ) : null}
        <Text className="tabular text-footnote text-label-2">{countGames(list.item_count)}</Text>
        {list.ranked ? <RankedTag /> : null}
        <VisibilityTag visibility={list.visibility} />
      </View>
      </Card>
    </Press>
  );
}

export function ListCardSkeleton() {
  return (
    <Card className="p-3">
      <View accessibilityElementsHidden className="flex-row">
        {[0, 1, 2, 3, 4].map((index) => (
          <View key={index} style={{ width: '22%', marginLeft: index > 0 ? '-2.5%' : 0 }}>
            <Skeleton className="aspect-[3/4] w-full rounded-[8px]" />
          </View>
        ))}
      </View>
      <Skeleton className="mt-3 h-[1.375rem] w-3/5" />
      <Skeleton className="mt-1 h-4 w-2/5" />
    </Card>
  );
}

export function RecentLists({ lists }: { lists: readonly ListSummary[] }) {
  return (
    <View className="gap-3">
      {bounded(lists, PROFILE_RECENT.lists).map((list) => (
        <ListCard key={list.id} list={list} />
      ))}
    </View>
  );
}
