import { useEffect } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { accountLabels, GOOGLE_SIGN_IN, securityArrivalMessage } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { getMobileCf, getMobileSupabaseClient, type MobileCfBackend } from '@/platform';
import { Screen } from '@/ui/screen';
import { Notice } from '@/ui/form';
import { EmailCard, PasswordCard } from './security/CredentialCards';
import { DataControls } from './security/DataControls';
import { useSecurityActions } from './security/perform';
import { GoogleSessions, Sessions } from './security/Sessions';
import { TwoFactor } from './security/TwoFactor';

export function SecurityScreen() {
  const cf = getMobileCf();
  return cf ? <GoogleSecurity cf={cf} /> : <PasswordSecurity />;
}

function GoogleSecurity({ cf }: { cf: MobileCfBackend }) {
  const { userId, isDemo } = useApp();
  const actions = useSecurityActions();
  return (
    <Screen title={accountLabels.security} back="/conta">
      <Notice tone="info">{GOOGLE_SIGN_IN.managed}</Notice>
      {actions.message ? <Notice tone="info">{actions.message}</Notice> : null}
      <GoogleSessions cf={cf} isDemo={isDemo} actions={actions} />
      <DataControls db={null} cf={cf} userId={userId} isDemo={isDemo} />
    </Screen>
  );
}

function PasswordSecurity() {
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
