import { saveRatingScaleChoice, useClientSession } from '@clube-do-jogo/client';
import { accountLabels, diaryErrorMessage, ratingScaleLabels, type RatingScale } from '@clube-do-jogo/domain';
import { useRatingScale } from '@/lib/rating-scale';
import { Segmented } from '@/ui/controls';
import { ListRow, ListSection } from '@/ui/list';
import { toast } from '@/ui/overlayStore';
import { Screen } from '@/ui/screen';

const OPTIONS = [
  { value: '5', label: ratingScaleLabels[5] },
  { value: '10', label: ratingScaleLabels[10] },
] as const;

export function PreferencesScreen() {
  const session = useClientSession();
  const [scale, setScale] = useRatingScale();
  const choose = (next: RatingScale) => {
    const previous = scale;
    setScale(next);
    saveRatingScaleChoice(session, next).catch((error: unknown) => {
      setScale(previous);
      toast({ message: diaryErrorMessage(error), tone: 'error' });
    });
  };
  return (
    <Screen title={accountLabels.preferences} back="/conta">
      <ListSection>
        <ListRow
          title="Notas"
          trailing={<Segmented label="Notas" className="w-40" value={String(scale) as '5' | '10'} options={OPTIONS} onChange={(value) => choose(value === '10' ? 10 : 5)} />}
        />
      </ListSection>
    </Screen>
  );
}
