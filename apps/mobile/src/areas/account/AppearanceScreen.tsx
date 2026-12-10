import { accountLabels } from '@clube-do-jogo/domain';
import { ThemeSelector } from '@/components/ThemeSelector';
import { useReduceMotion } from '@/lib/motion';
import { Switch } from '@/ui/controls';
import { ListRow, ListSection } from '@/ui/list';
import { Screen } from '@/ui/screen';

export function AppearanceScreen() {
  const [reduceMotion, setReduceMotion] = useReduceMotion();
  return (
    <Screen title={accountLabels.appearance} back="/conta">
      <ThemeSelector />
      <ListSection title="Exibição">
        <ListRow title="Reduzir movimento" subtitle="Menos deslizes e zooms" trailing={<Switch label="Reduzir movimento" value={reduceMotion} onChange={setReduceMotion} />} />
      </ListSection>
    </Screen>
  );
}
