import { ACCOUNT_MESSAGES } from '@clube-do-jogo/domain';
import { Button } from '@/ui/button';
import { Notice } from '@/ui/form';

export function PreferencesFailed({ onRetry }: { onRetry: () => void }) {
  return <Notice tone="error" title={ACCOUNT_MESSAGES.preferencesLoadFailed} action={<Button variant="plain" size="sm" title="Tentar de novo" onPress={onRetry} />} />;
}
