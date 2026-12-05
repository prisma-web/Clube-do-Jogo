import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { FollowedRegistro } from '@clube-do-jogo/data';
import { GAME_STATUS_LABELS, registroDateLabel, spokenRating, todayISO, type GameLog } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { pressedStyle, spacing, themedStyles, useThemeColors } from '@/theme';
import { Stars } from './Rating';
import { registroDetail } from './registro-core';

export function RegistroRow({ registro, separated, onPress }: { registro: GameLog; separated?: boolean; onPress: () => void }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const [scale] = useRatingScale();
  const date = registroDateLabel(registro, todayISO());
  const detail = registroDetail(registro);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[date, detail, registro.rating && spokenRating(registro.rating, scale)].filter(Boolean).join(', ')}
      style={pressedStyle(styles.row, separated && styles.separated)}
    >
      <View style={styles.text}>
        <Text style={styles.date} numberOfLines={1}>{date}</Text>
        {detail ? <Text style={styles.detail} numberOfLines={1}>{detail}</Text> : null}
      </View>
      <Stars rating={registro.rating} />
      <Ionicons name="chevron-forward" size={16} color={colors.zinc600} />
    </Pressable>
  );
}

export function FollowedRegistroRow({ followed: { user, registro }, separated, onPress }: { followed: FollowedRegistro; separated?: boolean; onPress: () => void }) {
  const styles = useStyles();
  const [scale] = useRatingScale();
  const status = registro.status_after && GAME_STATUS_LABELS[registro.status_after];
  const review = registro.review && (registro.spoiler ? 'Resenha com spoilers' : `“${registro.review}”`);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={[user.name, status, review, registro.rating && spokenRating(registro.rating, scale)].filter(Boolean).join(', ')}
      style={pressedStyle(styles.row, separated && styles.separated)}
    >
      <Avatar uri={user.avatar_url} crop={user.avatar_crop} name={user.name} size={36} />
      <View style={styles.text}>
        <Text style={styles.date} numberOfLines={1}>{user.name}</Text>
        <Text style={styles.detail} numberOfLines={review ? 2 : 1}>{review || status}</Text>
      </View>
      <Stars rating={registro.rating} />
    </Pressable>
  );
}

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  separated: { borderTopWidth: 1, borderTopColor: colors.hairline },
  text: { flex: 1, minWidth: 0, gap: 2 },
  date: { fontSize: 15, fontWeight: '600', color: colors.foreground },
  detail: { fontSize: 13, color: colors.zinc400 },
}));
