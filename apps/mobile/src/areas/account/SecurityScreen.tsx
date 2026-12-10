import { useEffect } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { accountLabels, securityArrivalMessage } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { getMobileSupabaseClient } from '@/platform';
import { Screen } from '@/ui/screen';
import { Notice } from '@/ui/form';
import { EmailCard, PasswordCard } from './security/CredentialCards';
import { DataControls } from './security/DataControls';
import { useSecurityActions } from './security/perform';
import { Sessions } from './security/Sessions';
import { TwoFactor } from './security/TwoFactor';

export function SecurityScreen() {
  const { userId, isDemo } = useApp();
  const params = useLocalSearchParams<{ senha?: string; email?: string }>();
  const db = isDemo ? null : getMobileSupabaseClient();
  const actions = useSecurityActions();
  const { setMessage } = actions;
  const arrival = securityArrivalMessage({ senha: params.senha, email: params.email });
  useEffect(() => {
    if (arrival) setMessage(arrival);
  }, [arrival, setMessage]);
  return (
    <Screen title={accountLabels.security} back="/conta" keyboard>
      {actions.message ? <Notice tone="info">{actions.message}</Notice> : null}
      <PasswordCard db={db} actions={actions} />
      <EmailCard db={db} actions={actions} />
      <TwoFactor db={db} actions={actions} />
      <Sessions db={db} actions={actions} />
      <DataControls db={db} userId={userId} isDemo={isDemo} />
    </Screen>
  );
}
