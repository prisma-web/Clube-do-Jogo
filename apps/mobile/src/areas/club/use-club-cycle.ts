import { useCycles } from '@clube-do-jogo/client';
import type { ClubCycle } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';

export interface ClubCycleView {
  cycles: ClubCycle[];
  activeCycle: ClubCycle | null;
  month: string;
  historical: boolean;
  noCycleYet: boolean;
  loaded: boolean;
  failed: boolean;
  retry: () => Promise<unknown>;
}

export function useClubCycle(): ClubCycleView {
  const { clubId, isDemo, selectedMonth, isHistorical } = useApp();
  const query = useCycles();
  const cycles = query.data?.cycles ?? [];
  const loaded = cycles.length > 0 || query.isSuccess;
  const activeCycle = cycles.find((cycle) => cycle.status === 'active') ?? null;
  return {
    cycles,
    activeCycle,
    month: activeCycle?.month ?? selectedMonth,
    historical: activeCycle ? false : isHistorical,
    noCycleYet: loaded && (!!clubId || isDemo) && cycles.length === 0,
    loaded,
    failed: query.isError && cycles.length === 0,
    retry: query.refetch,
  };
}
