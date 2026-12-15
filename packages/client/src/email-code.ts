import { useEffect, useState } from 'react';
import { CfAuthError, type CfAuthPort } from '@clube-do-jogo/data';
import { EMAIL_CODE, EMAIL_CODE_SIGN_IN, emailCodeLimitedMessage, emailCodeProblem, emailCodeSentMessage, isEmailAddress, normalizeEmailCode } from '@clube-do-jogo/domain';

const AVAILABILITY_RETRY_MS = 10_000;

export type EmailCodeAuth = Pick<CfAuthPort, 'emailCodeAvailable' | 'startEmailCode' | 'verifyEmailCode'>;

function useEmailCodeAvailable(auth: EmailCodeAuth): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      auth.emailCodeAvailable().then(
        (offered) => {
          if (active) setAvailable(offered);
        },
        () => {
          if (active) retry = setTimeout(ask, AVAILABILITY_RETRY_MS);
        },
      );
    };
    ask();
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [auth]);
  return available;
}

function useCooldown() {
  const [endsAt, setEndsAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  useEffect(() => {
    if (!endsAt) return undefined;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [endsAt]);
  const start = (seconds: number) => {
    setEndsAt(Date.now() + seconds * 1000);
    setSecondsLeft(seconds);
  };
  return { secondsLeft, start };
}

export type EmailCodeStep = 'closed' | 'email' | 'code';

export function useEmailCodeSignIn(auth: EmailCodeAuth, onSignedIn: () => void) {
  const available = useEmailCodeAvailable(auth);
  const cooldown = useCooldown();
  const [step, setStep] = useState<EmailCodeStep>('closed');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'send' | 'verify' | null>(null);
  const [error, setError] = useState('');
  const [limited, setLimited] = useState('');
  const address = email.trim();

  function goTo(next: EmailCodeStep) {
    setStep(next);
    setCode('');
    setError('');
    setBusy(null);
  }

  function awaitCode(resendSeconds: number, notice: string) {
    goTo('code');
    setLimited(notice);
    cooldown.start(resendSeconds);
  }

  async function send() {
    if (busy) return;
    if (!isEmailAddress(address)) {
      setError(emailCodeProblem({ code: 'invalid_email' }));
      return;
    }
    setBusy('send');
    setError('');
    try {
      await auth.startEmailCode(address);
      awaitCode(EMAIL_CODE.resendSeconds, '');
    } catch (problem) {
      if (problem instanceof CfAuthError && problem.status === 429) {
        const seconds = problem.retryAfterSeconds ?? EMAIL_CODE.resendSeconds;
        awaitCode(seconds, emailCodeLimitedMessage(seconds));
      } else setError(emailCodeProblem(problem));
    } finally {
      setBusy(null);
    }
  }

  async function verify() {
    if (busy || code.length !== EMAIL_CODE.length) return;
    setBusy('verify');
    setError('');
    try {
      await auth.verifyEmailCode(address, code);
      onSignedIn();
    } catch (problem) {
      setCode('');
      setError(emailCodeProblem(problem));
      setBusy(null);
    }
  }

  return {
    available,
    step,
    email,
    setEmail,
    code,
    setCode: (value: string) => setCode(normalizeEmailCode(value)),
    codeReady: code.length === EMAIL_CODE.length,
    busy,
    error,
    codeMessage: limited ? EMAIL_CODE_SIGN_IN.notSent : emailCodeSentMessage(address),
    limitedMessage: cooldown.secondsLeft > 0 ? limited : '',
    secondsToResend: cooldown.secondsLeft,
    open: () => goTo('email'),
    back: () => goTo(step === 'code' ? 'email' : 'closed'),
    send,
    verify,
  };
}

export type EmailCodeSignIn = ReturnType<typeof useEmailCodeSignIn>;
