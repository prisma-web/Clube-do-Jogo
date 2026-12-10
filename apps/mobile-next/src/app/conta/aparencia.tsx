import { ThemeSelector } from '@/components/ThemeSelector';
import { Switch } from '@/ui/controls';
import { ListRow, ListSection } from '@/ui/list';
import { Screen } from '@/ui/screen';
import { useReduceMotion } from '@/lib/motion';

export default function ContaAparenciaRoute() {
  const [reduceMotion, setReduceMotion] = useReduceMotion();
  return (
    <Screen title="Aparência" back="/conta">
      <ThemeSelector />
      <ListSection title="Exibição">
        <ListRow title="Reduzir movimento" subtitle="Menos deslizes e zooms" trailing={<Switch label="Reduzir movimento" value={reduceMotion} onChange={setReduceMotion} />} />
      </ListSection>
    </Screen>
  );
}
