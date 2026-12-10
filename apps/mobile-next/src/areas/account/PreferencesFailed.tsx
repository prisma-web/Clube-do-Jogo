import { ACCOUNT_MESSAGES } from '@clube-do-jogo/domain';
import { Press, Text } from '@/ui/base';
import { Notice } from './Notice';

export function PreferencesFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <Notice
      tone="error"
      title={ACCOUNT_MESSAGES.preferencesLoadFailed}
      action={
        <Press label="Tentar de novo" feedback="none" hitSlop={8} onPress={onRetry} className="min-h-6 justify-center">
          <Text className="text-subhead font-medium text-accent-text">Tentar de novo</Text>
        </Press>
      }
    />
  );
}
