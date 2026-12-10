import { Fragment } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { personDetail, type CommunityList, type CommunityPerson, type HomeSection as HomeSectionData, type StaffPostCard } from '@clube-do-jogo/domain';
import { GameCard } from '@/components/GameCard';
import { go } from '@/lib/nav';
import { Press, Text } from '@/ui/base';
import { Avatar, Poster } from '@/ui/media';
import { ActivityCard, ListPreview } from './ActivityCard';
import { HomeSection, Shelf } from './parts';

function useCardWidth() {
  const { width } = useWindowDimensions();
  return Math.min(280, width * 0.78);
}

function StaffPosts({ posts }: { posts: readonly StaffPostCard[] }) {
  const { width: screen } = useWindowDimensions();
  const card = useCardWidth();
  const single = posts.length === 1;
  const width = single ? Math.min(screen - 32, 576) : card;
  return (
    <Shelf label="Novidades da equipe">
      {posts.map((post) => (
        <Press key={post.id} feedback="scale" label={post.title} onPress={() => go(`/novidades/${post.id}`)} className="overflow-hidden rounded-card bg-surface-card" style={{ width }}>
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
        </Press>
      ))}
    </Shelf>
  );
}

function ListShelf({ label, lists }: { label: string; lists: readonly CommunityList[] }) {
  const width = useCardWidth();
  return (
    <Shelf label={label}>
      {lists.map((item) => (
        <View key={item.id} className="overflow-hidden rounded-card bg-surface-card" style={{ width }}>
          <ListPreview list={item.list} owner={item.user.name} width={Math.min(256, width - 24)} />
        </View>
      ))}
    </Shelf>
  );
}

function PersonRow({ person }: { person: CommunityPerson }) {
  const detail = personDetail(person);
  return (
    <Press feedback="row" label={person.name} onPress={() => go(`/perfil/${person.id}`)} className="min-h-16 flex-row items-center gap-3 px-4 py-2">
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

function Rows<T>({ items, render }: { items: readonly T[]; render: (item: T) => React.ReactNode }) {
  return (
    <View className="overflow-hidden rounded-card bg-surface-card">
      {items.map((item, index) => (
        <Fragment key={index}>
          {index > 0 ? <View className="h-hairline bg-separator" /> : null}
          {render(item)}
        </Fragment>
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
          <Shelf label={section.title}>
            {section.games.map(({ key, game, meta }) => (
              <View key={key} className="w-[6.25rem] pt-1">
                <GameCard game={{ id: game.id, title: game.title, image_url: game.image_url, release_year: game.release_year ?? null, platforms: null }} signedIn={signedIn} meta={meta ?? undefined} more={false} />
              </View>
            ))}
          </Shelf>
        </HomeSection>
      );
    case 'logs':
      return (
        <HomeSection title={section.title}>
          <Rows items={section.items} render={(item) => <ActivityCard item={item} viewerId={viewerId} />} />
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

export function FeedSections({ sections, viewerId }: { sections: readonly HomeSectionData[]; viewerId: string | null }) {
  return (
    <View className="gap-5">
      {sections.map((section) => (
        <FeedSection key={section.key} section={section} viewerId={viewerId} />
      ))}
    </View>
  );
}
