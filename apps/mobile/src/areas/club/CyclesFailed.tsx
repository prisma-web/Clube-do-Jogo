import { useState } from 'react';
import { errorText } from '@clube-do-jogo/data';
import { useApp } from '@/boot/app-provider';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import { toast } from '@/ui/overlayStore';

const TITLE = 'Não foi possível carregar';

export function CyclesFailed() {
  const { refresh } = useApp();
  const [retrying, setRetrying] = useState(false);
  const retry = () => {
    setRetrying(true);
    void refresh()
      .catch((reason: unknown) => toast({ message: errorText(reason, TITLE), tone: 'error' }))
      .finally(() => setRetrying(false));
  };
  return <EmptyState icon="alert-circle" title={TITLE} action={<Button variant="tinted" size="sm" title="Tentar de novo" loading={retrying} onPress={retry} />} />;
}
