import type { ReactElement } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FlatList } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import { followActionLabel, followLabels, isFollowActive, personFollowState, type CommunityList, type CommunityPerson } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { GameCard, type GameItem } from '@/components/GameCard';
import { useGameHandlers } from '@/components/GameCollection';
import { ListCard } from '@/features/diary/ListCard';
import type { ListSummary } from '@/state/diary-queries';
import { pressedStyle, radii, spacing, themedStyles } from '@/theme';
import { HomeSection, useShelfCardWidth } from './HomeSection';
import type { SearchTarget } from './home-rows';

function Shelf<T>({ data, keyOf, render }: { data: readonly T[]; keyOf: (item: T) => string; render: (item: T) => ReactElement }) {
  const styles = useStyles();
  return (
    <FlatList
      horizontal
      data={data}
      keyExtractor={keyOf}
      renderItem={({ item }) => render(item)}
      initialNumToRender={4}
      windowSize={3}
      showsHorizontalScrollIndicator={false}
      style={styles.shelf}
      contentContainerStyle={styles.shelfContent}
    />
  );
}

export function GamesShelf({ title, items, target }: { title: string; items: GameItem[]; target?: SearchTarget }) {
  const width = useShelfCardWidth();
  const { onPress } = useGameHandlers();
  return (
    <HomeSection title={title} target={target}>
      <Shelf
        data={items}
        keyOf={item => item.key ?? item.game.id}
        render={({ game, note }) => <GameCard game={game} note={note} width={width} onPress={onPress} />}
      />
    </HomeSection>
  );
}

function listSummary({ list, user, created_at }: CommunityList): ListSummary {
  return {
    ...list,
    owner_id: user.id,
    created_at,
    updated_at: created_at,
    covers: list.covers.map(({ game_id, title, image_url }) => ({ id: game_id, title, image_url })),
  };
}

export function ListsShelf({ title, lists }: { title: string; lists: CommunityList[] }) {
  const styles = useStyles();
  return (
    <HomeSection title={title} target={{ em: 'listas' }}>
      <Shelf
        data={lists}
        keyOf={item => item.id}
        render={item => (
          <View style={styles.list}>
            <ListCard list={listSummary(item)} />
            <PersonLink person={item.user} />
          </View>
        )}
      />
    </HomeSection>
  );
}

function PersonLink({ person }: { person: CommunityList['user'] }) {
  const styles = useStyles();
  const { push } = useRouter();
  return (
    <Pressable
      onPress={() => push({ pathname: '/(app)/perfil/[id]', params: { id: person.id } })}
      accessibilityRole="link"
      accessibilityLabel={`Perfil de ${person.name}`}
      style={pressedStyle(styles.owner)}
    >
      <Avatar uri={person.avatar_url} crop={person.avatar_crop} name={person.name} size={24} />
      <Text style={styles.ownerName} numberOfLines={1}>{person.name}</Text>
    </Pressable>
  );
}

export function PeopleShelf({ people, onFollow }: { people: CommunityPerson[]; onFollow: (person: CommunityPerson) => void }) {
  const styles = useStyles();
  const { push } = useRouter();
  return (
    <HomeSection title="Pessoas para seguir" target={{ em: 'pessoas' }}>
      <Shelf
        data={people}
        keyOf={person => person.id}
        render={person => (
          <View style={styles.person}>
            <Pressable
              onPress={() => push({ pathname: '/(app)/perfil/[id]', params: { id: person.id } })}
              accessibilityRole="link"
              accessibilityLabel={`Perfil de ${person.name}`}
              style={pressedStyle(styles.personLink)}
            >
              <Avatar uri={person.avatar_url} crop={person.avatar_crop} name={person.name} size={64} />
              <Text style={styles.personName} numberOfLines={1}>{person.name}</Text>
            </Pressable>
            {person.is_self ? null : (
              <Button
                label={followLabels[personFollowState(person)]}
                variant={isFollowActive(personFollowState(person)) ? 'secondary' : 'primary'}
                accessibilityLabel={followActionLabel(personFollowState(person), person.name)}
                onPress={() => onFollow(person)}
              />
            )}
          </View>
        )}
      />
    </HomeSection>
  );
}

const useStyles = themedStyles(colors => ({
  shelf: { marginHorizontal: -spacing.lg, flexGrow: 0 },
  shelfContent: { paddingHorizontal: spacing.lg, gap: spacing.md },
  list: { width: 230 },
  owner: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs },
  ownerName: { flexShrink: 1, fontSize: 13, color: colors.zinc300 },
  person: { width: 152, gap: spacing.md, padding: spacing.md, borderRadius: radii.lg, backgroundColor: colors.card },
  personLink: { alignItems: 'center', gap: spacing.sm },
  personName: { maxWidth: '100%', fontSize: 15, fontWeight: '700', color: colors.foreground },
}));
