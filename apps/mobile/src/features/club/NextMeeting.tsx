import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RSVP_LABELS, dayKey, formatDayMonth, formatTime, type ClubMeetingSummary, type RsvpStatus } from '@clube-do-jogo/domain';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { SheetRow } from '@/components/SheetRow';
import { useApp } from '@/state/app-provider';
import { useMeetingAnswer } from '@/state/club-queries';
import { decorOutline, pressedStyle, radii, spacing, themedStyles, useThemeColors, type ThemeColors } from '@/theme';
import { shareMeeting } from './share-meeting';

type AnswerLook = { icon: keyof typeof Ionicons.glyphMap; accent: (colors: ThemeColors) => string; ink: (colors: ThemeColors) => string };

const ANSWERS: readonly RsvpStatus[] = ['not_going', 'maybe', 'going'];

const looks: Record<RsvpStatus, AnswerLook> = {
  not_going: { icon: 'close-circle', accent: colors => colors.red400, ink: colors => colors.red300 },
  maybe: { icon: 'help-circle', accent: colors => colors.amber400, ink: colors => colors.amber300 },
  going: { icon: 'checkmark-circle', accent: colors => colors.emerald400, ink: colors => colors.emerald300 },
};

export function NextMeeting({ meeting }: { meeting: ClubMeetingSummary }) {
  const colors = useThemeColors();
  const styles = useStyles();
  const { club } = useApp();
  const [day, month] = meeting.starts_at ? formatDayMonth(dayKey(meeting.starts_at)).split(' ') : ['?', ''];
  return (
    <View style={styles.meeting}>
      <View style={styles.summary}>
        <View style={styles.date}>
          {month ? <Text style={styles.month}>{month}</Text> : null}
          <Text style={styles.day}>{day}</Text>
        </View>
        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={2}>{meeting.label || meeting.title || 'Encontro'}</Text>
          <View style={styles.pieces}>
            <Piece icon="time-outline" label={meeting.starts_at ? formatTime(meeting.starts_at) : 'Data em votação'} />
            {meeting.location_name || meeting.mode === 'online' ? (
              <Piece icon={meeting.mode === 'online' ? 'videocam-outline' : 'location-outline'} label={meeting.location_name || 'Online'} />
            ) : null}
            {meeting.counts.going ? <Piece icon="people-outline" label={`${meeting.counts.going} ${meeting.counts.going === 1 ? 'vai' : 'vão'}`} /> : null}
          </View>
        </View>
        {club ? (
          <Pressable
            onPress={() => void shareMeeting(club.slug, meeting.id)}
            accessibilityRole="button"
            accessibilityLabel="Compartilhar encontro"
            style={pressedStyle(styles.share)}
          >
            <Ionicons name="share-social-outline" size={20} color={colors.zinc300} />
          </Pressable>
        ) : null}
      </View>
      {meeting.status === 'scheduled' ? <MyAnswer meeting={meeting} colors={colors} /> : null}
    </View>
  );
}

function Piece({ icon, label }: { icon: keyof typeof Ionicons.glyphMap; label: string }) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <View style={styles.piece}>
      <Ionicons name={icon} size={15} color={colors.zinc400} />
      <Text style={styles.pieceLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function MyAnswer({ meeting, colors }: { meeting: ClubMeetingSummary; colors: ThemeColors }) {
  const styles = useStyles();
  const answer = useMeetingAnswer();
  const [choosing, setChoosing] = useState(false);
  const current = meeting.my_rsvp;

  function choose(status: RsvpStatus) {
    setChoosing(false);
    if (status !== current) answer.mutate({ meetingId: meeting.id, status });
  }

  return (
    <>
      {current ? (
        <Pressable
          onPress={() => setChoosing(true)}
          accessibilityRole="button"
          accessibilityLabel={`Sua resposta: ${RSVP_LABELS[current]}. Alterar`}
          style={pressedStyle(styles.answer, {
            backgroundColor: `${looks[current].accent(colors)}24`,
            borderColor: `${looks[current].accent(colors)}4d`,
          })}
        >
          <Ionicons name={looks[current].icon} size={20} color={looks[current].ink(colors)} />
          <Text style={[styles.answerLabel, { color: looks[current].ink(colors) }]}>{RSVP_LABELS[current]}</Text>
          <Text style={styles.change}>Alterar</Text>
          <Ionicons name="chevron-expand" size={14} color={colors.zinc300} />
        </Pressable>
      ) : (
        <View style={styles.choices}>
          {ANSWERS.map(status => (
            <Pressable key={status} onPress={() => choose(status)} accessibilityRole="button" style={pressedStyle(styles.choice)}>
              <Ionicons name={looks[status].icon} size={18} color={looks[status].accent(colors)} />
              <Text style={styles.choiceLabel} numberOfLines={1}>{RSVP_LABELS[status]}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {answer.error ? <Text style={styles.error} accessibilityRole="alert">{answer.error.message}</Text> : null}
      <Sheet visible={choosing} title="Sua resposta" onClose={() => setChoosing(false)}>
        <SheetScrollView contentContainerStyle={styles.menu}>
          {ANSWERS.map(status => (
            <SheetRow
              key={status}
              icon={looks[status].icon}
              iconColor={looks[status].accent(colors)}
              label={RSVP_LABELS[status]}
              selected={status === current}
              onPress={() => choose(status)}
            />
          ))}
        </SheetScrollView>
      </Sheet>
    </>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  meeting: { gap: spacing.md },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  date: { width: 52, height: 52, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceDeep },
  month: { fontSize: 12, lineHeight: 14, fontWeight: '700', color: colors.violet300 },
  day: { fontSize: 20, lineHeight: 24, fontWeight: '800', color: colors.foreground },
  share: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, minWidth: 0, gap: spacing.xs },
  title: { fontSize: 16, fontWeight: '700', color: colors.foreground },
  pieces: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.xs },
  piece: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, maxWidth: '100%' },
  pieceLabel: { flexShrink: 1, fontSize: 14, color: colors.zinc300 },
  answer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 48, paddingHorizontal: spacing.md, borderRadius: radii.md, borderWidth: 1 },
  answerLabel: { flex: 1, fontSize: 16, fontWeight: '700' },
  change: { fontSize: 14, fontWeight: '600', color: colors.zinc300 },
  choices: { flexDirection: 'row', gap: spacing.sm },
  choice: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairlineSoft,
    backgroundColor: colors.surfaceDeep,
    ...decorOutline(decor),
  },
  choiceLabel: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: colors.foreground },
  menu: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  error: { fontSize: 13, color: colors.red300 },
}));
