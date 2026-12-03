import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { shouldHideReview } from '@clube-do-jogo/domain';
import { GameListRow } from '@/components/GameListRow';
import { useGameHandlers } from '@/components/GameCollection';
import { Stars } from '@/features/diary/Stars';
import { useApp } from '@/state/app-provider';
import type { DiaryEntry } from '@/state/diary-queries';
import { pressedStyle, spacing, themedStyles, useThemeColors } from '@/theme';

export function ReviewCard({ entry }: { entry: DiaryEntry }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { userId } = useApp();
  const { onPress } = useGameHandlers();
  const [open, setOpen] = useState(false);
  const hidden = !open && shouldHideReview(entry, userId);
  return (
    <View>
      <GameListRow
        game={entry.game}
        onPress={onPress}
        meta={
          <View style={styles.marks}>
            <Stars rating={entry.rating} size={12} />
            {entry.liked ? <Ionicons name="heart" size={12} color={colors.pink400} /> : null}
          </View>
        }
      />
      <Pressable
        onPress={() => setOpen(value => !value)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={pressedStyle(styles.body)}
      >
        {hidden
          ? <Text style={styles.spoiler}>Contém spoilers. Toque para ler.</Text>
          : <Text style={styles.review} numberOfLines={open ? undefined : 4}>{entry.review}</Text>}
      </Pressable>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  marks: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 14 },
  body: { minHeight: 44, paddingVertical: spacing.md },
  review: { fontSize: 15, lineHeight: 22, color: colors.zinc300 },
  spoiler: { fontSize: 15, lineHeight: 22, color: colors.zinc400 },
}));
