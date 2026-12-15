import type { ReactNode } from 'react';
import { View } from 'react-native';
import { formatAverageRating, gameHref, openGameLabel, personDetail, type CommunityList, type CommunityPerson, type Game, type RatingScale } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { GameCard } from '@/components/GameCard';
import type { RegistroGame } from '@/components/registro-store';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Reveal, Skeleton } from '@/ui/feedback';
import { Card, ListRow, SectionHeader } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { FollowButton } from '@/components/FollowButton';
import type { MenuItems } from '@/ui/overlayStore';
import { bounded, SEARCH_RESULTS_MAX } from '@/ui/bounded';

export const registroGameOf = (game: Game): RegistroGame => ({ id: game.id, title: game.title, image_url: game.image_url ?? null, release_year: game.release_year ?? null, platforms: game.platforms ?? null });

export function RatingMeta({ game, scale }: { game: Game; scale: RatingScale }) {
  if (game.average_rating == null) return null;
  const rating = formatAverageRating(game.average_rating / 10, scale);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Nota ${rating} de ${scale}`} className="flex-row items-center gap-0.5">
      <Icon name="star" size={12} fill color="rating-star" />
      <Text className="tabular text-caption text-label-2">{rating}</Text>
    </View>
  );
}

export function GameListRow({ game, scale, meta }: { game: Game; scale: RatingScale; meta?: string | null }) {
  return (
    <Press feedback="row" label={openGameLabel(game.title)} onPress={() => go(gameHref(game.id))} className="min-h-[4.5rem] flex-row items-center gap-3 py-2">
      <Poster src={game.image_url} title={game.title} width={44} ratio={2 / 3} thumb />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={2} className="text-body font-semibold">
          {game.title}
        </Text>
        <View className="mt-0.5 flex-row items-center gap-2">
          {meta === undefined ? (
            <>
              {game.release_year ? <Text className="tabular text-footnote text-label-2">{game.release_year}</Text> : null}
              <RatingMeta game={game} scale={scale} />
            </>
          ) : meta ? (
            <Text numberOfLines={1} className="text-footnote text-label-2">
              {meta}
            </Text>
          ) : null}
        </View>
      </View>
    </Press>
  );
}

export function GameCell({ game, scale, signedIn, view, meta }: { game: Game; scale: RatingScale; signedIn: boolean; view: 'grid' | 'list'; meta?: string | null }) {
  if (view === 'list') return <GameListRow game={game} scale={scale} meta={meta} />;
  if (meta !== undefined) return <GameCard game={registroGameOf(game)} signedIn={signedIn} meta={meta} />;
  return <GameCard game={registroGameOf(game)} signedIn={signedIn} aside={<RatingMeta game={game} scale={scale} />} />;
}

export function GameGridSkeleton({ count, view = 'grid' }: { count: number; view?: 'grid' | 'list' }) {
  if (view === 'list')
    return (
      <View accessibilityLabel="Carregando jogos">
        {Array.from({ length: count }, (_, i) => (
          <View key={i} className="min-h-[4.5rem] flex-row items-center gap-3 py-2">
            <Skeleton className="aspect-[2/3] w-11" />
            <View className="min-w-0 flex-1 gap-2">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3.5 w-1/4" />
            </View>
          </View>
        ))}
      </View>
    );
  const rows = Array.from({ length: Math.ceil(count / 2) }, (_, i) => i);
  return (
    <View accessibilityLabel="Carregando jogos" className="gap-4">
      {bounded(rows, SEARCH_RESULTS_MAX).map((row) => (
        <View key={row} className="flex-row gap-3">
          {[0, 1].map((col) => (
            <View key={col} className="min-w-0 flex-1">
              <Skeleton className="aspect-[264/374] w-full rounded-card" />
              <View className="pt-2">
                <Skeleton className="h-8 w-3/4" />
                <Skeleton className="mt-0.5 h-4 w-1/3" />
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export function FilterChip({ label, anyLabel, value, options, onChange }: { label: string; anyLabel?: string; value: string; options: readonly { value: string; label: string }[]; onChange: (value: string) => void }) {
  const current = options.find((option) => option.value === value);
  const selected = Boolean(anyLabel && current);
  const choices = anyLabel ? [{ value: '', label: anyLabel }, ...options] : options;
  const menu: MenuItems = choices.map((option) => ({ title: option.label, checked: option.value === value, onPress: () => onChange(option.value) }));
  return (
    <Press
      label={current ? `${label}: ${current.label}` : label}
      menu={menu}
      menuOnTap
      accessibilityState={{ selected }}
      className={`h-9 shrink-0 flex-row items-center gap-1 rounded-button px-3.5 ${selected ? 'bg-accent-soft' : 'bg-fill-3'}`}
    >
      <Text className={`text-subhead ${selected ? 'font-semibold text-accent-text' : 'text-label-2'}`}>{current?.label ?? label}</Text>
      <Icon name="chevron-down" size={14} color={selected ? 'accent-text' : 'label-2'} />
    </Press>
  );
}

export function SearchSection({ title, all, onAll, children }: { title: string; all: string; onAll: () => void; children: ReactNode }) {
  return (
    <View className="gap-3">
      <SectionHeader title={title} action={<Button variant="plain" size="sm" label={`${all}: ${title}`} title={all} onPress={onAll} />} />
      {children}
    </View>
  );
}

function ListCovers({ covers }: { covers: CommunityList['list']['covers'] }) {
  return (
    <View className="flex-row">
      {[0, 1, 2].map((i) => {
        const cover = covers[i];
        return (
          <View key={i} style={{ marginLeft: i ? -14 : 0, zIndex: 3 - i }} className="overflow-hidden rounded-[6px] border-2 border-surface-card bg-fill-3">
            {cover ? <Poster src={cover.image_url} title={cover.title} width={36} ratio={2 / 3} thumb /> : <View style={{ width: 36, height: 54 }} />}
          </View>
        );
      })}
    </View>
  );
}

export function CommunityLists({ lists }: { lists: readonly CommunityList[] }) {
  return (
    <Card>
      {bounded(lists, SEARCH_RESULTS_MAX).map((item, index) => (
        <View key={item.id}>
          {index ? <View className="ml-4 h-hairline bg-separator" /> : null}
          <ListRow
            onPress={() => go(`/listas/${encodeURIComponent(item.list.id)}`)}
            leading={<ListCovers covers={item.list.covers} />}
            title={item.list.title}
            subtitle={`${item.list.item_count} ${item.list.item_count === 1 ? 'jogo' : 'jogos'}, por ${item.user.name}${item.list.ranked ? ' · Ranqueada' : ''}`}
          />
        </View>
      ))}
    </Card>
  );
}

export function CommunityPeople({ people }: { people: readonly CommunityPerson[] }) {
  const signedIn = !!useApp().userId;
  return (
    <Card>
      {bounded(people, SEARCH_RESULTS_MAX).map((person, index) => {
        const detail = personDetail(person);
        return (
          <View key={person.id}>
            {index ? <View className="ml-4 h-hairline bg-separator" /> : null}
            <View className="min-h-16 flex-row items-center gap-3 pr-4">
              <Press feedback="row" label={person.name} onPress={() => go(`/perfil/${encodeURIComponent(person.id)}`)} className="min-h-16 min-w-0 flex-1 flex-row items-center gap-3 py-2 pl-4">
                <Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} size={44} />
                <View className="min-w-0 flex-1">
                  <Text numberOfLines={1} className="text-body text-label">
                    {person.name}
                  </Text>
                  {detail ? (
                    <Text numberOfLines={1} className="text-footnote text-label-2">
                      {detail}
                    </Text>
                  ) : null}
                </View>
              </Press>
              {signedIn ? <FollowButton userId={person.id} name={person.name} locked={person.profile_locked} size="sm" /> : null}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

function SkeletonRows({ count, kind, joined }: { count: number; kind: 'lists' | 'people'; joined: boolean }) {
  const lists = kind === 'lists';
  const row = (
    <View className="h-16 flex-row items-center gap-3 px-4">
      <Skeleton className={lists ? 'h-12 w-16' : 'size-11 rounded-full'} />
      <Skeleton className="h-4 w-2/5" />
    </View>
  );
  return joined ? (
    <Card>
      {Array.from({ length: count }, (_, i) => (
        <View key={i}>
          {i ? <View className="ml-4 h-hairline bg-separator" /> : null}
          {row}
        </View>
      ))}
    </Card>
  ) : (
    <>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className={lists ? 'mb-3' : 'mb-2'}>
          <Card>{row}</Card>
        </View>
      ))}
    </>
  );
}

export function RowsSkeleton({ count, kind, joined = false }: { count: number; kind: 'lists' | 'people'; joined?: boolean }) {
  return <Reveal loading skeleton={<SkeletonRows count={count} kind={kind} joined={joined} />} />;
}
