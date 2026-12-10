import { useEffect, useMemo, type ReactNode } from 'react';
import * as Crypto from 'expo-crypto';
import { ClientProvider, type ClientSession } from '@clube-do-jogo/client';
import { setCurrentClubSlug } from '@/lib/nav';
import { getMobileSupabaseClient } from '@/platform';
import { NotificationBridge } from '@/state/notification-bridge';
import { dismissToast, toast } from '@/ui/overlayStore';
import { AppProvider, useAppInternal } from './app-provider';

const notify: ClientSession['notify'] = { show: (t) => void toast(t), dismiss: () => dismissToast() };

function ClientBridge({ children }: { children: ReactNode }) {
  const { ready, userId, isDemo, sessionEpoch, dataClient, club } = useAppInternal();
  const value = useMemo<ClientSession>(
    () => ({ ready, userId, isDemo, sessionEpoch, dataClient, supabase: getMobileSupabaseClient, newId: Crypto.randomUUID, notify }),
    [ready, userId, isDemo, sessionEpoch, dataClient],
  );
  useEffect(() => setCurrentClubSlug(club?.slug ?? null), [club?.slug]);
  return <ClientProvider value={value}>{children}</ClientProvider>;
}

export function AppData({ children }: { children: ReactNode }) {
  return (
    <AppProvider>
      <ClientBridge>
        <NotificationBridge>{children}</NotificationBridge>
      </ClientBridge>
    </AppProvider>
  );
}
