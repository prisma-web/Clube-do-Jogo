import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ErrorState, LoadingState } from '@/components/StateViews';
import type { LibraryVisibility } from '@clube-do-jogo/data';
import { useLibraryVisibility, useSetLibraryVisibility } from '@/state/account-preferences-queries';
import { useApp } from '@/state/app-provider';
import { pressedStyle, spacing, themedStyles, typography, useThemeColors } from '@/theme';
import { SettingsGroup } from './SettingsRow';

const OPTIONS: ReadonlyArray<{ value: LibraryVisibility; label: string }> = [
  { value: 'private', label: 'Somente eu' },
  { value: 'club_members', label: 'Meus clubes' },
];

export function PrivacySettings() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { isDemo } = useApp();
  const visibility = useLibraryVisibility();
  const save = useSetLibraryVisibility();
  if (isDemo) return <Text style={styles.hint}>Indisponível na demonstração.</Text>;
  if (visibility.isPending) return <LoadingState label="Carregando privacidade…" />;
  if (visibility.isError) return <ErrorState message="Não foi possível carregar suas preferências." onRetry={() => void visibility.refetch()} />;
  const selected = save.isPending ? save.variables : visibility.data;
  return (
    <>
      <Text style={styles.title} accessibilityRole="header">Quem pode ver seus jogos</Text>
      <SettingsGroup>
        {OPTIONS.map(option => (
          <Pressable
            key={option.value}
            onPress={() => save.mutate(option.value)}
            disabled={save.isPending}
            accessibilityRole="radio"
            accessibilityState={{ checked: option.value === selected, disabled: save.isPending }}
            style={pressedStyle(styles.row)}
          >
            <Text style={styles.label}>{option.label}</Text>
            {option.value === selected ? <Ionicons name="checkmark" size={20} color={colors.violet300} /> : null}
          </Pressable>
        ))}
      </SettingsGroup>
      {save.isError ? <Text style={styles.error} accessibilityRole="alert">Não foi possível salvar a preferência.</Text> : null}
      <Text style={styles.hint}>Anotações são sempre privadas.</Text>
    </>
  );
}

const useStyles = themedStyles(colors => ({
  title: { ...typography.h3, color: colors.foreground, marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: spacing.lg },
  label: { flex: 1, fontSize: 16, color: colors.foreground },
  hint: { ...typography.small, color: colors.zinc400, marginTop: spacing.md },
  error: { ...typography.small, color: colors.red300, marginTop: spacing.md },
}));
