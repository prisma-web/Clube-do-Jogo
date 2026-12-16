import { accountLabels, BRAND_SOUND_COPY } from '@clube-do-jogo/domain';
import { ThemeSelector } from '@/components/ThemeSelector';
import { useReduceMotion } from '@/lib/motion';
import { useBrandSounds } from '@/ui/brand-sound';
import { Switch } from '@/ui/controls';
import { ListRow, ListSection } from '@/ui/list';
import { Screen } from '@/ui/screen';

export function AppearanceScreen() {
  const [reduceMotion, setReduceMotion] = useReduceMotion();
  const [sounds, setSounds] = useBrandSounds();
  return (
    <Screen title={accountLabels.appearance} back="/conta">
      <ThemeSelector />
      <ListSection title="Exibição">
        <ListRow title="Reduzir movimento" subtitle="Menos deslizes e zooms" trailing={<Switch label="Reduzir movimento" value={reduceMotion} onChange={setReduceMotion} />} />
        <ListRow title={BRAND_SOUND_COPY.title} subtitle={BRAND_SOUND_COPY.subtitle} trailing={<Switch label={BRAND_SOUND_COPY.title} value={sounds} onChange={setSounds} />} />
      </ListSection>
    </Screen>
  );
}
