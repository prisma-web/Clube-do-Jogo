import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Avatar } from './Avatar';
import { Sheet } from './Sheet';
import { voteReasonLabel } from './VoteReasonSheet';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import type { ClubBadge, VoteChoice, VoteParticipant } from '@clube-do-jogo/domain';
import { BadgeMedal, badgeMedalLabel } from '@/features/badges/ClubBadges';
import { useClubBadges } from '@/state/badge-queries';
import { voteChoiceOptions } from './vote-choice-options';

const reasonPreviewLength = 72;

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

export function VoteParticipantsSheet({ visible, onClose, profiles, initialChoice }: {
  visible: boolean;
  onClose: () => void;
  profiles: Record<VoteChoice, VoteParticipant[]>;
  initialChoice: VoteChoice;
}) {
  const router = useRouter();
  const colors = useThemeColors();
  const styles = useStyles();
  const [active, setActive] = useState<VoteChoice>(initialChoice);
  const badges = useClubBadges().data;
  const people = profiles[active];

  function openProfile(personId: string) {
    onClose();
    router.push({ pathname: '/(app)/perfil/[id]', params: { id: personId } });
  }

  return (
    <Sheet visible={visible} title="Escolhas do clube" onClose={onClose}>
      <View style={styles.body}>
        <View style={styles.tabs}>
          {voteChoiceOptions.map(option => {
            const selected = active === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => setActive(option.value)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={option.accessibilityName}
                style={[styles.tab, selected && styles.tabSelected]}
              >
                <Ionicons name={option.icon} size={14} color={selected ? colors.violet300 : colors.zinc500} />
                <Text style={[styles.tabLabel, selected && styles.tabLabelSelected]}>
                  {option.label} · {profiles[option.value].length}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {people.length === 0 ? (
            <Text style={styles.emptyText}>Ninguém escolheu esta opção.</Text>
          ) : (
            people.map(person => (
              <Pressable
                key={person.id}
                onPress={() => openProfile(person.id)}
                accessibilityRole="button"
                accessibilityLabel={personLabel(person.name || 'Membro', badges?.[person.id]?.[0])}
                style={styles.personRow}
              >
                <Avatar uri={person.avatar_url} crop={person.avatar_crop} name={person.name} size={44} />
                <View style={styles.personInfo}>
                  <View style={styles.personNameRow}>
                    <Text style={styles.personName} numberOfLines={1}>{person.name || 'Membro'}</Text>
                    <BadgeMedal userId={person.id} />
                  </View>
                  {active === 'would_not_play' ? (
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
        </ScrollView>
      </View>
    </Sheet>
  );
}

const useStyles = themedStyles(colors => ({
  body: { padding: spacing.lg, gap: spacing.md },
  tabs: { flexDirection: 'row', gap: spacing.sm, backgroundColor: colors.surfaceDeep, borderRadius: radii.lg, padding: 4 },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: radii.md,
  },
  tabSelected: { backgroundColor: colors.surfaceSoft },
  tabLabel: { fontSize: 11, fontWeight: '700', color: colors.zinc500 },
  tabLabelSelected: { color: colors.violet300 },
  list: { maxHeight: 420 },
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
  personInfo: { flex: 1, minWidth: 0, gap: 2 },
  personName: { ...typography.h3, fontSize: 13, color: colors.foreground, flexShrink: 1 },
  personNameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  personReason: { fontSize: 10, fontWeight: '700', color: colors.red300 },
  personReasonText: { fontSize: 11, color: colors.zinc500, lineHeight: 15 },
  personReasonToggle: { fontWeight: '800', color: colors.violet300 },
  personArrow: { transform: [{ rotate: '45deg' }] },
}));
