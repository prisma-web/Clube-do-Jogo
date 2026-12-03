import { useEffect, useEffectEvent, useState } from 'react';

export function useFreshRead(read: () => Promise<boolean>) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const load = () => read().then(ok => setState(ok ? 'ready' : 'failed'));
  const onOpen = useEffectEvent(load);
  useEffect(() => {
    void onOpen();
  }, []);
  return {
    ready: state === 'ready',
    failed: state === 'failed',
    retry: () => {
      setState('loading');
      void load();
    },
  };
}
