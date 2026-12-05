import { useRef, useState } from 'react';
import type { VoteReason } from '@clube-do-jogo/domain';
import { VoteReasonSheet } from '@/components/VoteReasonSheet';

type Answer = { reason: VoteReason; reasonText: string | undefined };

export function useVoteReasonPrompt<T>({ initial, onConfirm, onDismiss }: {
  initial?: (target: T) => { reason?: VoteReason | null; text?: string | null };
  onConfirm: (target: T, answer: Answer) => void;
  onDismiss?: (target: T) => void;
}) {
  const [target, setTarget] = useState<{ value: T } | null>(null);
  const [token, setToken] = useState(0);
  const open = useRef<{ value: T } | null>(null);

  const settle = () => {
    const current = open.current;
    open.current = null;
    setTarget(null);
    return current;
  };

  const ask = (value: T) => {
    open.current = { value };
    setToken(count => count + 1);
    setTarget({ value });
  };

  const start = target ? initial?.(target.value) : undefined;
  const sheet = (
    <VoteReasonSheet
      key={token}
      visible={target !== null}
      initialReason={start?.reason}
      initialText={start?.text}
      onClose={() => {
        const current = settle();
        if (current) onDismiss?.(current.value);
      }}
      onConfirm={(reason, text) => {
        const current = settle();
        if (current) onConfirm(current.value, { reason, reasonText: text ?? undefined });
      }}
    />
  );

  return { ask, sheet, asking: target !== null };
}
