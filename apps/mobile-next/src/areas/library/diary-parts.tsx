import { View } from 'react-native';
import type { DiaryEntry } from '@clube-do-jogo/data';
import { dayParts, GAME_STATUS_LABELS, gameHref, openGameLabel, registroDateLabel, todayISO, type GameLog } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { IconButton } from '@/ui/button';
import { Skeleton } from '@/ui/feedback';
import { Card, ListTitle } from '@/ui/list';
import { Poster } from '@/ui/media';
import { Stars } from '@/ui/rating';

export function LogMarks({ log }: { log: Pick<GameLog, 'rating' | 'review'> }) {
  if (!log.rating && !log.review) return null;
  return (
    <View className="min-w-0 flex-row items-center gap-2">
      <Stars rating={log.rating} size="sm" />
      {log.review ? (
        <View accessibilityRole="image" accessibilityLabel="Tem resenha">
          <Icon name="message-square-text" size={14} color="label-2" />
        </View>
      ) : null}
    </View>
  );
}

export function DiaryRow({ entry, onOpen }: { entry: DiaryEntry; onOpen: () => void }) {
  const { day, weekday } = dayParts(entry);
  return (
    <View className="flex-row items-center">
      <Press feedback="row" label={`${entry.game.title}, ${registroDateLabel(entry, todayISO())}`} onPress={onOpen} className="min-h-[4.25rem] min-w-0 flex-1 flex-row items-center gap-3 py-2 pl-4 pr-1">
        <View className="w-9 shrink-0 items-center">
          <Text className={`tabular text-title2 font-semibold leading-6 ${weekday ? 'text-label' : 'text-label-4'}`}>{day}</Text>
          <Text className="text-caption text-label-2">{weekday}</Text>
        </View>
        <Poster src={entry.game.image_url} title={entry.game.title} thumb width={44} />
        <View className="min-w-0 flex-1">
          <View className="min-w-0 flex-row items-baseline gap-1.5">
            <Text numberOfLines={1} className="shrink text-body">
              {entry.game.title}
            </Text>
            {entry.game.release_year ? <Text className="tabular shrink-0 text-footnote text-label-2">{entry.game.release_year}</Text> : null}
          </View>
          <View className="mt-0.5 h-[1.125rem] min-w-0 flex-row items-center gap-2">
            <LogMarks log={entry} />
            {entry.status_after ? (
              <Text numberOfLines={1} className="shrink text-footnote text-label-2">
                {GAME_STATUS_LABELS[entry.status_after]}
              </Text>
            ) : null}
          </View>
        </View>
      </Press>
      <View className="mr-1">
        <IconButton icon="info" variant="plain" label={openGameLabel(entry.game.title)} onPress={() => go(gameHref(entry.game.id))} />
      </View>
    </View>
  );
}

export function DiaryRows({ entries, onOpen }: { entries: readonly DiaryEntry[]; onOpen: (entry: DiaryEntry) => void }) {
  return (
    <Card>
      {entries.map((entry, index) => (
        <View key={entry.id}>
          {index > 0 ? <View className="ml-4 h-hairline bg-separator" /> : null}
          <DiaryRow entry={entry} onOpen={() => onOpen(entry)} />
        </View>
      ))}
    </Card>
  );
}

export function MonthHeader({ label, total }: { label: string; total: number }) {
  return (
    <ListTitle aside={<Text className="tabular text-footnote text-label-2">{`${total} ${total === 1 ? 'registro' : 'registros'}`}</Text>}>{label}</ListTitle>
  );
}

export function DiarySkeleton() {
  return (
    <View accessibilityLabel="Carregando o diário" className="gap-6">
      {[4, 3].map((rows, group) => (
        <View key={group}>
          <Skeleton className="mb-2 ml-4 h-4 w-32" />
          <View className="overflow-hidden rounded-card bg-surface-card">
            {Array.from({ length: rows }, (_, index) => (
              <View key={index} className="min-h-[4.25rem] flex-row items-center gap-3 px-4 py-2">
                <Skeleton className="size-9" />
                <Skeleton className="aspect-[3/4] w-11 rounded-[8px]" />
                <View className="flex-1 gap-2">
                  <Skeleton className="h-4 w-3/5" />
                  <Skeleton className="h-3 w-1/3" />
                </View>
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

export function Counts({ items }: { items: readonly { value: number | string; label: string }[] }) {
  const shown = items.filter((item) => item.value !== 0);
  if (!shown.length) return null;
  return (
    <View className="flex-row flex-wrap gap-x-5 gap-y-1">
      {shown.map((item) => (
        <View key={item.label}>
          <Text className="tabular text-headline">{item.value}</Text>
          <Text className="text-caption text-label-2">{item.label}</Text>
        </View>
      ))}
    </View>
  );
}
