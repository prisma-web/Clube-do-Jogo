import { Fragment, useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { groupActivityByDay, HOME_ROWS_MAX, linkPath, personDetail, type CommunityList, type CommunityLog, type CommunityPerson, type HomeSection as HomeSectionData, type HomeShelfEntry, type StaffPostCard } from '@clube-do-jogo/domain';
import { GameCard } from '@/components/GameCard';
import { go } from '@/lib/nav';
import { Press, Text } from '@/ui/base';
import { bounded } from '@/ui/bounded';
import { Card } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { PageList } from '@/ui/screen';
import { HorizontalScroller } from '@/ui/scroller';
import { ActivityCard, ListPreview } from './ActivityCard';
import { PlayingShelf } from './PlayingShelf';
import { HomeSection } from './parts';

const SECTION_GAP = 20;
const FEED_DAYS_MAX = 60;
const idOf = (item: { id: string }) => item.id;
const keyOf = (item: { key: string }) => item.key;
const sectionType = (section: HomeSectionData) => section.kind;

function useCardWidth() {
  const { width } = useWindowDimensions();
  return Math.min(280, width * 0.78);
}

function StaffPosts({ posts }: { posts: readonly StaffPostCard[] }) {
  const { width: screen } = useWindowDimensions();
  const card = useCardWidth();
  const single = posts.length === 1;
  const width = single ? Math.min(screen - 32, 576) : card;
  const render = useCallback(
    ({ item: post }: { item: StaffPostCard }) => (
      <Press feedback="scale" label={post.title} onPress={() => go(`/novidades/${post.id}`)} style={{ width }}>
        <Card>
          {post.cover_url ? <Poster src={post.cover_url} title={post.title} ratio={single ? 2 : 16 / 9} radius={0} width={width} /> : null}
          <View className="px-4 py-3">
            <Text numberOfLines={2} className="text-headline text-label">
              {post.title}
            </Text>
            {post.summary ? (
              <Text numberOfLines={2} className="mt-0.5 text-subhead text-label-2">
                {post.summary}
              </Text>
            ) : null}
          </View>
        </Card>
      </Press>
    ),
    [single, width],
  );
  return <HorizontalScroller label="Novidades da equipe" data={posts} renderItem={render} keyExtractor={idOf} />;
}

function ListShelf({ label, lists }: { label: string; lists: readonly CommunityList[] }) {
  const width = useCardWidth();
  const render = useCallback(
    ({ item }: { item: CommunityList }) => (
      <View style={{ width }}>
        <Card>
          <ListPreview list={item.list} owner={item.user.name} width={Math.min(256, width - 24)} />
        </Card>
      </View>
    ),
    [width],
  );
  return <HorizontalScroller label={label} data={lists} renderItem={render} keyExtractor={idOf} />;
}

function GameShelf({ label, games, signedIn }: { label: string; games: readonly HomeShelfEntry[]; signedIn: boolean }) {
  const render = useCallback(
    ({ item: { game, meta } }: { item: HomeShelfEntry }) => (
      <View className="w-[6.25rem] pt-1">
        <GameCard game={{ id: game.id, title: game.title, image_url: game.image_url, release_year: game.release_year ?? null, platforms: null }} signedIn={signedIn} meta={meta ?? undefined} more={false} />
      </View>
    ),
    [signedIn],
  );
  return <HorizontalScroller label={label} data={games} renderItem={render} keyExtractor={keyOf} />;
}

function PersonRow({ person }: { person: CommunityPerson }) {
  const detail = personDetail(person);
  return (
    <Press feedback="row" label={person.name} onPress={() => go(linkPath('perfil', person))} className="min-h-16 flex-row items-center gap-3 px-4 py-2">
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
  );
}

function Rows<T>({ items, render }: { items: readonly T[]; render: (item: T) => ReactNode }) {
  return (
    <Card>
      {bounded(items, HOME_ROWS_MAX).map((item, index) => (
        <Fragment key={index}>
          {index > 0 ? <View className="h-hairline bg-separator" /> : null}
          {render(item)}
        </Fragment>
      ))}
    </Card>
  );
}

function ActivityDays({ items, viewerId }: { items: readonly CommunityLog[]; viewerId: string | null }) {
  const days = useMemo(() => groupActivityByDay(items), [items]);
  return (
    <View>
      {bounded(days, FEED_DAYS_MAX).map((day) => (
        <View key={day.key} accessibilityLabel={day.title}>
          <View className="flex-row items-baseline gap-2 px-0.5 pb-2 pt-3">
            <Text className="text-subhead font-semibold text-label">{day.lead}</Text>
            <Text className="text-footnote text-label-2">{day.weekday}</Text>
          </View>
          <View className="gap-2">
            {bounded(day.items, FEED_DAYS_MAX).map((item) => (
              <ActivityCard key={item.id} item={item} viewerId={viewerId} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function FeedSection({ section, viewerId }: { section: HomeSectionData; viewerId: string | null }) {
  const signedIn = Boolean(viewerId);
  switch (section.kind) {
    case 'posts':
      return <StaffPosts posts={section.posts} />;
    case 'games':
      return (
        <HomeSection title={section.title} href={section.href}>
          <GameShelf label={section.title} games={section.games} signedIn={signedIn} />
        </HomeSection>
      );
    case 'logs':
      return (
        <HomeSection title={section.title}>
          <ActivityDays items={section.items} viewerId={viewerId} />
        </HomeSection>
      );
    case 'playing':
      return (
        <HomeSection title={section.title}>
          <PlayingShelf label={section.title} groups={section.groups} />
        </HomeSection>
      );
    case 'lists':
      return (
        <HomeSection title={section.title} href={section.href}>
          <ListShelf label={section.title} lists={section.lists} />
        </HomeSection>
      );
    case 'people':
      return (
        <HomeSection title={section.title} href={section.href}>
          <Rows items={section.people} render={(person) => <PersonRow person={person} />} />
        </HomeSection>
      );
  }
}

function SectionGap() {
  return <View style={{ height: SECTION_GAP }} />;
}

export function FeedList({ sections, viewerId, header, footer, empty }: { sections: readonly HomeSectionData[]; viewerId: string | null; header?: ReactNode; footer?: ReactNode; empty?: ReactElement }) {
  const render = useCallback(({ item }: { item: HomeSectionData }) => <FeedSection section={item} viewerId={viewerId} />, [viewerId]);
  return <PageList data={sections} renderItem={render} keyExtractor={keyOf} getItemType={sectionType} ItemSeparatorComponent={SectionGap} header={header} footer={footer} ListEmptyComponent={empty} />;
}
