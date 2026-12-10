import { Fragment } from 'react';
import { useApp } from '@/boot/app-provider';
import { AppUpdateGate } from './AppUpdateGate';
import { ProductUpdateTurn } from './ProductUpdateTurn';
import { RewardGate } from './RewardGate';

export function GatesHost() {
  const { ready, userId, mfaChallenge } = useApp();
  if (!ready || !userId || mfaChallenge) return null;
  return (
    <Fragment key={userId}>
      <RewardGate />
      <ProductUpdateTurn />
      <AppUpdateGate />
    </Fragment>
  );
}
