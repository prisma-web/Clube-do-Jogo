import { useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SwipeTabs, type SwipeTabOption } from '@/components/SwipeTabs';
import { Section } from '@/components/StateViews';
import { useAppInternal } from '@/state/app-provider';
import { themedStyles, useThemeColors, spacing, typography } from '@/theme';
import { AdminAccessPanel } from './AdminAccessPanel';
import { AdminClubPanel } from './AdminClubPanel';

type AdminTab = 'club' | 'access';

const ADMIN_TABS: ReadonlyArray<SwipeTabOption<AdminTab>> = [
  { value: 'club', label: 'Clube do jogo' },
  { value: 'access', label: 'Cargos e acesso' },
];

export function AdminPanel() {
  const colors = useThemeColors();
  const styles = useStyles();
  const [tab, setTab] = useState<AdminTab>('club');
  const { sessionEpoch } = useAppInternal();

  return (
    <View style={styles.container} testID="admin-panel">
      <View style={styles.header}>
        <Ionicons name="shield-checkmark" size={18} color={colors.violet300} />
        <Text style={styles.title}>Administração</Text>
      </View>

      <SwipeTabs options={ADMIN_TABS} value={tab} onChange={setTab} accessibilityLabel="Seções da administração">
        {item => (
          <Section>
            {item === 'club' ? <AdminClubPanel key={sessionEpoch} /> : <AdminAccessPanel />}
          </Section>
        )}
      </SwipeTabs>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  container: { gap: spacing.md, marginBottom: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { ...typography.h2, color: colors.foreground },
}));
