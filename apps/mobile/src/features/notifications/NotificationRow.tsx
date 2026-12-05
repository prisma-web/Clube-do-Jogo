import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import type { NotificationEntry } from '@clube-do-jogo/data';
import { dayKey, formatAgo, formatDayMonth, formatTime, notificationCard, type NotificationKind } from '@clube-do-jogo/domain';
import { Avatar } from '@/components/Avatar';
import { GameCoverImage } from '@/components/GameCoverImage';
import { gameCoverUrl } from '@/lib/media';
import { decorSquare, pressedStyle, radii, spacing, themedStyles, useThemeColors } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

const LEAD = 44;
const ICONS: Partial<Record<NotificationKind, IconName>> = {
  meeting_proposed: 'calendar-outline',
  meeting_created: 'calendar-outline',
  meeting_scheduled: 'calendar-outline',
  meeting_changed: 'calendar-outline',
  meeting_cancelled: 'calendar-clear-outline',
  meeting_rsvp_reminder: 'notifications-outline',
  meeting_reminder: 'notifications-outline',
  message_reply: 'return-up-back-outline',
  message_mention: 'at-outline',
  message_new: 'chatbubble-outline',
  cycle_started: 'game-controller-outline',
  invite_accepted: 'person-add-outline',
  follow_accepted: 'person-add-outline',
  votes_revealed: 'eye-outline',
  ranking_leader: 'trophy-outline',
  vote_threshold: 'trophy-outline',
};
const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'America/Fortaleza' });

export function NotificationRow({ notification, showClub, onPress }: {
  notification: NotificationEntry;
  showClub: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const card = notificationCard(notification);
  const unread = !notification.read_at;
  const club = showClub ? notification.payload.club_name : null;
  const gameId = !card.startsAt && notification.cover ? notification.payload.game_id : null;
  return (
    <View style={[styles.row, unread && styles.rowUnread]}>
      {gameId ? (
        <GameCoverImage game={{ id: gameId, title: notification.payload.game_title ?? card.title, image_url: notification.cover ?? null }} style={styles.cover} />
      ) : null}
      <Pressable onPress={onPress} accessibilityRole="button" style={pressedStyle(styles.body)}>
        {gameId ? null : <Leading notification={notification} startsAt={card.startsAt} />}
        <View style={styles.text}>
          <View style={styles.heading}>
            <Text style={[styles.title, unread && styles.titleUnread]}>{card.title}</Text>
            <Text style={styles.when}>{formatAgo(notification.created_at)}</Text>
            {unread ? <View style={styles.dot} accessible accessibilityLabel="Não lida" /> : null}
          </View>
          {card.subject ? <Text style={styles.subject}>{card.subject}</Text> : null}
          {card.startsAt ? <Fact icon="time-outline" text={`${weekday.format(new Date(card.startsAt)).replace('.', '')}, ${formatTime(card.startsAt)}`} /> : null}
          {card.place ? <Fact icon="location-outline" text={card.place} /> : null}
          {card.quote ? <Text style={styles.quote} numberOfLines={3}>{card.quote}</Text> : null}
          {club ? <Text style={styles.club} numberOfLines={1}>{club}</Text> : null}
        </View>
      </Pressable>
    </View>
  );
}

function Fact({ icon, text }: { icon: IconName; text: string }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={15} color={colors.zinc400} style={styles.factIcon} />
      <Text style={styles.factText}>{text}</Text>
    </View>
  );
}

function Leading({ notification, startsAt }: { notification: NotificationEntry; startsAt: string | null }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { kind, actor, cover, payload } = notification;
  if (startsAt) {
    const [day, month] = formatDayMonth(dayKey(startsAt)).split(' ');
    return (
      <View style={styles.tile}>
        <Text style={styles.day}>{day}</Text>
        <Text style={styles.month}>{month}</Text>
      </View>
    );
  }
  if (cover) return <Image source={{ uri: gameCoverUrl(cover) }} style={styles.cover} contentFit="cover" />;
  if (actor && (kind.startsWith('message_') || kind === 'invite_accepted' || kind === 'follow_accepted')) {
    return <Avatar uri={actor.avatar_url} crop={actor.avatar_crop} name={payload.actor_name} size={LEAD} />;
  }
  return (
    <View style={[styles.tile, styles.icon]}>
      <Ionicons name={ICONS[kind] ?? 'notifications-outline'} size={22} color={colors.zinc300} />
    </View>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radii.lg, backgroundColor: colors.card, padding: spacing.md, ...decorSquare(decor) },
  rowUnread: { backgroundColor: colors.surfaceSoft },
  body: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tile: { width: LEAD, height: LEAD, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.selected, ...decorSquare(decor) },
  icon: { borderRadius: radii.full },
  day: { fontSize: 18, lineHeight: 20, fontWeight: '800', color: colors.foreground, fontVariant: ['tabular-nums'] },
  month: { fontSize: 12, lineHeight: 14, color: colors.zinc300 },
  cover: { width: LEAD, height: 58, borderRadius: radii.sm, backgroundColor: colors.zinc900 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.zinc300 },
  titleUnread: { color: colors.foreground, fontWeight: '700' },
  when: { fontSize: 12, color: colors.zinc400 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.violet400 },
  subject: { fontSize: 14, lineHeight: 19, color: colors.foreground },
  quote: { fontSize: 14, lineHeight: 19, color: colors.zinc300 },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  factIcon: { marginTop: 2 },
  factText: { flex: 1, fontSize: 14, lineHeight: 19, color: colors.zinc300 },
  club: { fontSize: 12, lineHeight: 16, color: colors.zinc400 },
}));
