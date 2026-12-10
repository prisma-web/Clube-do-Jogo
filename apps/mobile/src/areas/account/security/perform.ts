import { useState } from 'react';
import { SECURITY_MESSAGES } from '@clube-do-jogo/domain';
import { haptic } from '@/ui/base';

export type Outcome = 'done' | 'reauthentication-needed';

export function useSecurityActions() {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [needsReauthentication, setNeedsReauthentication] = useState(false);
  async function perform(action: () => Promise<Outcome | void>, success: string): Promise<boolean> {
    setBusy(true);
    try {
      const outcome = await action();
      if (outcome === 'reauthentication-needed') {
        setNeedsReauthentication(true);
        setMessage(SECURITY_MESSAGES.reauthenticate);
        return false;
      }
      setRevision((value) => value + 1);
      setMessage(success);
      haptic.done();
      return true;
    } catch (error) {
      setMessage(error && typeof error === 'object' && 'code' in error ? SECURITY_MESSAGES.failed : SECURITY_MESSAGES.later);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { message, setMessage, busy, setBusy, revision, setRevision, needsReauthentication, setNeedsReauthentication, perform };
}

export type SecurityActions = ReturnType<typeof useSecurityActions>;
