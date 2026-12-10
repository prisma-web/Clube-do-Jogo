import type { ReactNode } from 'react';
import { View } from 'react-native';
import { formatAverageRating, gameHref, openGameLabel, personDetail, type CommunityList, type CommunityPerson, type Game, type RatingScale } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { GameCard } from '@/components/GameCard';
import type { RegistroGame } from '@/components/registro-store';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Skeleton } from '@/ui/feedback';
import { Card, ListRow, SectionHeader } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { FollowButton } from '@/areas/library/FollowButton';
import type { MenuItems } from '@/ui/overlayStore';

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

export function GameListRow({ game, scale }: { game: Game; scale: RatingScale }) {
  return (
    <Press feedback="row" label={openGameLabel(game.title)} onPress={() => go(gameHref(game.id))} className="min-h-[4.5rem] flex-row items-center gap-3 py-2">
      <Poster src={game.image_url} title={game.title} width={44} ratio={2 / 3} thumb />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={2} className="text-body font-semibold">
          {game.title}
        </Text>
        <View className="mt-0.5 flex-row items-center gap-2">
          {game.release_year ? <Text className="tabular text-footnote text-label-2">{game.release_year}</Text> : null}
          <RatingMeta game={game} scale={scale} />
        </View>
      </View>
    </Press>
  );
}

export function GameCell({ game, scale, signedIn, view }: { game: Game; scale: RatingScale; signedIn: boolean; view: 'grid' | 'list' }) {
  if (view === 'list') return <GameListRow game={game} scale={scale} />;
  return <GameCard game={registroGameOf(game)} signedIn={signedIn} aside={<RatingMeta game={game} scale={scale} />} />;
}

export function GameGridSkeleton({ count }: { count: number }) {
  const rows = Array.from({ length: Math.ceil(count / 2) }, (_, i) => i);
  return (
    <View accessibilityLabel="Carregando jogos" className="gap-4">
      {rows.map((row) => (
        <View key={row} className="flex-row gap-3">
          {[0, 1].map((col) => (
            <View key={col} className="flex-1 gap-2">
              <Skeleton className="aspect-[264/374] w-full rounded-card" />
              <Skeleton className="h-3.5 w-3/4" />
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
      {lists.map((item, index) => (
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
      {people.map((person, index) => {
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

export function RowsSkeleton({ count }: { count: number }) {
  return (
    <Card>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className="min-h-16 flex-row items-center gap-3 px-4 py-2">
          <Skeleton className="size-11 rounded-full" />
          <Skeleton className="h-4 w-2/5" />
        </View>
      ))}
    </Card>
  );
}
