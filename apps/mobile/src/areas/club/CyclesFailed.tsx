import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import { useClubCycle } from './use-club-cycle';

export function CyclesFailed() {
  const { retry } = useClubCycle();
  return <EmptyState icon="alert-circle" title="Não foi possível carregar" action={<Button variant="tinted" size="sm" title="Tentar de novo" onPress={() => void retry()} />} />;
}
