import { useState } from 'react';
import { View } from 'react-native';
import { activityGroupLabel, countGames, formatAgo, GAME_STATUS_LABELS, gameHref, listPath, type CommunityList, type CommunityLog, type FriendActivityItem } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { Avatar, Poster } from '@/ui/media';
import { LogMarks, ReviewText } from './parts';

type ListItem = CommunityList;
type LogItem = CommunityLog;
type Group = NonNullable<LogItem['group']>;

const profileHref = (userId: string) => `/perfil/${userId}`;

function Byline({ item, verb }: { item: FriendActivityItem; verb: string }) {
  return (
    <View className="min-w-0 flex-row items-baseline gap-1.5">
      <Text className="min-w-0 flex-1 text-subhead text-label-2">
        <Text className="font-semibold text-label" onPress={() => go(profileHref(item.user.id))}>
          {item.user.name}
        </Text>{' '}
        {verb}
      </Text>
      <Text className="tabular shrink-0 text-footnote text-label-2">{formatAgo(item.created_at)}</Text>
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
    <Press feedback="scale" label={list.title} onPress={() => go(listPath(list.id))} className={`p-3 ${tone === 'inset' ? 'rounded-control bg-fill-4' : ''}`}>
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

const GROUP_COVERS = 4;

function RegistroGroup({ group }: { group: Group }) {
  const [open, setOpen] = useState(false);
  const rest = group.count - Math.min(GROUP_COVERS, group.items.length);
  const hidden = group.count - group.items.length;
  return (
    <View className="mt-1.5">
      <Press feedback="none" label="Ver os jogos" accessibilityState={{ expanded: open }} onPress={() => setOpen((v) => !v)} className="flex-row items-center gap-2 rounded-control">
        <View className="max-w-64 flex-1 flex-row gap-1.5">
          {group.items.slice(0, GROUP_COVERS).map(({ game }) => (
            <View key={game.id} className="flex-1">
              <Poster src={game.image_url} title={game.title} thumb className="w-full" />
            </View>
          ))}
          {rest > 0 ? (
            <View className="aspect-[3/4] flex-1 items-center justify-center rounded-[8px] bg-fill-3">
              <Text className="tabular text-subhead font-semibold text-label">+{rest}</Text>
            </View>
          ) : null}
        </View>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
          <Icon name="chevron-down" size={16} color="label-3" />
        </View>
      </Press>
      {open ? (
        <View className="-mx-1 pt-1">
          {group.items.map(({ id, game, log }) => (
            <Press key={id} feedback="row" label={game.title} onPress={() => go(gameHref(game.id))} className="min-h-[3.75rem] flex-row items-center gap-3 rounded-control px-1">
              <Poster src={game.image_url} title={game.title} thumb width={40} />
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
          {hidden > 0 ? <Text className="px-1 py-2 text-footnote text-label-2">e mais {countGames(hidden)}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

export function ActivityCard({ item, viewerId }: { item: FriendActivityItem; viewerId: string | null }) {
  const avatar = (
    <Press feedback="scale" label={item.user.name} onPress={() => go(profileHref(item.user.id))} className="shrink-0 self-start">
      <Avatar src={item.user.avatar_url} crop={item.user.avatar_crop} name={item.user.name} size={40} />
    </Press>
  );
  if (item.kind === 'list')
    return (
      <View className="flex-row gap-3 px-4 py-3.5">
        {avatar}
        <View className="min-w-0 flex-1">
          <Byline item={item} verb="criou uma lista" />
          <View className="mt-2">
            <ListPreview list={item.list} tone="inset" width={220} />
          </View>
        </View>
      </View>
    );
  if (item.group)
    return (
      <View className="flex-row gap-3 px-4 py-3.5">
        {avatar}
        <View className="min-w-0 flex-1">
          <Byline item={item} verb={activityGroupLabel(item.group)} />
          <RegistroGroup group={item.group} />
        </View>
      </View>
    );
  const { log, game } = item;
  return (
    <View className="flex-row gap-3 px-4 py-3.5">
      {avatar}
      <View className="min-w-0 flex-1">
        <Byline item={item} verb={log.review ? 'resenhou' : 'registrou'} />
        <View className="mt-1.5 min-w-0 flex-row gap-3">
          <View className="min-w-0 flex-1">
            <Text className="text-headline text-label" onPress={() => go(gameHref(game.id))}>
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
          <Poster src={game.image_url} title={game.title} thumb width={56} onPress={() => go(gameHref(game.id))} />
        </View>
        {log.review ? <ReviewText text={log.review} masked={log.spoiler && item.user.id !== viewerId} clamp className="mt-2.5" /> : null}
      </View>
    </View>
  );
}
