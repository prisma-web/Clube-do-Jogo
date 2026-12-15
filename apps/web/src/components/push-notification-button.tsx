'use client';

import { cfBackend } from '@/lib/cf-backend';
import { browserPushSubscription, ownsPushSubscription, subscribeBrowserPush, syncBrowserPush } from '@/lib/push-client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Bell, BellRing } from 'lucide-react';
import { useAppPick } from './app-provider';
import { Button } from './ui/button';

type PushState = 'checking' | 'inactive' | 'enabled' | 'blocked' | 'unavailable' | 'error';

const noopSubscribe = () => () => {};
const getSupportSnapshot = () => 'serviceWorker' in navigator && 'PushManager' in window;
const getSupportServerSnapshot = () => false;

export function PushNotificationButton({ className = '' }: { className?: string }) {
  const { isDemo, user } = useAppPick("isDemo", "user");
  const userId = cfBackend ? user?.id ?? null : null;
  const [state, setState] = useState<PushState>('checking');
  const supported = useSyncExternalStore(noopSubscribe, getSupportSnapshot, getSupportServerSnapshot);
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const isConfigured = !isDemo && Boolean(publicKey);
  const lacksBrowserSupport = !supported;

  useEffect(() => {
    if (!isConfigured || !supported) return;
    let active = true;
    void (async () => {
      if (Notification.permission === 'denied') {
        setState('blocked');
        return;
      }
      if (userId) await syncBrowserPush(userId);
      const subscription = await browserPushSubscription();
      if (!subscription) {
        if (active) setState('inactive');
        return;
      }
      const owned = await ownsPushSubscription(subscription.endpoint);
      if (owned === false) {
        await subscription.unsubscribe().catch(() => false);
      }
      if (active) setState(owned ? 'enabled' : 'inactive');
    })().catch(() => {
      if (active) setState('inactive');
    });
    return () => {
      active = false;
    };
  }, [isConfigured, supported, userId]);

  async function enablePush() {
    if (!publicKey || state === 'blocked' || state === 'unavailable') return;
    try {
      const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
      if (permission !== 'granted') {
        setState('blocked');
        return;
      }

      await subscribeBrowserPush(userId, publicKey);
      setState('enabled');
    } catch (error) {
      console.error('Erro ao ativar notificações:', error);
      setState('error');
    }
  }

  const enabled = state === 'enabled';
  if (!isConfigured || lacksBrowserSupport || state === 'unavailable')
    return <span className="text-subhead text-label-2">Indisponível</span>;
  if (state === 'blocked') return <span className="text-subhead text-label-2" title="Libere as notificações nas configurações do navegador">Bloqueadas</span>;
  if (enabled)
    return (
      <span className={`inline-flex items-center gap-1.5 text-subhead text-label-2 ${className}`}>
        <BellRing aria-hidden className="size-4 text-accent-text" />
        Ativadas
      </span>
    );
  return (
    <Button
      size="sm"
      variant="tinted"
      className={className}
      disabled={state === 'checking'}
      onClick={() => void enablePush()}
    >
      <Bell aria-hidden />
      {state === 'error' ? 'Tentar de novo' : 'Ativar'}
    </Button>
  );
}
