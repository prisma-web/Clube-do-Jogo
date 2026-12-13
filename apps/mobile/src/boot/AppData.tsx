import { useEffect, useMemo, type ReactNode } from 'react';
import * as Crypto from 'expo-crypto';
import { ClientProvider, type ClientSession } from '@clube-do-jogo/client';
import { setCurrentClubSlug } from '@/lib/nav';
import { getMobileClubSupabaseClient, getMobileDataPort, getMobileSupabaseClient } from '@/platform';
import { NotificationBridge } from '@/state/notification-bridge';
import { dismissToast, toast } from '@/ui/overlayStore';
import { AppProvider, useAppInternal } from './app-provider';
import { NavPerf } from './nav-perf';

const notify: ClientSession['notify'] = { show: (t) => void toast(t), dismiss: () => dismissToast() };

export function ClientSessionBridge({ children }: { children: ReactNode }) {
  const { ready, userId, isDemo, sessionEpoch, dataClient } = useAppInternal();
  const value = useMemo<ClientSession>(
    () => ({ ready, userId, isDemo, sessionEpoch, dataClient, supabase: getMobileSupabaseClient, clubSupabase: getMobileClubSupabaseClient, dataPort: getMobileDataPort, newId: Crypto.randomUUID, notify }),
    [ready, userId, isDemo, sessionEpoch, dataClient],
  );
  return <ClientProvider value={value}>{children}</ClientProvider>;
}

function ClientBridge({ children }: { children: ReactNode }) {
  const { club } = useAppInternal();
  useEffect(() => setCurrentClubSlug(club?.slug ?? null), [club?.slug]);
  return <ClientSessionBridge>{children}</ClientSessionBridge>;
}

export function AppData({ children }: { children: ReactNode }) {
  return (
    <AppProvider>
      <ClientBridge>
        <NotificationBridge>
          <NavPerf>{children}</NavPerf>
        </NotificationBridge>
      </ClientBridge>
    </AppProvider>
  );
}
