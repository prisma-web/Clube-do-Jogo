import { useEffect, useReducer, useRef } from 'react';
import { AppState } from 'react-native';
import { usePathname } from 'expo-router';
import { pageAllowsGates } from '@clube-do-jogo/domain';
import { checkForUpdate, downloadApk, openInstaller, updateSource } from '@/updates/apk-update';
import type { UpdateSource } from '@/updates/release';
import { idleFlow, updateFlowReducer } from '@/updates/update-flow';
import { AppUpdateSheet } from './AppUpdateSheet';
import { useGateTurn } from './turn';

function whenActive(): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise((resolve) => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      subscription.remove();
      resolve();
    });
  });
}

function ReleaseUpdates({ source }: { source: UpdateSource }) {
  const path = usePathname();
  const [flow, dispatch] = useReducer(updateFlowReducer, idleFlow);
  const download = useRef<AbortController | null>(null);
  const dismissals = useRef(0);
  const turn = useGateTurn('app-update', flow.phase !== 'idle' && pageAllowsGates(path));

  useEffect(() => {
    const check = () => {
      const startedAt = dismissals.current;
      checkForUpdate(source).then(
        (update) => {
          if (dismissals.current === startedAt) dispatch({ type: 'checked', update });
        },
        () => {},
      );
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      subscription.remove();
      download.current?.abort();
      download.current = null;
    };
  }, [source]);

  const accept = () => {
    if (flow.phase !== 'available' && flow.phase !== 'error') return;
    const { apk } = flow.update.release;
    download.current?.abort();
    const controller = new AbortController();
    download.current = controller;
    const current = () => download.current === controller;
    dispatch({ type: 'accepted' });
    downloadApk(apk, {
      signal: controller.signal,
      onProgress: (percent) => {
        if (current()) dispatch({ type: 'progressed', percent });
      },
    })
      .then(async (file) => {
        await whenActive();
        if (!current()) return;
        dispatch({ type: 'installerOpened' });
        await openInstaller(file, apk);
        if (current()) dispatch({ type: 'installerClosed' });
      })
      .catch(() => {
        if (current()) dispatch({ type: 'failed' });
      });
  };

  const dismiss = () => {
    download.current?.abort();
    download.current = null;
    dismissals.current += 1;
    dispatch({ type: 'dismissed' });
  };

  return <AppUpdateSheet open={turn} flow={flow} onAccept={accept} onDismiss={dismiss} />;
}

export function AppUpdateGate() {
  if (__DEV__ || !updateSource) return null;
  return <ReleaseUpdates source={updateSource} />;
}
