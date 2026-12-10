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
}

export function useClubCycle(): ClubCycleView {
  const { clubId, isDemo, selectedMonth, isHistorical } = useApp();
  const query = useCycles();
  const cycles = query.data?.cycles ?? [];
  const activeCycle = cycles.find((cycle) => cycle.status === 'active') ?? null;
  return {
    cycles,
    activeCycle,
    month: activeCycle?.month ?? selectedMonth,
    historical: activeCycle ? false : isHistorical,
    noCycleYet: query.isSuccess && (!!clubId || isDemo) && cycles.length === 0,
    loaded: query.isSuccess,
  };
}
