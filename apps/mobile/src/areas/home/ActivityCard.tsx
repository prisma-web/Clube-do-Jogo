import { useState } from 'react';
import { View } from 'react-native';
import { ACTIVITY_GROUP_MAX, activityVerb, countGames, feedLessLabel, feedMoreLabel, formatTime, GAME_STATUS_LABELS, gameHref, linkPath, listPath, splitFeedGames, type CommunityList, type CommunityLog } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { bounded } from '@/ui/bounded';
import { Disclosure } from '@/ui/disclosure';
import { Card } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { LogMarks, ReviewText } from './parts';

type ListItem = CommunityList;
type Group = NonNullable<CommunityLog['group']>;

function Header({ item }: { item: CommunityLog }) {
  const verb = item.group ? `registrou ${countGames(item.group.count)}` : activityVerb(item.log);
  return (
    <View className="min-w-0 flex-row items-center gap-2">
      <Press feedback="scale" label={item.user.name} onPress={() => go(linkPath('perfil', item.user))} className="shrink-0">
        <Avatar src={item.user.avatar_url} crop={item.user.avatar_crop} name={item.user.name} size={24} />
      </Press>
      <Text className="min-w-0 flex-1 text-subhead text-label-2">
        <Text className="font-semibold text-label" onPress={() => go(linkPath('perfil', item.user))}>
          {item.user.name}
        </Text>{' '}
        {verb}
      </Text>
      <Text className="tabular shrink-0 text-footnote text-label-2">{formatTime(item.created_at)}</Text>
    </View>
  );
}

export function CoverStrip({ covers, width }: { covers: ReadonlyArray<{ game_id: string; title: string; image_url: string | null }>; width: number }) {
  const cover = width * 0.22;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" className="flex-row" style={{ width }}>
      {Array.from({ length: 5 }, (_, index) => {
        const game = covers[index];
        return (
          <View key={game?.game_id ?? index} className="rounded-[10px] border-2 border-bg-2" style={{ zIndex: 5 - index, width: cover + 4, marginLeft: index > 0 ? -width * 0.025 - 4 : 0 }}>
            {game ? <Poster src={game.image_url} title={game.title} thumb width={cover} /> : <View className="aspect-[3/4] rounded-[8px] border-hairline border-separator bg-bg-3" style={{ width: cover }} />}
          </View>
        );
      })}
    </View>
  );
}

export function ListPreview({ list, owner, tone = 'card', width = 256 }: { list: ListItem['list']; owner?: string | null; tone?: 'card' | 'inset'; width?: number }) {
  return (
    <Press feedback="scale" label={list.title} onPress={() => go(listPath(list))} className={`p-3 ${tone === 'inset' ? 'rounded-control bg-fill-4' : ''}`}>
      <CoverStrip covers={list.covers} width={width} />
      <View className="mt-2.5">
        <Text numberOfLines={1} className="text-headline text-label">
          {list.title}
        </Text>
        <View className="mt-0.5 min-w-0 flex-row items-center gap-2">
          {owner ? (
            <Text numberOfLines={1} className="shrink text-footnote text-label-2">
              {owner}
            </Text>
          ) : null}
          <Text className="tabular shrink-0 text-footnote text-label-2">{countGames(list.item_count)}</Text>
          {list.ranked ? (
            <View className="shrink-0 flex-row items-center gap-1">
              <Icon name="list-ordered" size={14} color="label-2" />
              <Text className="text-footnote text-label-2">Ranqueada</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Press>
  );
}

function GameRows({ items }: { items: Group['items'] }) {
  return (
    <View className="-mx-1">
      {bounded(items, ACTIVITY_GROUP_MAX).map(({ id, game, log }) => (
        <Press key={id} feedback="row" label={game.title} onPress={() => go(gameHref(game))} className="min-h-14 flex-row items-center gap-3 rounded-control px-1">
          <Poster src={game.image_url} title={game.title} thumb width={36} />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-body text-label">
              {game.title}
            </Text>
            <View className="mt-0.5 flex-row items-center gap-2">
              <LogMarks log={log} />
              {log.status_after ? (
                <Text numberOfLines={1} className="text-footnote text-label-2">
                  {GAME_STATUS_LABELS[log.status_after]}
                </Text>
              ) : null}
            </View>
          </View>
        </Press>
      ))}
    </View>
  );
}

function RegistroGroup({ group }: { group: Group }) {
  const { visible, rest } = splitFeedGames(group.items);
  const unloaded = group.count - group.items.length;
  const [open, setOpen] = useState(false);
  return (
    <View className="mt-2">
      <GameRows items={visible} />
      {rest.length > 0 ? (
        <Disclosure
          open={open}
          onOpenChange={setOpen}
          className="mt-1"
          triggerClassName="justify-center rounded-control bg-fill-4 px-3"
          contentClassName="pt-1"
          summary={
            <Text className="text-center text-subhead font-semibold text-label">{open ? feedLessLabel : feedMoreLabel(rest.length)}</Text>
          }
        >
          <GameRows items={rest} />
        </Disclosure>
      ) : null}
      {unloaded > 0 ? <Text className="px-1 pt-2 text-footnote text-label-2">e mais {countGames(unloaded)}</Text> : null}
    </View>
  );
}

export function ActivityCard({ item, viewerId }: { item: CommunityLog; viewerId: string | null }) {
  const { log, game } = item;
  return (
    <Card className="px-3.5 py-3">
      <Header item={item} />
      {item.group ? (
        <RegistroGroup group={item.group} />
      ) : (
        <>
          <View className="mt-2.5 min-w-0 flex-row items-start gap-3">
            <Poster src={game.image_url} title={game.title} thumb width={48} onPress={() => go(gameHref(game))} />
            <View className="min-w-0 flex-1">
              <Text className="text-headline text-label" onPress={() => go(gameHref(game))}>
                {game.title}
                {game.release_year ? <Text className="tabular text-footnote font-normal text-label-2">{`  ${game.release_year}`}</Text> : null}
              </Text>
              <View className="mt-1 min-h-[1.125rem] flex-row flex-wrap items-center gap-x-2 gap-y-0.5">
                <LogMarks log={{ ...log, review: null }} />
                {log.status_after ? <Text className="text-footnote text-label-2">{GAME_STATUS_LABELS[log.status_after]}</Text> : null}
                {log.platform ? (
                  <Text numberOfLines={1} className="text-footnote text-label-2">
                    {log.platform}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>
          {log.review ? <ReviewText text={log.review} masked={log.spoiler && item.user.id !== viewerId} clamp className="mt-2.5" /> : null}
        </>
      )}
    </Card>
  );
}
