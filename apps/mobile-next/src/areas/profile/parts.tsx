import { useState } from 'react';
import { View } from 'react-native';
import type { DiaryEntry, DiaryGame, ListSummary } from '@clube-do-jogo/data';
import {
  DIARY_VISIBILITY_LABELS,
  GAME_STATUS_LABELS,
  countGames,
  dayParts,
  formatRegistroDay,
  groupEntriesByMonth,
  listPath,
  listLabels,
  profileLabels,
  registroCount,
  registroDateLabel,
  todayISO,
  type DiaryVisibility,
  openGameLabel,
  type GameLog,
} from '@clube-do-jogo/domain';
import { REM } from '@/theme';
import { go } from '@/lib/nav';
import { Icon, Press, Text, type IconName } from '@/ui/base';
import { Bubble } from '@/ui/badges';
import { IconButton } from '@/ui/button';
import { Card, ListTitle } from '@/ui/list';
import { Poster } from '@/ui/media';
import { Stars } from '@/ui/rating';

export const gamePath = (gameId: string) => `/jogos/${encodeURIComponent(gameId)}`;

export function profilePath(profileId: string, me: string | null | undefined) {
  return profileId === me ? '/perfil' : `/perfil/${encodeURIComponent(profileId)}`;
}

const visibilityIcons: Record<DiaryVisibility, IconName> = { public: 'globe', followers: 'users-round', private: 'lock' };

export function VisibilityTag({ visibility }: { visibility: DiaryVisibility }) {
  return (
    <View className="flex-row items-center gap-1">
      <Icon name={visibilityIcons[visibility]} size={14} color="label-2" />
      <Text className="text-footnote text-label-2">{DIARY_VISIBILITY_LABELS[visibility]}</Text>
    </View>
  );
}

export function LogMarks({ log }: { log: Pick<GameLog, 'rating' | 'review'> }) {
  if (!log.rating && !log.review) return null;
  return (
    <View className="min-w-0 flex-row items-center gap-2">
      <Stars rating={log.rating} size="sm" />
      {log.review ? (
        <View accessible accessibilityRole="image" accessibilityLabel={profileLabels.hasReview}>
          <Icon name="message-square-text" size={14} color="label-2" />
        </View>
      ) : null}
    </View>
  );
}

export function ReviewText({ text, masked, clamp }: { text: string; masked: boolean; clamp?: boolean }) {
  const [revealed, setRevealed] = useState(false);
  if (masked && !revealed)
    return (
      <View className="min-h-11 flex-row items-center justify-between gap-3 rounded-card bg-fill-3 pl-3 pr-1">
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <Icon name="eye-off" size={16} color="label-2" />
          <Text numberOfLines={1} className="text-subhead text-label-2">
            {profileLabels.spoilers}
          </Text>
        </View>
        <Press label={profileLabels.reveal} onPress={() => setRevealed(true)} className="h-9 justify-center rounded-button px-3">
          <Text className="text-subhead font-medium text-accent-text">{profileLabels.reveal}</Text>
        </Press>
      </View>
    );
  return (
    <Bubble>
      <Text numberOfLines={clamp ? 4 : undefined} className="text-callout text-label">
        {text}
      </Text>
    </Bubble>
  );
}

function GameTitle({ game, headline }: { game: DiaryGame; headline?: boolean }) {
  return (
    <View className="min-w-0 flex-row items-baseline gap-1.5">
      <Text numberOfLines={1} className={`shrink ${headline ? 'text-headline' : 'text-body'} text-label`}>
        {game.title}
      </Text>
      {game.release_year ? <Text className="tabular shrink-0 text-footnote text-label-2">{game.release_year}</Text> : null}
    </View>
  );
}

function InfoLink({ game }: { game: DiaryGame }) {
  return <IconButton icon="info" label={openGameLabel(game.title)} variant="plain" onPress={() => go(gamePath(game.id))} />;
}

export function ReviewCards({ entries, onOpen, masked }: { entries: readonly DiaryEntry[]; onOpen: (entry: DiaryEntry) => void; masked: (entry: DiaryEntry) => boolean }) {
  return (
    <Card>
      {entries.map((entry, index) => (
        <View key={entry.id} className={`px-4 py-3 ${index ? 'border-t-hairline border-separator' : ''}`}>
          <View className="min-w-0 flex-row items-center gap-1">
            <Press feedback="row" label={entry.game.title} onPress={() => onOpen(entry)} className="min-w-0 flex-1 flex-row items-center gap-3">
              <Poster src={entry.game.image_url} title={entry.game.title} thumb width={2.5 * REM} />
              <View className="min-w-0 flex-1">
                <GameTitle game={entry.game} headline />
                <View className="mt-0.5 min-w-0 flex-row items-center gap-2">
                  <LogMarks log={{ ...entry, review: null }} />
                  <Text className="tabular text-footnote text-label-2">{formatRegistroDay(entry)}</Text>
                </View>
              </View>
            </Press>
            <View className="-mr-3">
              <InfoLink game={entry.game} />
            </View>
          </View>
          <View className="mt-2.5">
            <ReviewText text={entry.review!} masked={masked(entry)} clamp />
          </View>
        </View>
      ))}
    </Card>
  );
}

function CoverStrip({ covers }: { covers: readonly DiaryGame[] }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="flex-row">
      {Array.from({ length: 5 }).map((_, index) => {
        const game = covers[index];
        return (
          <View key={game?.id || index} style={{ zIndex: 5 - index, width: '22%', marginLeft: index ? '-2.5%' : 0 }} className="rounded-[8px] border-2 border-bg-2">
            {game ? <Poster src={game.image_url} title={game.title} thumb /> : <View className="aspect-[3/4] w-full rounded-[8px] border-hairline border-separator bg-bg-3" />}
          </View>
        );
      })}
    </View>
  );
}

export function ListCard({ list }: { list: ListSummary }) {
  return (
    <Press feedback="scale" label={list.title} onPress={() => go(listPath(list.id))}>
      <Card className="p-3">
        <CoverStrip covers={list.covers} />
        <Text numberOfLines={1} className="mt-3 text-headline text-label">
          {list.title}
        </Text>
        <View className="mt-0.5 min-w-0 flex-row flex-wrap items-center" style={{ columnGap: 10, rowGap: 2 }}>
          <Text className="tabular text-footnote text-label-2">{countGames(list.item_count)}</Text>
          {list.ranked ? (
            <View className="flex-row items-center gap-1">
              <Icon name="list-ordered" size={14} color="label-2" />
              <Text className="text-footnote text-label-2">{listLabels.rankedTag}</Text>
            </View>
          ) : null}
          <VisibilityTag visibility={list.visibility} />
        </View>
      </Card>
    </Press>
  );
}

export function ListGrid({ lists }: { lists: readonly ListSummary[] }) {
  return (
    <View className="gap-3">
      {lists.map((list) => (
        <ListCard key={list.id} list={list} />
      ))}
    </View>
  );
}

function DiaryRow({ entry, onOpen }: { entry: DiaryEntry; onOpen: () => void }) {
  const { day, weekday } = dayParts(entry);
  return (
    <View className="flex-row items-center">
      <Press feedback="row" label={`${entry.game.title}, ${registroDateLabel(entry, todayISO())}`} onPress={onOpen} className="min-h-[4.25rem] min-w-0 flex-1 flex-row items-center gap-3 px-4 py-2">
        <View className="w-9 shrink-0 items-center">
          <Text className={`tabular text-title2 font-semibold leading-6 ${weekday ? 'text-label' : 'text-label-4'}`}>{day}</Text>
          <Text className="text-caption text-label-2">{weekday}</Text>
        </View>
        <Poster src={entry.game.image_url} title={entry.game.title} thumb width={2.75 * REM} />
        <View className="min-w-0 flex-1">
          <GameTitle game={entry.game} />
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
        <InfoLink game={entry.game} />
      </View>
    </View>
  );
}

export function DiaryMonths({ entries, onOpen }: { entries: readonly DiaryEntry[]; onOpen: (entry: DiaryEntry) => void }) {
  return (
    <View className="gap-6">
      {groupEntriesByMonth(entries).map((month) => (
        <View key={month.key} accessibilityLabel={month.label}>
          <ListTitle aside={<Text className="tabular text-footnote text-label-2">{registroCount(month.entries.length)}</Text>}>
            {month.label}
          </ListTitle>
          <Card>
            {month.entries.map((entry, index) => (
              <View key={entry.id} className={index ? 'border-t-hairline border-separator' : ''}>
                <DiaryRow entry={entry} onOpen={() => onOpen(entry)} />
              </View>
            ))}
          </Card>
        </View>
      ))}
    </View>
  );
}
