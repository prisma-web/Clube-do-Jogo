import { Pressable, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { DIARY_VISIBILITY_LABELS, followRequestLabels, libraryVisibilityLabels, privacyLabels, type DiaryVisibility } from '@clube-do-jogo/domain';
import type { LibraryVisibility } from '@clube-do-jogo/data';
import { ErrorState, LoadingState } from '@/components/StateViews';
import { useAccountPreferences, useSaveAccountPreferences } from '@/state/account-preferences-queries';
import { useApp } from '@/state/app-provider';
import { useFollowRequests } from '@/state/follow-queries';
import { pressedStyle, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { SettingsGroup, SettingsRow } from './SettingsRow';

export function PrivacySettings() {
  const colors = useThemeColors();
  const styles = useStyles();
  const router = useRouter();
  const { isDemo } = useApp();
  const preferences = useAccountPreferences();
  const requests = useFollowRequests();
  const save = useSaveAccountPreferences();
  if (isDemo) return <Text style={styles.hint}>Indisponível na demonstração.</Text>;
  if (preferences.isPending) return <LoadingState label="Carregando privacidade…" />;
  if (preferences.isError) return <ErrorState message="Não foi possível carregar suas preferências." onRetry={() => void preferences.refetch()} />;
  const current = save.isPending ? { ...preferences.data, ...save.variables } : preferences.data;
  const waiting = requests.data?.length ?? 0;
  const lockDisabled = save.isPending || !current.can_lock_profile;
  return (
    <>
      <SettingsGroup>
        <View style={styles.row}>
          <Text style={styles.label}>{privacyLabels.locked}</Text>
          <Switch
            value={current.profile_locked}
            onValueChange={profile_locked => save.mutate({ profile_locked })}
            disabled={lockDisabled}
            accessibilityLabel={privacyLabels.locked}
            trackColor={{ false: colors.zinc700, true: colors.violet600 }}
            thumbColor={colors.white}
          />
        </View>
        {waiting ? <SettingsRow icon="person-add-outline" label={followRequestLabels.title} detail={String(waiting)} onPress={() => router.push('/(app)/atividade')} /> : null}
      </SettingsGroup>
      <Text style={styles.hint}>{privacyLabels.lockedNote}</Text>
      <Text style={styles.title} accessibilityRole="header">{privacyLabels.newItems}</Text>
      <Options<DiaryVisibility>
        labels={DIARY_VISIBILITY_LABELS}
        selected={current.diary_visibility}
        disabled={lockDisabled}
        onSelect={diary_visibility => save.mutate({ diary_visibility })}
      />
      <Text style={styles.title} accessibilityRole="header">{privacyLabels.library}</Text>
      <Options<LibraryVisibility>
        labels={libraryVisibilityLabels}
        selected={current.library_visibility}
        disabled={save.isPending}
        onSelect={library_visibility => save.mutate({ library_visibility })}
      />
      {save.isError ? <Text style={styles.error} accessibilityRole="alert">Não foi possível salvar a preferência.</Text> : null}
      <Text style={styles.hint}>{privacyLabels.notes}</Text>
    </>
  );
}

function Options<T extends string>({ labels, selected, disabled, onSelect }: {
  labels: Readonly<Record<T, string>>;
  selected: T;
  disabled: boolean;
  onSelect: (value: T) => void;
}) {
  const colors = useThemeColors();
  const styles = useStyles();
  return (
    <SettingsGroup>
      {(Object.keys(labels) as T[]).map(value => (
        <Pressable
          key={value}
          onPress={() => onSelect(value)}
          disabled={disabled}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === selected, disabled }}
          style={pressedStyle(styles.row)}
        >
          <Text style={styles.label}>{labels[value]}</Text>
          {value === selected ? <Ionicons name="checkmark" size={20} color={colors.violet300} /> : null}
        </Pressable>
      ))}
    </SettingsGroup>
  );
}

const useStyles = themedStyles(colors => ({
  title: { ...typography.h3, color: colors.foreground },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: spacing.lg },
  label: { flex: 1, fontSize: 16, color: colors.foreground },
  hint: { ...typography.small, color: colors.zinc400 },
  error: { ...typography.small, color: colors.red300 },
}));
