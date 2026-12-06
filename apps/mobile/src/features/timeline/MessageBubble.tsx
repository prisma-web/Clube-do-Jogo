import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatTime, type AvatarCrop } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { radii, spacing, themedStyles } from '@/theme';
import { ownBubbleColor } from './bubble-tint';

export interface MessageAuthor {
  name?: string | null;
  avatar_url?: string | null;
  avatar_crop?: Partial<AvatarCrop> | null;
}

export function MessageBubble({ mine, first, author, badge, quote, body, veil, tag, time, lines, reactions, onPress, onAuthor, testID }: {
  mine: boolean;
  first: boolean;
  author?: MessageAuthor | null;
  badge?: ReactNode;
  quote?: { name: string; text: string } | null;
  body: string;
  veil?: ReactNode;
  tag?: string | null;
  time: string;
  lines?: number;
  reactions?: ReactNode;
  onPress?: () => void;
  onAuthor?: () => void;
  testID?: string;
}) {
  const styles = useStyles();
  const clock = formatTime(time);
  const clipped = Boolean(lines);
  const name = author?.name || 'Membro';
  return (
    <View style={[styles.row, mine && styles.rowMine, first ? styles.firstOfGroup : styles.sameGroup]}>
      {mine ? null : (
        <View style={styles.gutter}>
          {first ? (
            <Pressable onPress={onAuthor} disabled={!onAuthor} hitSlop={6} accessibilityRole={onAuthor ? 'button' : undefined} accessibilityLabel={`Perfil de ${name}`}>
              <Avatar uri={author?.avatar_url} crop={author?.avatar_crop} name={author?.name} size={AVATAR} />
            </Pressable>
          ) : null}
        </View>
      )}
      <View style={[styles.column, mine && styles.columnMine]}>
        <Pressable
          onPress={onPress}
          onLongPress={onPress}
          disabled={!onPress}
          accessible={!veil}
          accessibilityHint={onPress ? 'Abre as ações da mensagem' : undefined}
          style={({ pressed }) => [styles.bubble, mine ? styles.mine : styles.theirs, first && (mine ? styles.tailMine : styles.tailTheirs), pressed && styles.pressed]}
        >
          {first && !mine ? (
            <View style={styles.heading}>
              <Text style={styles.name} numberOfLines={1}>{name}</Text>
              {badge}
            </View>
          ) : null}
          {quote ? (
            <View style={styles.quote}>
              <Text style={styles.quoteName} numberOfLines={1}>{quote.name}</Text>
              <Text style={styles.quoteText} numberOfLines={2}>{quote.text}</Text>
            </View>
          ) : null}
          {veil}
          {veil ? <Text style={styles.timeBelow}>{clock}</Text> : (
            <>
              <Text style={styles.body} numberOfLines={lines} testID={testID}>
                {body}
                {clipped ? null : <Text style={styles.timeRoom}>{` \u00a0\u00a0${clock}`}</Text>}
              </Text>
              {tag ? <Text style={styles.tag}>{tag}</Text> : null}
              <Text style={clipped ? styles.timeBelow : styles.time} accessibilityElementsHidden={!clipped} importantForAccessibility={clipped ? 'auto' : 'no'}>{clock}</Text>
            </>
          )}
        </Pressable>
        {reactions}
      </View>
    </View>
  );
}

const AVATAR = 32;
const TAIL = 4;

const useStyles = themedStyles(colors => ({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  rowMine: { justifyContent: 'flex-end' },
  firstOfGroup: { marginTop: 12 },
  sameGroup: { marginTop: 2 },
  gutter: { width: AVATAR },
  column: { flexShrink: 1, maxWidth: '80%', alignItems: 'flex-start' },
  columnMine: { alignItems: 'flex-end' },
  bubble: { borderRadius: radii.lg, paddingHorizontal: 12, paddingVertical: 8 },
  theirs: { backgroundColor: colors.bubble },
  mine: { backgroundColor: ownBubbleColor(colors) },
  tailMine: { borderTopRightRadius: TAIL },
  tailTheirs: { borderTopLeftRadius: TAIL },
  pressed: { opacity: 0.85 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 1 },
  name: { flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.violet300 },
  quote: { marginTop: 2, marginBottom: 6, borderRadius: radii.sm, backgroundColor: colors.surfaceDeep, paddingHorizontal: 10, paddingVertical: 6 },
  quoteName: { fontSize: 13, lineHeight: 17, fontWeight: '700', color: colors.foreground },
  quoteText: { fontSize: 13, lineHeight: 17, color: colors.foreground },
  body: { fontSize: 16, lineHeight: 21, color: colors.foreground },
  timeRoom: { fontSize: 11, color: 'rgba(0, 0, 0, 0.01)' },
  time: { position: 'absolute', right: 12, bottom: 6, fontSize: 11, lineHeight: 14, color: colors.zinc300, fontVariant: ['tabular-nums'] },
  timeBelow: { alignSelf: 'flex-end', marginTop: 2, fontSize: 11, lineHeight: 14, color: colors.zinc300 },
  tag: { fontSize: 12, lineHeight: 16, marginRight: 40, color: colors.foreground },
}));
