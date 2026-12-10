import { EmptyState } from '@/ui/feedback';
import { Screen } from '@/ui/screen';

export function Placeholder({ title, back = true }: { title: string; back?: boolean }) {
  return (
    <Screen title={title} back={back}>
      <EmptyState icon="shapes" title={title} message="Esta página chega ao app em breve." />
    </Screen>
  );
}
