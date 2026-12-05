import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { countGames, followActionLabel, followLabels, isFollowActive, personDetail, type CommunityList, type CommunityPerson } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { GameCoverImage } from '@/components/GameCoverImage';
import { useFollowPerson } from '@/state/search-queries';
import { pressedStyle, radii, spacing, themedStyles } from '@/theme';

export const PersonRow = memo(function PersonRow({ person }: { person: CommunityPerson }) {
  const styles = useStyles();
  const { push } = useRouter();
  const { state, toggle, pending, failed } = useFollowPerson(person);
  const detail = failed ? 'Não foi possível salvar. Tente de novo.' : personDetail(person);
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => push({ pathname: '/(app)/perfil/[id]', params: { id: person.id } })}
        accessibilityRole="button"
        accessibilityLabel={`Perfil de ${person.name}`}
        style={pressedStyle(styles.details)}
      >
        <Avatar uri={person.avatar_url} crop={person.avatar_crop} name={person.name} size={48} />
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>{person.name}</Text>
          {detail ? <Text style={[styles.detail, failed && styles.failed]} numberOfLines={1}>{detail}</Text> : null}
        </View>
      </Pressable>
      {person.is_self ? null : (
        <Button
          label={followLabels[state]}
          variant={isFollowActive(state) ? 'secondary' : 'primary'}
          onPress={pending ? () => undefined : toggle}
          accessibilityLabel={followActionLabel(state, person.name)}
          style={styles.follow}
        />
      )}
    </View>
  );
});

export const CommunityListRow = memo(function CommunityListRow({ item }: { item: CommunityList }) {
  const styles = useStyles();
  const { push } = useRouter();
  const { list, user } = item;
  return (
    <View style={styles.row}>
      <View style={styles.covers}>
        {list.covers.slice(0, 3).map((game, index) => (
          <GameCoverImage
            key={game.game_id}
            game={{ id: game.game_id, title: game.title, image_url: game.image_url }}
            arrival
            style={[styles.cover, { left: index * COVER_STEP, zIndex: 3 - index }]}
          />
        ))}
      </View>
      <Pressable
        onPress={() => push({ pathname: '/(app)/listas/[id]', params: { id: list.id } })}
        accessibilityRole="button"
        accessibilityLabel={`${list.title}, lista de ${user.name}, ${countGames(list.item_count)}`}
        style={pressedStyle(styles.listLink)}
      >
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={2}>{list.title}</Text>
          <Text style={styles.detail} numberOfLines={1}>{countGames(list.item_count)}, por {user.name}</Text>
        </View>
      </Pressable>
    </View>
  );
});

const COVER_WIDTH = 48;
const COVER_STEP = 22;

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 80, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.hairline },
  details: { flex: 1, minWidth: 0, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, minWidth: 0, gap: 2 },
  listLink: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center' },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.foreground },
  detail: { fontSize: 13, lineHeight: 17, color: colors.zinc400 },
  failed: { color: colors.red300 },
  follow: { height: 44, minWidth: 104 },
  covers: { width: COVER_WIDTH + COVER_STEP * 2, height: 64 },
  cover: { position: 'absolute', top: 0, width: COVER_WIDTH, height: 64, borderRadius: radii.sm, borderWidth: 2, borderColor: colors.card, backgroundColor: colors.zinc900 },
}));
