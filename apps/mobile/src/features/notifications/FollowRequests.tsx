import { Alert, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { FollowRequest } from '@clube-do-jogo/data';
import { followRequestLabels } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { ButtonPair } from '@/components/Button';
import { useAnswerFollowRequest } from '@/state/follow-queries';
import { decorSquare, pressedStyle, radii, spacing, themedStyles, typography } from '@/theme';

export function FollowRequests({ requests }: { requests: readonly FollowRequest[] }) {
  const styles = useStyles();
  const { push } = useRouter();
  const { mutate } = useAnswerFollowRequest();
  if (!requests.length) return null;
  const answer = (requesterId: string, accept: boolean) =>
    mutate({ requesterId, accept }, { onError: () => Alert.alert('Não foi possível responder', 'Tente novamente em instantes.') });
  return (
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">{followRequestLabels.title}</Text>
      {requests.map(person => (
        <View key={person.id} style={styles.card}>
          <Pressable
            onPress={() => push({ pathname: '/(app)/perfil/[id]', params: { id: person.id } })}
            accessibilityRole="link"
            accessibilityLabel={`Perfil de ${person.name}`}
            style={pressedStyle(styles.person)}
          >
            <Avatar uri={person.avatar_url} crop={person.avatar_crop} name={person.name} size={44} />
            <View style={styles.text}>
              <Text style={styles.name} numberOfLines={1}>{person.name}</Text>
              {person.bio ? <Text style={styles.bio} numberOfLines={1}>{person.bio}</Text> : null}
            </View>
          </Pressable>
          <ButtonPair
            negative={{ label: followRequestLabels.refuse, accessibilityLabel: `${followRequestLabels.refuse} pedido de ${person.name}`, onPress: () => answer(person.id, false) }}
            positive={{ label: followRequestLabels.accept, accessibilityLabel: `${followRequestLabels.accept} pedido de ${person.name}`, onPress: () => answer(person.id, true) }}
          />
        </View>
      ))}
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  section: { gap: spacing.sm, marginBottom: spacing.md },
  heading: { ...typography.h3, color: colors.foreground },
  card: { gap: spacing.md, borderRadius: radii.lg, backgroundColor: colors.card, padding: spacing.md, ...decorSquare(decor) },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.foreground },
  bio: { fontSize: 13, lineHeight: 17, color: colors.zinc400 },
}));
