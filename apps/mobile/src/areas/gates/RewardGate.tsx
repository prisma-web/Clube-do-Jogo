import { useState } from 'react';
import { usePathname } from 'expo-router';
import { useAcknowledgeRewardGrant, useRewardGrants, useRewardGrantsRealtime } from '@clube-do-jogo/client';
import { nextUnseenRewardGrant, pageAllowsGates } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { toast } from '@/ui/overlayStore';
import { RewardCelebration } from './RewardCelebration';
import { useRewardArt } from './reward-art';
import { useGateTurn } from './turn';

export function RewardGate() {
  const { club, isDemo } = useApp();
  const path = usePathname();
  const grants = useRewardGrants().data;
  useRewardGrantsRealtime();
  const acknowledge = useAcknowledgeRewardGrant();
  const [closed, setClosed] = useState<readonly string[]>([]);
  const grant = (club || isDemo) && grants ? nextUnseenRewardGrant(grants, closed) : null;
  const art = useRewardArt(grant);
  const turn = useGateTurn('reward', Boolean(grant && art) && pageAllowsGates(path));
  if (!grant || !art || !turn) return null;
  return (
    <RewardCelebration
      key={grant.id}
      grant={grant}
      art={art}
      onClosed={() => {
        setClosed((ids) => [...ids, grant.id]);
        acknowledge(grant.id).catch((error: unknown) => toast({ message: error instanceof Error ? error.message : 'Não foi possível reconhecer a recompensa.', tone: 'error' }));
      }}
    />
  );
}
