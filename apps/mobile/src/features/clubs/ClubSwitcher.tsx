import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ClubRole } from '@clube-do-jogo/data';
import { useApp } from '@/state/app-provider';
import { radii, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { NoClubState } from './NoClubState';

const ROLE_LABELS: Record<ClubRole, string> = { owner: 'Dono', admin: 'Admin', member: 'Membro' };

/** Minimal active-club picker for the settings screen (the club UX is redesigned in phase 2). */
export function ClubSwitcher() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { clubs, clubId, isDemo, selectClub } = useApp();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (isDemo) return null;
  if (!clubs.length) return <View style={styles.spacer}><NoClubState /></View>;

  const choose = (id: string) => {
    if (id === clubId || pendingId) return;
    setPendingId(id);
    setError(null);
    void selectClub(id)
      .catch(cause => setError(cause instanceof Error ? cause.message : 'Não foi possível trocar de clube.'))
      .finally(() => setPendingId(null));
  };

  return (
    <View style={styles.card} testID="club-switcher">
      <Text style={styles.title}>Clube</Text>
      {clubs.length > 1 ? <Text style={styles.hint}>Votos, ranking e conversa mostram o clube escolhido.</Text> : null}
      <View accessibilityRole="radiogroup" style={styles.list}>
        {clubs.map(club => {
          const selected = club.id === clubId;
          return (
            <Pressable
              key={club.id}
              onPress={() => choose(club.id)}
              disabled={Boolean(pendingId)}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: Boolean(pendingId) }}
              accessibilityLabel={`${club.name}, ${ROLE_LABELS[club.role]}`}
              testID={`club-option-${club.slug}`}
              style={[styles.row, selected && styles.rowSelected]}
            >
              <Ionicons
                name={selected ? 'radio-button-on' : 'radio-button-off'}
                size={18}
                color={selected ? colors.violet300 : colors.zinc500}
              />
              <Text style={styles.name} numberOfLines={1}>{club.name}</Text>
              <Text style={styles.role}>{pendingId === club.id ? 'Abrindo…' : ROLE_LABELS[club.role]}</Text>
            </Pressable>
          );
        })}
      </View>
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  spacer: { marginBottom: spacing.lg },
  card: {
    borderRadius: radii.xxl,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSofter,
    padding: spacing.lg,
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  title: { ...typography.h3, color: colors.foreground },
  hint: { ...typography.small, color: colors.zinc500 },
  list: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairlineSoft,
    padding: spacing.md,
  },
  rowSelected: { borderColor: colors.violet400 },
  name: { ...typography.small, color: colors.foreground, fontWeight: '800', flex: 1 },
  role: { ...typography.tiny, color: colors.zinc500 },
  error: { ...typography.small, color: colors.red300 },
}));
