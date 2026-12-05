import { useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Avatar } from './Avatar';
import { Sheet, SheetScrollView } from './Sheet';
import { SwipeTabs } from './SwipeTabs';
import { voteReasonLabel } from './VoteReasonSheet';
import { decorSquare, radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import type { ClubBadge, Game, VoteChoice, VoteParticipant } from '@clube-do-jogo/domain';
import { BadgeMedal, badgeMedalLabel } from '@/features/badges/ClubBadges';
import { useClubBadges } from '@/state/badge-queries';
import { voteChoiceOptions } from './vote-choice-options';
import { gameCoverUrl } from '@/lib/media';

const reasonPreviewLength = 72;
const listHeightRatio = 0.4;

function personLabel(name: string, badge: ClubBadge | undefined): string {
  return badge ? `Ver perfil de ${name}. Selo: ${badgeMedalLabel(badge)}` : `Ver perfil de ${name}`;
}

function OtherReason({ text }: { text: string }) {
  const styles = useStyles();
  const [expanded, setExpanded] = useState(false);
  const long = text.length > reasonPreviewLength;
  return (
    <Text style={styles.personReasonText}>
      {long && !expanded ? `${text.slice(0, reasonPreviewLength).trim()}…` : text}
      {long ? (
        <Text
          onPress={() => setExpanded(value => !value)}
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Ver menos do motivo' : 'Ver mais do motivo'}
          style={styles.personReasonToggle}
        >
          {' '}{expanded ? 'Ver menos' : 'Ver mais'}
        </Text>
      ) : null}
    </Text>
  );
}

export function VoteParticipantsSheet({ visible, game, onClose, profiles, initialChoice }: {
  visible: boolean;
  game: Game | null;
  onClose: () => void;
  profiles: Record<VoteChoice, VoteParticipant[]>;
  initialChoice: VoteChoice;
}) {
  const router = useRouter();
  const colors = useThemeColors();
  const styles = useStyles();
  const { height } = useWindowDimensions();
  const listHeight = Math.round(height * listHeightRatio);
  const [active, setActive] = useState<VoteChoice>(initialChoice);
  const badges = useClubBadges().data;
  const options = voteChoiceOptions.map(option => ({
    value: option.value,
    label: `${option.label} · ${profiles[option.value].length}`,
    icon: option.icon,
    iconRotation: option.rotation,
    accessibilityLabel: option.accessibilityName,
  }));

  function openProfile(personId: string) {
    onClose();
    router.push({ pathname: '/(app)/perfil/[id]', params: { id: personId } });
  }

  return (
    <Sheet visible={visible} title="Escolhas do clube" onClose={onClose}>
      <View style={styles.body}>
        {game ? (
          <View style={styles.subject}>
            <Image source={{ uri: gameCoverUrl(game.image_url) }} style={styles.subjectCover} contentFit="cover" accessibilityLabel={`Capa de ${game.title}`} />
            <View style={styles.subjectInfo}>
              <Text style={styles.subjectTitle} numberOfLines={2}>{game.title}</Text>
              {game.release_year ? <Text style={styles.subjectYear}>{game.release_year}</Text> : null}
            </View>
          </View>
        ) : null}
        <SwipeTabs options={options} value={active} onChange={setActive} accessibilityLabel="Escolhas">
          {choice => (
            <SheetScrollView style={{ height: listHeight }} contentContainerStyle={styles.listContent}>
              {profiles[choice].length === 0 ? (
                <Text style={styles.emptyText}>Ninguém escolheu esta opção.</Text>
              ) : (
                profiles[choice].map(person => (
                  <Pressable
                    key={person.id}
                    onPress={() => openProfile(person.id)}
                    accessibilityRole="button"
                    accessibilityLabel={personLabel(person.name || 'Membro', badges?.[person.id]?.[0])}
                    style={({ pressed }) => [styles.personRow, pressed && styles.personRowPressed]}
                  >
                    <Avatar uri={person.avatar_url} crop={person.avatar_crop} name={person.name} size={44} />
                    <View style={styles.personInfo}>
                      <View style={styles.personNameRow}>
                        <Text style={styles.personName} numberOfLines={1}>{person.name || 'Membro'}</Text>
                        <BadgeMedal userId={person.id} />
                      </View>
                      {choice === 'would_not_play' ? (
                        <>
                          <Text style={styles.personReason}>{voteReasonLabel(person.reason)}</Text>
                          {person.reason === 'other' && person.reasonText ? (
                            <OtherReason text={person.reasonText} />
                          ) : null}
                        </>
                      ) : null}
                    </View>
                    <Ionicons name="arrow-up-outline" size={16} color={colors.zinc500} style={styles.personArrow} />
                  </Pressable>
                ))
              )}
            </SheetScrollView>
          )}
        </SwipeTabs>
      </View>
    </Sheet>
  );
}

const useStyles = themedStyles((colors, { decor }) => ({
  body: { padding: spacing.lg, gap: spacing.md },
  subject: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  subjectCover: { width: 48, height: 64, borderRadius: radii.sm, backgroundColor: colors.zinc900, ...decorSquare(decor) },
  subjectInfo: { flex: 1, minWidth: 0, gap: 2 },
  subjectTitle: { ...typography.h3, color: colors.foreground },
  subjectYear: { ...typography.small, color: colors.zinc400 },
  listContent: { gap: spacing.sm },
  emptyText: { ...typography.small, color: colors.zinc500, textAlign: 'center', paddingVertical: spacing.xxl },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    padding: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairlineSoft,
    backgroundColor: colors.surfaceSofter,
  },
  personRowPressed: { opacity: 0.8 },
  personInfo: { flex: 1, minWidth: 0, gap: 2 },
  personName: { ...typography.h3, fontSize: 13, color: colors.foreground, flexShrink: 1 },
  personNameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  personReason: { fontSize: 10, fontWeight: '700', color: colors.red300 },
  personReasonText: { fontSize: 11, color: colors.zinc500, lineHeight: 15 },
  personReasonToggle: { fontWeight: '800', color: colors.violet300 },
  personArrow: { transform: [{ rotate: '45deg' }] },
}));
